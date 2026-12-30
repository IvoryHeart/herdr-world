import { expect, test } from "bun:test";
import {
  type GroupMovePlan,
  groupMoveSummary,
  planGroupMove,
  runGroupMove,
} from "./groupMove";
import { moveModel } from "./moveModel.fixture";
import type { TownMoveOutcome } from "./townMoves";

const rooms = () => ({
  atlas: {
    desks: [
      { key: "d1", agents: ["writer"] },
      { key: "d2", agents: ["tester"] },
      { key: "d3", agents: ["critic", "helper"] },
      { key: "d4", shells: 1 },
    ],
  },
  borealis: { desks: [{ key: "d5", agents: ["pilot"] }] },
  cove: { desks: [{ key: "d6", shells: 1 }] },
  far: { host: "b", desks: [{ key: "d7", agents: ["scout"] }] },
});
const planned = (keys: string[], room: string, model = moveModel(rooms())) => {
  const plan = planGroupMove(keys, room, model);
  if ("reason" in plan) throw new Error(plan.reason);
  return plan;
};
const moved: TownMoveOutcome = {
  status: "moved",
  tab_id: "t",
  workspace_id: "w",
};
/** Runs `plan`, answering each move in turn; returns the rows and what was sent. */
async function run(
  plan: GroupMovePlan,
  answers: (TownMoveOutcome | Error)[],
  model = () => moveModel(rooms()),
  left: (sent: number) => boolean = () => false,
) {
  const sent: unknown[] = [];
  const rows = await runGroupMove(plan, {
    model,
    send: async (command) => {
      const answer = answers[sent.push(command) - 1]!;
      if (answer instanceof Error) throw answer;
      return answer;
    },
    onRows: () => undefined,
    left: () => left(sent.length),
  });
  return {
    sent,
    rows,
    states: Object.fromEntries(rows.map((row) => [row.key, row.state])),
  };
}

test("a plan names who moves; desk mates go in one move and those there stay", () => {
  const plan = planned(["writer", "critic", "helper", "pilot"], "borealis");
  expect(plan.title).toBe("Move 3 agents to borealis");
  expect(
    plan.steps.map((step) => step.members.map((member) => member.label)),
  ).toEqual([["writer"], ["critic", "helper"]]);
  expect(plan.stays.map((member) => member.label)).toEqual(["pilot"]);
  expect(planGroupMove(["pilot"], "borealis", moveModel(rooms()))).toEqual({
    reason: "It is already in borealis",
  });
});

test("two agents leaving shared desks never get the same free desk", () => {
  const model = moveModel({
    atlas: {
      desks: [
        { key: "d1", agents: ["one", "stays-1"] },
        { key: "d2", agents: ["two", "stays-2"] },
      ],
    },
    cove: {
      desks: [
        { key: "f1", shells: 1 },
        { key: "f2", shells: 1 },
      ],
    },
  });
  expect(
    planned(["one", "two"], "cove", model).steps.map((step) => step.command),
  ).toEqual([
    { kind: "agent", agentKey: "one", deskKey: "f1" },
    { kind: "agent", agentKey: "two", deskKey: "f2" },
  ]);
});

test("a view that still shows the desks as they were gives no desk out twice", async () => {
  const behind = moveModel({
    atlas: {
      desks: [
        { key: "s1", agents: ["writer", "pilot"] },
        { key: "s2", agents: ["tester", "scout"] },
      ],
    },
    cove: {
      desks: [
        { key: "f1", shells: 1 },
        { key: "f2", shells: 1 },
      ],
    },
  });
  const plan = planned(["writer", "tester"], "cove", behind);
  const { sent, states } = await run(plan, [moved, moved], () => behind);
  expect(sent).toEqual([
    { kind: "agent", agentKey: "writer", deskKey: "f1" },
    { kind: "agent", agentKey: "tester", deskKey: "f2" },
  ]);
  expect(states).toEqual({ writer: "moved", tester: "moved" });
});

