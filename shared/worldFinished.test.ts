import { expect, test } from "bun:test";
import { deskKey, deskReviewStop, type DeskRecord } from "./deskState";
import type { NeedsYouConnection } from "./needsYou";
import {
  finishedIdentity,
  worldFinished,
  worldReception,
  withFinishedStatuses,
} from "./worldFinished";

const PRINT = "a".repeat(64);
const agentPane = (
  pane_id: string,
  status: string,
  extra: Record<string, unknown> = {},
) => ({
  pane_id,
  terminal_id: `terminal-${pane_id}`,
  agent: "claude",
  status,
  facts: { session_fingerprint: PRINT, last_activity_at: 500 },
  ...extra,
});
const host = (
  panes: Record<string, unknown>[],
  extra: Partial<NeedsYouConnection> = {},
): NeedsYouConnection => ({
  connection_id: "alpha",
  state: "ready",
  generation: 2,
  snapshot_generation: 2,
  stale: false,
  actionable: true,
  snapshot: { panes, agents: [] },
  ...extra,
});
const keyOf = (connection: NeedsYouConnection, pane: Record<string, unknown>) =>
  deskKey(finishedIdentity(connection, pane)!);
const record = (
  connection: NeedsYouConnection,
  pane: Record<string, unknown>,
  extra: Partial<DeskRecord>,
): DeskRecord => ({
  ...finishedIdentity(connection, pane)!,
  reviewed_stop: null,
  stopped_at: null,
  opened_at: null,
  observed_stop_id: null,
  ...extra,
});
const none = () => null;
const NOW = 10_000;

test("done agents and idle agents whose turn ended are finished, oldest first", () => {
  const seenIdle = agentPane("w1:p1", "idle");
  const stopped = agentPane("w1:p2", "idle");
  const done = agentPane("w1:p3", "done", {
    facts: { session_fingerprint: PRINT, last_activity_at: 50 },
  });
  const quiet = agentPane("w1:p4", "idle");
  const working = agentPane("w1:p5", "working");
  const alpha = host([seenIdle, stopped, done, quiet, working]);
  const seen = new Map([
    [keyOf(alpha, seenIdle), { at: 900, stop: "seen:p1", reviewed: false }],
  ]);
  const finished = worldFinished(
    [alpha],
    [record(alpha, stopped, { stopped_at: 700 })],
    (key) => seen.get(key) ?? null,
    NOW,
  );
  expect(finished.entries).toEqual([
    { connection_id: "alpha", pane_id: "w1:p3", at: 50 },
    { connection_id: "alpha", pane_id: "w1:p2", at: 700 },
    // Desk has no stop for it: World publishes what a review names.
    {
      connection_id: "alpha",
      pane_id: "w1:p1",
      at: 900,
      review: { ...finishedIdentity(alpha, seenIdle)!, stop: "seen:p1" },
    },
  ]);
  // Its review, as the service's reads saw it, takes it out of the set.
  seen.set(keyOf(alpha, seenIdle), {
    at: 900,
    stop: "seen:p1",
    reviewed: true,
  });
  expect(
    worldFinished([alpha], [], (key) => seen.get(key) ?? null, NOW).entries,
  ).toEqual([{ connection_id: "alpha", pane_id: "w1:p3", at: 50 }]);
});

test("reception queues the blocked agents in Needs you's order, then the finished ones, each pane once", () => {
  expect(
    worldReception(
      {
        entries: [
          { kind: "ask", ask_id: "q1", at: 1 },
          { kind: "blocked", connection_id: "b", pane_id: "p2", at: 5 },
          { kind: "blocked", connection_id: "a", pane_id: "p1" },
        ],
      },
      {
        entries: [
          { connection_id: "a", pane_id: "p3", at: 2 },
          { connection_id: "a", pane_id: "p1", at: 3 },
        ],
      },
    ),
  ).toEqual([
    { kind: "blocked", connection_id: "b", pane_id: "p2", at: 5 },
    { kind: "blocked", connection_id: "a", pane_id: "p1" },
    { kind: "done", connection_id: "a", pane_id: "p3", at: 2 },
  ]);
});

test("an agent whose current stop is marked reviewed is not finished", () => {
  const pane = agentPane("w1:p1", "done");
  const alpha = host([pane]);
  const reviewed = record(alpha, pane, {
    stopped_at: 700,
    observed_stop_id: "stop-7",
    reviewed_stop: deskReviewStop("stop-7", 500),
  });
  expect(worldFinished([alpha], [reviewed], none, NOW).entries).toEqual([]);
  // A later turn (new activity) is a new stop: finished again.
  const later = agentPane("w1:p1", "done", {
    facts: { session_fingerprint: PRINT, last_activity_at: 800 },
  });
  expect(worldFinished([host([later])], [reviewed], none, NOW).entries).toEqual(
    [{ connection_id: "alpha", pane_id: "w1:p1", at: 700 }],
  );
});

test("a stop older than Desk's idle window, or another session's, does not finish an idle agent", () => {
  const pane = agentPane("w1:p1", "idle");
  const alpha = host([pane]);
  const old = record(alpha, pane, { stopped_at: 1 });
  expect(
    worldFinished([alpha], [old], none, 1 + 13 * 60 * 60_000).entries,
  ).toEqual([]);
  const other = { ...old, agent_session_fingerprint: "b".repeat(64) };
  expect(worldFinished([alpha], [other], none, 2).entries).toEqual([]);
});

