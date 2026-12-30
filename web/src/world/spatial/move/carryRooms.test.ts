import { expect, test } from "bun:test";
import { carryRooms, groupDropTarget } from "./carryRooms";
import { moveModel } from "./moveModel.fixture";
import { townCarryFor } from "./townDropRules";

const model = moveModel({
  atlas: {
    desks: [
      { key: "d1", agents: ["writer"] },
      { key: "d2", agents: ["tester"] },
      { key: "d3", agents: ["critic", "helper"] },
    ],
  },
  borealis: { desks: [{ key: "d4", agents: ["pilot"] }] },
  cove: { stale: true, desks: [{ key: "d5", shells: 1 }] },
});

test("every room says whether it takes the agent carried, and why not", () => {
  const drag = townCarryFor({ kind: "agent", key: "writer" }, model);
  const rooms = carryRooms(drag, [], model);
  expect(rooms.get("borealis")).toBeNull();
  expect(rooms.get("atlas")).toContain("already");
  expect(rooms.get("cove")).toBeString();
});

test("a selection goes to the room, wherever in it it is dropped", () => {
  const keys = ["writer", "tester"];
  expect(groupDropTarget(keys, { kind: "desk", key: "d4" }, model)).toEqual({
    key: "borealis",
    label: "Move 2 agents to borealis",
    action: "move",
  });
  expect(groupDropTarget(keys, null, model)).toEqual({
    key: null,
    label: "2 agents: drop on a room",
  });
  // One that can't go keeps the set back, by name.
  const rooms = carryRooms(null, ["writer", "critic"], model);
  expect(rooms.get("borealis")).toContain("critic can't go");
  expect(carryRooms(null, keys, model).get("borealis")).toBeNull();
});
