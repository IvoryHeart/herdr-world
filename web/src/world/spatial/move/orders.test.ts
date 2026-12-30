import { expect, test } from "bun:test";
import { moveModel } from "./moveModel.fixture";
import { orderFor, type OrderTarget } from "./orders";

const model = (statuses: Record<string, string> = {}) => {
  const made = moveModel({
    atlas: {
      desks: [
        { key: "d1", agents: ["writer"] },
        { key: "d2", agents: ["tester"] },
        { key: "d3", agents: ["critic", "helper"] },
      ],
    },
    borealis: { desks: [{ key: "d4", agents: ["pilot"] }] },
  });
  for (const [key, status] of Object.entries(statuses))
    (made.agents.get(key) as { semanticStatus: string }).semanticStatus =
      status;
  return made;
};
const room = (key: string): OrderTarget => ({ kind: "room", key });
const pull: OrderTarget = {
  kind: "pullRequest",
  ref: "example/shop#12",
  why: "its checks fail",
};

test("a room moves one agent at once and shows several who goes first", () => {
  expect(orderFor(["writer"], room("borealis"), model())).toMatchObject({
    kind: "move",
    command: { kind: "desk", deskKey: "d1", roomKey: "borealis" },
  });
  const group = orderFor(["writer", "tester"], room("borealis"), model());
  expect(group).toMatchObject({
    kind: "group",
    label: "Move 2 agents to borealis",
  });
  // On one of its desks, several still go to the room.
  expect(
    orderFor(["writer", "tester"], { kind: "desk", key: "d4" }, model()),
  ).toMatchObject({ kind: "group", label: "Move 2 agents to borealis" });
});

test("where they can't go, the pointer says why", () => {
  expect(orderFor(["writer"], room("atlas"), model())).toMatchObject({
    kind: "none",
    reason: expect.stringContaining("already"),
  });
  expect(orderFor(["critic"], room("borealis"), model())).toMatchObject({
    kind: "none",
    reason: expect.stringContaining("no free"),
  });
});

test("a pull request goes to one agent, a resting one first, filled in", () => {
  expect(
    orderFor(
      ["writer", "tester"],
      pull,
      model({ writer: "working", tester: "idle" }),
    ),
  ).toEqual({
    kind: "message",
    agentKey: "tester",
    text: "Please look at example/shop#12: its checks fail.",
    label: "Write to tester about #12",
  });
  expect(
    orderFor(
      ["writer", "tester"],
      pull,
      model({ writer: "working", tester: "working" }),
    ),
  ).toMatchObject({ agentKey: "writer" });
});

test("another agent is written about; an agent selected is not", () => {
  expect(
    orderFor(["writer"], { kind: "agent", key: "pilot" }, model()),
  ).toMatchObject({
    kind: "message",
    agentKey: "writer",
    text: "About pilot in borealis: ",
  });
  expect(
    orderFor(["writer"], { kind: "agent", key: "writer" }, model()),
  ).toEqual({ kind: "none", reason: null });
});

test("the bin takes one at a time; the ground and no selection order nothing", () => {
  const stop: OrderTarget = { kind: "bin", stop: "home" };
  expect(orderFor(["writer"], stop, model())).toMatchObject({
    kind: "bin",
    agentKey: "writer",
    stop: "home",
  });
  expect(orderFor(["writer", "tester"], stop, model())).toMatchObject({
    kind: "none",
    reason: "Only one agent at a time goes in the bin",
  });
  expect(orderFor(["writer"], null, model())).toEqual({
    kind: "none",
    reason: null,
  });
  expect(orderFor([], room("borealis"), model())).toEqual({
    kind: "none",
    reason: null,
  });
});
