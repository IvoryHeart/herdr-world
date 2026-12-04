import { expect, test } from "bun:test";
import { deskKey, deskReviewStop, type DeskRecord } from "./deskState";
import type { NeedsYouConnection } from "./needsYou";
import { finishedIdentity, worldFinished } from "./worldFinished";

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
  const seen = new Map([[keyOf(alpha, seenIdle), 900]]);
  const finished = worldFinished(
    [alpha],
    [record(alpha, stopped, { stopped_at: 700 })],
    (key) => seen.get(key),
    NOW,
  );
  expect(finished.entries).toEqual([
    { connection_id: "alpha", pane_id: "w1:p3", at: 50 },
    { connection_id: "alpha", pane_id: "w1:p2", at: 700 },
    { connection_id: "alpha", pane_id: "w1:p1", at: 900 },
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
