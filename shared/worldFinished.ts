/**
 * World's one "finished, unreviewed" set (#1694), published as `finished` in
 * `world.snapshot`. Town's reception, Board and `herdr-world ls` show it;
 * none watches agents finish itself.
 *
 * An agent on a live host is finished when Herdr reports it done, or it is
 * idle and its turn ended: Desk's service saw the stop (its record's
 * `stopped_at`, within Desk's idle window) or the service saw it go from
 * working or blocked to idle (`seen`, both runtimes). Herdr reports a
 * finished turn as idle once it is seen, so the end of a turn is the fact.
 * It stays finished until its current stop is marked reviewed (Desk's
 * review mark, `deskReviewStop`) or it works again. A finish Desk has no
 * stop for (herdr-core: Desk observes Herdr TUI hosts) carries `review`, the
 * identity and stop `world.desk.review` names to mark it, checked against
 * what the service's reads saw (server/src/world/world-finishes.ts).
 *
 * A task run World started that failed (its terminal's published
 * `task_run`, shared/worldTaskRuns.ts) is finished too, never "needs you",
 * unless an agent runs in that terminal now: then the agent's finishes count.
 *
 * The entries are oldest finish first. A stale or offline host has none:
 * World cannot tell what its agents do now (shared/agentStatus.ts).
 */
import type { WorldAgentStatus } from "./agentStatus";
import {
  DESK_IDLE_WINDOW_MS,
  deskKey,
  deskReviewStop,
  type DeskIdentity,
  type DeskRecord,
} from "./deskState";
import {
  isAgentPane,
  liveConnection,
  type NeedsYouConnection,
  type WaitingSince,
  type WorldNeedsYou,
} from "./needsYou";
import { type WorldTaskRun, taskRunEndedAt } from "./worldTaskRuns";

/** What `world.desk.review` names to mark a finish Desk has no stop for. */
type WorldFinishReview = DeskIdentity & { stop: string };

type WorldFinishedEntry = {
  connection_id: string;
  pane_id: string;
  /** When the agent finished, if World knows. */
  at?: number;
  review?: WorldFinishReview;
  /**
   * A task run World started that failed (openspec project-tasks): it stays
   * finished until the task runs again there, an agent starts there or its
   * terminal closes.
   */
  task?: true;
};

export type WorldFinished = { entries: WorldFinishedEntry[] };

/**
 * What the service's reads saw of this Desk identity: when its turn ended
 * (null if they did not see it end), the stop a review of that finish names,
 * and whether that stop is marked reviewed.
 */
export type FinishSeen = (
  key: string,
) => { at: number | null; stop: string; reviewed: boolean } | null;

type Facts = {
  session_fingerprint?: unknown;
  last_activity_at?: unknown;
  task_run?: WorldTaskRun;
};

const time = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) && value > 0
    ? value
    : null;

/**
 * An agent pane's Desk identity, as every view reads it from its row.
 * @internal
 */
export function finishedIdentity(
  connection: Pick<
    NeedsYouConnection,
    "connection_id" | "generation" | "snapshot_generation"
  >,
  pane: Record<string, unknown>,
): DeskIdentity | null {
  if (typeof pane.terminal_id !== "string" || !pane.terminal_id) return null;
  const facts = (pane.facts ?? {}) as Facts;
  return {
    connection_id: connection.connection_id,
    connection_generation:
      connection.snapshot_generation ?? connection.generation,
    terminal_id: pane.terminal_id,
    agent_session_fingerprint:
      typeof facts.session_fingerprint === "string" && facts.session_fingerprint
        ? facts.session_fingerprint
        : null,
  };
}

export function worldFinished(
  connections: readonly NeedsYouConnection[],
  records: readonly DeskRecord[],
  seen: FinishSeen,
  now: number,
): WorldFinished {
  const byKey = new Map(records.map((record) => [deskKey(record), record]));
  const entries: WorldFinishedEntry[] = [];
  for (const connection of connections) {
    if (!liveConnection(connection)) continue;
    for (const pane of connection.snapshot?.panes ?? []) {
      const run = ((pane.facts ?? {}) as Facts).task_run;
      // An agent that runs there now has finishes of its own.
      if (run?.state === "failed" && !isAgentPane(pane)) {
        const at = taskRunEndedAt(run);
        entries.push({
          connection_id: connection.connection_id,
          pane_id: String(pane.pane_id),
          ...(at === null ? {} : { at }),
          task: true,
        });
        continue;
      }
      if (!isAgentPane(pane)) continue;
      const status = pane.status;
      if (status !== "idle" && status !== "done") continue;
      const identity = finishedIdentity(connection, pane);
      if (!identity) continue;
      const key = deskKey(identity);
      const record = byKey.get(key);
      const activity = time(((pane.facts ?? {}) as Facts).last_activity_at);
      const stop = deskReviewStop(
        record?.observed_stop_id ?? record?.stopped_at,
        activity,
      );
      if (record?.reviewed_stop != null && record.reviewed_stop === stop)
        continue;
      const service = seen(key);
      if (service?.reviewed) continue;
      const finishedAt = service?.at ?? null;
      const stoppedAt =
        record?.stopped_at != null &&
        now - record.stopped_at <= DESK_IDLE_WINDOW_MS
          ? record.stopped_at
          : null;
      if (status === "idle" && finishedAt === null && stoppedAt === null)
        continue;
      const at = finishedAt ?? stoppedAt ?? activity;
      // Desk names this stop when it has one; else the service's reads do.
      const deskStop =
        record?.observed_stop_id != null || record?.stopped_at != null;
      entries.push({
        connection_id: connection.connection_id,
        pane_id: String(pane.pane_id),
        ...(at === null ? {} : { at }),
        ...(!deskStop && service
          ? { review: { ...identity, stop: service.stop } }
          : {}),
      });
    }
  }
  entries.sort((left, right) => (left.at ?? 0) - (right.at ?? 0));
  return { entries };
}

