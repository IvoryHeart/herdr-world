import {
  publishedStatus,
  type WorldAgentStatus,
} from "../../shared/agentStatus";
import type { WorldSnapshotResult } from "../../server/src/world/snapshot-types";

/** The states that mean an agent's turn ended: Herdr's done, or idle once seen. */
export const FINISHED: readonly WorldAgentStatus[] = ["done", "idle"];

/**
 * Our agents' published statuses on one host, in `panes` order, read only
 * from a fresh read: the host is ready, not stale, its rows come from its
 * current generation and, when `generation` is given, that is still the
 * generation the run started on. Returns null when the host is not freshly
 * read or any pane is missing, so a lost host or pane never counts as an
 * agent that finished.
 */
export function agentStates(
  snapshot: WorldSnapshotResult,
  connectionId: string,
  panes: readonly string[],
  generation?: number,
): { generation: number; statuses: WorldAgentStatus[] } | null {
  const host = snapshot.connections.find(
    (c) => c.connection_id === connectionId,
  );
  if (
    !host?.snapshot ||
    host.state !== "ready" ||
    host.stale ||
    host.snapshot_generation !== host.generation ||
    (generation !== undefined && host.generation !== generation)
  )
    return null;
  const rows = new Map(
    host.snapshot.panes.map((pane) => [pane.pane_id, pane.status]),
  );
  const statuses: WorldAgentStatus[] = [];
  for (const pane of panes) {
    if (!rows.has(pane)) return null;
    statuses.push(publishedStatus(rows.get(pane), host.stale));
  }
  return { generation: host.generation, statuses };
}

/** Every agent positively observed in one of `wanted` on a fresh read. */
export const allIn = (
  states: ReturnType<typeof agentStates>,
  wanted: readonly WorldAgentStatus[],
) =>
  states !== null &&
  states.statuses.length > 0 &&
  states.statuses.every((status) => wanted.includes(status));
