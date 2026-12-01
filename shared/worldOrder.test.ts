import { expect, test } from "bun:test";
import {
  decodeOrder,
  encodeOrder,
  followedSpots,
  ORDER_LIMITS,
  orderInsert,
  orderMoves,
  orderOnto,
  orderStep,
  orderWith,
  roomOrder,
  sameMembers,
  tabOrder,
} from "./worldOrder";

/** Herdr's move: insert before the entry at insert_index, counted before removal. */
function apply(
  order: readonly string[],
  moves: readonly { id: string; insert_index: number }[],
) {
  const next = [...order];
  for (const { id, insert_index } of moves) {
    const before = next[insert_index];
    next.splice(next.indexOf(id), 1);
    next.splice(
      before === undefined ? next.length : next.indexOf(before),
      0,
      id,
    );
  }
  return next;
}

test("an order is a bounded list of distinct IDs", () => {
  expect(decodeOrder(encodeOrder(["w1", "w2"]))).toEqual(["w1", "w2"]);
  for (const text of [
    "not json",
    "{}",
    '["w1","w1"]',
    '["w1",2]',
    '[""]',
    JSON.stringify(["x".repeat(ORDER_LIMITS.id + 1)]),
    JSON.stringify(
      Array.from({ length: ORDER_LIMITS.ids + 1 }, (_, n) => `w${n}`),
    ),
  ])
    expect(decodeOrder(text)).toBeUndefined();
});

test("the runtime's order is its numbers, list order breaking ties", () => {
  expect(
    roomOrder([
      { workspace_id: "w3", number: 3 },
      { workspace_id: "w1", number: 1 },
      { workspace_id: "w2", number: 2 },
    ]),
  ).toEqual(["w1", "w2", "w3"]);
  expect(roomOrder([{ workspace_id: "b" }, { workspace_id: "a" }])).toEqual([
    "b",
    "a",
  ]);
  expect(
    tabOrder(
      [
        { tab_id: "t2", workspace_id: "w1", number: 2 },
        { tab_id: "u1", workspace_id: "w2", number: 1 },
        { tab_id: "t1", workspace_id: "w1", number: 1 },
      ],
      "w1",
    ),
  ).toEqual(["t1", "t2"]);
});

test("moves turn the runtime's order into the one asked for", () => {
  const order = ["w1", "w2", "w3", "w4", "w5"];
  for (const target of [
    ["w5", "w4", "w3", "w2", "w1"],
    ["w2", "w1", "w3", "w4", "w5"],
    ["w1", "w3", "w4", "w5", "w2"],
    order,
  ])
    expect(apply(order, orderMoves(order, target)!)).toEqual(target);
  expect(orderMoves(order, order)).toEqual([]);
  expect(orderMoves(order, ["w1", "w2"])).toBeUndefined();
  expect(sameMembers(["a", "b"], ["b", "a"])).toBe(true);
  expect(sameMembers(["a", "b"], ["a", "c"])).toBe(false);
});

test("a building's rooms take their reading order, others keep their slots", () => {
  const order = ["w1", "w2", "w3", "w4", "w5"];
  // Rooms w2, w3 and w5 are this building's; w1 and w4 keep their places.
  expect(orderWith(order, ["w5", "w2", "w3"])).toEqual([
    "w1",
    "w5",
    "w2",
    "w4",
    "w3",
  ]);
  expect(orderWith(order, ["w2", "w3", "w5"])).toEqual(order);
  expect(orderWith(order, ["w2", "w9"])).toBeUndefined();
});

test("a desk dropped on another takes that desk's slot; last goes after every desk", () => {
  const order = ["a", "b", "c", "d"];
  // Forward: lands after the desk it was dropped on; backward: before it.
  expect(orderOnto(order, "a", "c")).toEqual(["b", "c", "a", "d"]);
  expect(orderOnto(order, "d", "b")).toEqual(["a", "d", "b", "c"]);
  expect(orderOnto(order, "b", "a")).toEqual(["b", "a", "c", "d"]);
  expect(orderOnto(order, "b", null)).toEqual(["a", "c", "d", "b"]);
  expect(orderOnto(order, "d", null)).toEqual(order);
  // A desk or target that left the room.
  expect(orderOnto(order, "a", "x")).toBeUndefined();
  expect(orderOnto(order, "x", "a")).toBeUndefined();
});

test("an insert goes before the entry at its index, as Herdr's own move", () => {
  const order = ["a", "b", "c"];
  expect(orderInsert(order, "c", 0)).toEqual(["c", "a", "b"]);
  expect(orderInsert(order, "a", 2)).toEqual(["b", "a", "c"]);
  expect(orderInsert(order, "a", 3)).toEqual(["b", "c", "a"]);
  expect(orderInsert(order, "b", 1)).toEqual(order);
  for (const index of [0, 1, 2, 3])
    expect(orderInsert(order, "b", index)).toEqual(
      apply(order, [{ id: "b", insert_index: index }]),
    );
  expect(orderInsert(order, "x", 0)).toBeUndefined();
  expect(orderInsert(order, "a", 4)).toBeUndefined();
});

test("a step changes places with the neighbour, none past either end", () => {
  const order = ["a", "b", "c"];
  expect(orderStep(order, "a", 1)).toEqual(["b", "a", "c"]);
  expect(orderStep(order, "c", -1)).toEqual(["a", "c", "b"]);
  expect(orderStep(order, "a", -1)).toBeNull();
  expect(orderStep(order, "c", 1)).toBeNull();
  expect(orderStep(order, "x", 1)).toBeUndefined();
});

test("Town spots follow the new room order; rooms without one keep none", () => {
  const key = (id: string) => `local:${id}`;
  const spots = {
    "local:w1": { x: 2, y: 3 },
    "local:w2": { x: 20, y: 3 },
    "local:w4": { x: 40, y: 3 },
  };
  expect(
    followedSpots(spots, key, ["w1", "w2", "w3"], ["w2", "w1", "w3"]),
  ).toEqual({ "local:w2": { x: 2, y: 3 }, "local:w1": { x: 20, y: 3 } });
  // w3 has no spot: moving it past w2 changes no spot.
  expect(
    followedSpots(spots, key, ["w1", "w2", "w3"], ["w1", "w3", "w2"]),
  ).toBeNull();
  expect(
    followedSpots(spots, key, ["w1", "w2", "w4"], ["w4", "w2", "w1"]),
  ).toEqual({
    "local:w4": { x: 2, y: 3 },
    "local:w2": { x: 20, y: 3 },
    "local:w1": { x: 40, y: 3 },
  });
});