type StatusCounts = Record<WorldAgentStatus, number>;
type FinishedConnection = {
  connection_id: string;
  snapshot?: {
    panes: Record<string, unknown>[];
    coverage?: {
      status: StatusCounts;
      by_workspace?: { workspace_id: string; status: StatusCounts }[];
    };
  } | null;
};

/**
 * A finished, unreviewed agent's published status is `done` (#1928), on
 * both runtimes: Herdr TUI reports a finished turn as done, but herdr-core
 * (and Herdr once a turn is seen) reports idle, and the finish is then only
 * in `finished`. The service applies this once to the reply's connections,
 * rows and status counts alike, so Town, Desk, Board, Spaces and
 * `herdr-world ls` read one state; reviewing the finish makes it idle
 * again. A failed task run is its terminal's finish, not an agent's, so it
 * changes no status. The rows and counts are copies.
 */
export function withFinishedStatuses<Connection extends FinishedConnection>(
  connections: readonly Connection[],
  finished: WorldFinished | undefined,
): Connection[] {
  const panes = new Map<string, Set<string>>();
  for (const entry of (finished?.entries ?? []).filter((each) => !each.task))
    panes.set(
      entry.connection_id,
      (panes.get(entry.connection_id) ?? new Set()).add(entry.pane_id),
    );
  return connections.map((connection) => {
    const done = panes.get(connection.connection_id);
    const snapshot = connection.snapshot;
    if (!done || !snapshot) return connection;
    const moved = new Map<string, number>();
    let total = 0;
    const rows = snapshot.panes.map((pane) => {
      if (pane.status !== "idle" || !done.has(String(pane.pane_id)))
        return pane;
      total += 1;
      const room = String(pane.workspace_id);
      moved.set(room, (moved.get(room) ?? 0) + 1);
      return { ...pane, status: "done" };
    });
    if (!total) return connection;
    const move = (counts: StatusCounts, n: number) => ({
      ...counts,
      idle: Math.max(0, counts.idle - n),
      done: counts.done + Math.min(n, counts.idle),
    });
    const coverage = snapshot.coverage;
    return {
      ...connection,
      snapshot: {
        ...snapshot,
        panes: rows,
        ...(coverage
          ? {
              coverage: {
                ...coverage,
                status: move(coverage.status, total),
                ...(coverage.by_workspace
                  ? {
                      by_workspace: coverage.by_workspace.map((room) =>
                        moved.has(room.workspace_id)
                          ? {
                              ...room,
                              status: move(
                                room.status,
                                moved.get(room.workspace_id)!,
                              ),
                            }
                          : room,
                      ),
                    }
                  : {}),
              },
            }
          : {}),
      },
    };
  });
}

/**
 * Needs you's waiting start from the service's reads (keyed by the pane's
 * Desk identity, as `finished` is), for an agent whose runtime reports no
 * activity time.
 */
export function waitingSinceOf(
  waiting: (key: string) => number | null,
): WaitingSince {
  return (connection, pane) => {
    const identity = finishedIdentity(connection, pane);
    return identity ? waiting(deskKey(identity)) : null;
  };
}

type ReceptionEntry = {
  kind: "blocked" | "done";
  connection_id: string;
  pane_id: string;
  /** When it began waiting or finished, if World knows. */
  at?: number;
};

/**
 * Reception's queue as World published it: the blocked agents in Needs you's
 * order, then the finished, unreviewed ones in finished order, each pane
 * once. Town's reception and call rail (web/src/world/town/townWaiting.ts)
 * and `herdr-world ls --json` (`reception`) read this one order.
 */
export function worldReception(
  needs: Pick<WorldNeedsYou, "entries"> | undefined,
  finished: WorldFinished | undefined,
): ReceptionEntry[] {
  const queue: ReceptionEntry[] = [];
  const placed = new Set<string>();
  const place = (
    kind: ReceptionEntry["kind"],
    connection_id: string,
    pane_id: string,
    at: number | undefined,
  ) => {
    const key = JSON.stringify([connection_id, pane_id]);
    if (placed.has(key)) return;
    placed.add(key);
    queue.push({
      kind,
      connection_id,
      pane_id,
      ...(at === undefined ? {} : { at }),
    });
  };
  for (const entry of needs?.entries ?? [])
    if (entry.kind === "blocked")
      place("blocked", entry.connection_id, entry.pane_id, entry.at);
  for (const entry of finished?.entries ?? [])
    place("done", entry.connection_id, entry.pane_id, entry.at);
  return queue;
}