test("nothing more is sent once whoever asked has left", async () => {
  const plan = planned(["writer", "tester"], "borealis");
  const { sent, states } = await run(
    plan,
    [moved, moved],
    undefined,
    (count) => count > 0,
  );
  expect(sent).toHaveLength(1);
  expect(states).toEqual({ writer: "moved", tester: "skipped" });
});

test("a set that would close a room or restart an agent is refused whole", () => {
  const model = moveModel({
    atlas: {
      desks: [
        { key: "d1", agents: ["writer"] },
        { key: "d2", agents: ["tester"] },
      ],
    },
    borealis: { desks: [{ key: "d3", agents: ["pilot"] }] },
    far: { host: "b", desks: [{ key: "d4", agents: ["scout"] }] },
  });
  expect(planGroupMove(["writer", "tester"], "borealis", model)).toEqual({
    reason: "That would close atlas: move its last desk on its own",
  });
  // One of the two leaves a desk behind: that is fine.
  expect(planGroupMove(["writer"], "borealis", model)).toHaveProperty("steps");
  expect(planGroupMove(["writer", "scout"], "borealis", model)).toEqual({
    reason: "scout would restart on another runtime: move it on its own",
  });
  expect(planGroupMove(["writer", "ghost"], "borealis", model)).toEqual({
    reason: "One of the selected agents has gone",
  });
});

test("the moves run one by one, each with its own result", async () => {
  const { sent, states, rows } = await run(
    planned(["writer", "tester", "pilot"], "borealis"),
    [moved, moved],
  );
  expect(sent).toEqual([
    { kind: "desk", deskKey: "d1", roomKey: "borealis", agentKey: "writer" },
    { kind: "desk", deskKey: "d2", roomKey: "borealis", agentKey: "tester" },
  ]);
  expect(states).toEqual({ writer: "moved", tester: "moved", pilot: "stays" });
  expect(groupMoveSummary(rows)).toBe("Moved 2 agents");
});

test("a refusal stops the rest, and says who and why", async () => {
  const { sent, states, rows } = await run(
    planned(["writer", "tester", "critic", "helper"], "borealis"),
    [moved, { status: "refused", reason: "busy", message: "It is busy." }],
  );
  expect(sent).toHaveLength(2);
  expect(states).toEqual({
    writer: "moved",
    tester: "refused",
    critic: "skipped",
    helper: "skipped",
  });
  expect(groupMoveSummary(rows)).toBe(
    "Moved 1 of 4 · tester did not move: It is busy.",
  );
});

test("an unknown result stops the rest and is never called a refusal", async () => {
  for (const answer of [
    new Error("timeout"),
    {
      status: "failed" as const,
      message: "World could not tell.",
      rolled_back: false,
    },
  ]) {
    const { sent, states } = await run(
      planned(["writer", "tester"], "borealis"),
      [answer],
    );
    expect(sent).toHaveLength(1);
    expect(states).toEqual({ writer: "unknown", tester: "skipped" });
  }
});

test("an agent on a reconnected runtime, or gone, is not moved", async () => {
  const plan = planned(["writer", "tester"], "borealis");
  // The host reconnected after the group was made: a new generation.
  const { sent, states } = await run(plan, [], () => moveModel(rooms(), 2));
  expect(sent).toEqual([]);
  expect(states).toEqual({ writer: "refused", tester: "skipped" });
});

test("a room that came down to its last desk meanwhile is not closed", async () => {
  const plan = planned(["writer"], "borealis");
  const { sent, rows } = await run(plan, [], () =>
    moveModel({
      atlas: { desks: [{ key: "d1", agents: ["writer"] }] },
      borealis: { desks: [] },
    }),
  );
  expect(sent).toEqual([]);
  expect(rows[0]?.detail).toStartWith("That would close atlas");
});