test("a stale, offline or regenerated host has no finished agents", () => {
  const pane = agentPane("w1:p1", "done");
  for (const extra of [
    { stale: true },
    { state: "offline" },
    { actionable: false },
    { snapshot_generation: 1 },
  ] as Partial<NeedsYouConnection>[])
    expect(worldFinished([host([pane], extra)], [], none, NOW).entries).toEqual(
      [],
    );
});

test("a finished, unreviewed idle agent is published done, in its row and counts (#1928)", () => {
  const counts = (idle: number, done: number) => ({
    working: 1,
    idle,
    blocked: 0,
    done,
    unknown: 0,
  });
  const connection = {
    connection_id: "core",
    snapshot: {
      panes: [
        { pane_id: "a", workspace_id: "w1", status: "idle" },
        { pane_id: "b", workspace_id: "w2", status: "idle" },
        { pane_id: "c", workspace_id: "w2", status: "working" },
        { pane_id: "d", workspace_id: "w2", status: "done" },
      ],
      coverage: {
        status: counts(2, 1),
        by_workspace: [
          { workspace_id: "w1", status: counts(1, 0) },
          { workspace_id: "w2", status: counts(1, 1) },
        ],
      },
    },
  };
  const other = { ...connection, connection_id: "tui" };
  const finished = {
    entries: [
      { connection_id: "core", pane_id: "b" },
      { connection_id: "core", pane_id: "d" },
    ],
  };
  const [core, tui] = withFinishedStatuses([connection, other], finished);
  expect(core!.snapshot.panes.map((pane) => pane.status)).toEqual([
    "idle",
    "done",
    "working",
    "done",
  ]);
  expect(core!.snapshot.coverage).toEqual({
    status: counts(1, 2),
    by_workspace: [
      { workspace_id: "w1", status: counts(1, 0) },
      { workspace_id: "w2", status: counts(0, 2) },
    ],
  });
  // Another host's same pane IDs are not its finishes; nothing is changed.
  expect(tui).toBe(other);
  expect(connection.snapshot.panes[1]!.status).toBe("idle");
  expect(withFinishedStatuses([connection], undefined)[0]).toBe(connection);
});

test("a failed task run World started is finished, never needs you, and leaves when it runs again", () => {
  const failed = {
    pane_id: "w1:p9",
    terminal_id: "terminal-w1:p9",
    status: "unknown",
    facts: {
      task_run: {
        name: "test",
        from: "package.json",
        state: "failed",
        exit_code: 1,
        started_at: 100,
        seconds: 2,
      },
    },
  };
  const alpha = host([failed]);
  expect(worldFinished([alpha], [], none, NOW).entries).toEqual([
    { connection_id: "alpha", pane_id: "w1:p9", at: 2100, task: true },
  ]);
  // Its terminal is no agent: no row or count turns done (#1928).
  const shell = {
    connection_id: "alpha",
    snapshot: { panes: [{ pane_id: "w1:p9", status: "idle" }] },
  };
  expect(
    withFinishedStatuses([shell], {
      entries: [{ connection_id: "alpha", pane_id: "w1:p9", task: true }],
    })[0],
  ).toBe(shell);
  const again = {
    ...failed,
    facts: {
      task_run: { name: "test", from: "package.json", state: "running" },
    },
  };
  expect(worldFinished([host([again])], [], none, NOW).entries).toEqual([]);
  // A host World lost contact with publishes no finished run.
  expect(
    worldFinished(
      [host([failed], { stale: true, actionable: false })],
      [],
      none,
      NOW,
    ).entries,
  ).toEqual([]);
});

test("an agent in a terminal whose task failed earlier has its own finishes, and the old run none", () => {
  const run = {
    name: "test",
    from: "package.json",
    state: "failed",
    exit_code: 1,
    started_at: 100,
    seconds: 2,
  };
  const agent = (status: string) =>
    agentPane("w1:p9", status, {
      facts: { session_fingerprint: PRINT, task_run: run },
    });
  const at = (
    status: string,
    seen: { at: number; stop: string; reviewed: boolean } | null,
  ) => worldFinished([host([agent(status)])], [], () => seen, NOW);
  const seen = { at: 900, stop: "seen:p9", reviewed: false };

  const done = at("idle", seen);
  expect(done.entries).toEqual([
    {
      connection_id: "alpha",
      pane_id: "w1:p9",
      at: 900,
      review: {
        ...finishedIdentity(host([agent("idle")]), agent("idle"))!,
        stop: "seen:p9",
      },
    },
  ]);
  const shown = withFinishedStatuses([host([agent("idle")])], done);
  expect(shown[0]!.snapshot!.panes[0]!.status).toBe("done");

  // Working, reviewed, or idle with no finish seen: nothing waits, so
  // reception does not show it for the old run.
  for (const left of [
    at("working", null),
    at("idle", { ...seen, reviewed: true }),
    at("idle", null),
  ]) {
    expect(left.entries).toEqual([]);
    expect(worldReception(undefined, left)).toEqual([]);
  }
});
