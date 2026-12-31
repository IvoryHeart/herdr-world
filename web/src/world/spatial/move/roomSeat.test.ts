import { expect, test } from "bun:test";
import { moveModel } from "./moveModel.fixture";
import { roomSeat } from "./roomSeat";
import { carryRooms } from "./carryRooms";
import {
  townCarryCommand,
  townCarryFor,
  townDropTarget,
} from "./townDropRules";

const office = () =>
  moveModel({
    atlas: {
      desks: [
        { key: "alone", agents: ["writer"], shells: 1 },
        { key: "shared", agents: ["tester", "critic"] },
      ],
    },
    borealis: {
      desks: [
        { key: "busy", agents: ["pilot"] },
        { key: "shell", shells: 1 },
        { key: "shell-2", shells: 1 },
      ],
    },
    cove: { desks: [{ key: "full", agents: ["cook"] }] },
    far: { host: "b", desks: [{ key: "distant", agents: ["scout"] }] },
  });

test("an agent alone at its desk brings the desk along as a new one", () => {
  expect(roomSeat("writer", "borealis", office())).toEqual({
    command: {
      kind: "desk",
      deskKey: "alone",
      roomKey: "borealis",
      agentKey: "writer",
    },
    handoff: false,
  });
});

test("an agent that shares its desk takes the room's first free desk, or says there is none", () => {
  expect(roomSeat("tester", "borealis", office())).toEqual({
    command: { kind: "agent", agentKey: "tester", deskKey: "shell" },
    handoff: false,
  });
  expect(roomSeat("tester", "cove", office())).toEqual({
    reason: "it shares its desk and cove has no free one",
  });
  // A desk with panes World does not list may hold another agent.
  const crowded = moveModel({
    atlas: { desks: [{ key: "big", agents: ["writer"], omitted: 2 }] },
    cove: { desks: [{ key: "full", agents: ["cook"] }] },
  });
  expect(roomSeat("writer", "cove", crowded)).toHaveProperty("reason");
});

test("another runtime's room takes only a desk of one terminal, and is marked a handoff", () => {
  const model = office();
  expect(roomSeat("pilot", "far", model)).toMatchObject({ handoff: true });
  expect(roomSeat("writer", "far", model)).toEqual({
    reason: "only a desk with one terminal moves to another runtime",
  });
  expect(roomSeat("tester", "far", model)).toHaveProperty("reason");
});

test("its own room, an offline one and a gone one say why", () => {
  expect(roomSeat("writer", "atlas", office())).toEqual({
    reason: "already in atlas",
  });
  const offline = moveModel({
    atlas: { desks: [{ key: "alone", agents: ["writer"] }] },
    cove: { stale: true, desks: [] },
  });
  expect(roomSeat("writer", "cove", offline)).toEqual({
    reason: "cove can't take it now",
  });
  expect(roomSeat("writer", "nowhere", offline)).toEqual({
    reason: "that room is gone",
  });
});

test("a carried agent dropped on a room's floor or free spot asks for that seat", () => {
  const model = office();
  for (const hit of [
    { kind: "room", key: "borealis" },
    { kind: "cell", roomKey: "borealis", cellIndex: 3 },
  ] as const) {
    const drag = townCarryFor({ kind: "agent", key: "writer" }, model)!;
    const target = townDropTarget(drag, hit, model);
    expect(target).toMatchObject({
      key: "borealis",
      label: "Move writer to borealis",
    });
    expect(townCarryCommand({ ...drag, target }, target.key!)).toEqual({
      kind: "desk",
      deskKey: "alone",
      roomKey: "borealis",
      agentKey: "writer",
    });
  }
  // Refused: the label says why before the drop.
  const drag = townCarryFor({ kind: "agent", key: "tester" }, model)!;
  expect(townDropTarget(drag, { kind: "room", key: "cove" }, model)).toEqual({
    key: null,
    label: "Move tester: it shares its desk and cove has no free one",
  });
});

test("a busy agent is refused by another runtime's room before it is let go, by its figure or its desk", () => {
  for (const [status, reason] of [
    ["working", "let it finish its work first"],
    ["blocked", "answer its question first"],
  ] as const) {
    const model = moveModel({
      atlas: {
        desks: [
          { key: "one", agents: ["writer"], status },
          { key: "two", agents: ["tester"] },
        ],
      },
      near: { desks: [{ key: "shell", shells: 1 }] },
      far: { host: "b", desks: [{ key: "distant", agents: ["scout"] }] },
    });
    for (const hit of [
      { kind: "agent", key: "writer" },
      { kind: "desk", key: "one" },
    ] as const) {
      const rooms = carryRooms(townCarryFor(hit, model), [], model);
      expect(rooms.get("far")).toContain(reason);
      expect(rooms.get("near")).toBeNull();
    }
    const resting = townCarryFor({ kind: "agent", key: "tester" }, model);
    expect(carryRooms(resting, [], model).get("far")).toBeNull();
  }
});
