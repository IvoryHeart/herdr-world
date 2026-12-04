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
 * review mark, `deskReviewStop`) or it works again.
 *
 * The entries are oldest finish first. A stale or offline host has none:
 * World cannot tell what its agents do now (shared/agentStatus.ts).
 */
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
} from "./needsYou";

type WorldFinishedEntry = {
  connection_id: string;
  pane_id: string;
  /** When the agent finished, if World knows. */
  at?: number;
};

export type WorldFinished = { entries: WorldFinishedEntry[] };

/** When the service saw this Desk identity's turn end, if it did. */
export type FinishSeen = (key: string) => number | null | undefined;

type Facts = { session_fingerprint?: unknown; last_activity_at?: unknown };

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
      const finishedAt = seen(key) ?? null;
      const stoppedAt =
        record?.stopped_at != null &&
        now - record.stopped_at <= DESK_IDLE_WINDOW_MS
          ? record.stopped_at
          : null;
      if (status === "idle" && finishedAt === null && stoppedAt === null)
        continue;
      const at = finishedAt ?? stoppedAt ?? activity;
      entries.push({
        connection_id: connection.connection_id,
        pane_id: String(pane.pane_id),
        ...(at === null ? {} : { at }),
      });
    }
  }
  entries.sort((left, right) => (left.at ?? 0) - (right.at ?? 0));
  return { entries };
}
