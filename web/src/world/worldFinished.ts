/**
 * World's finished, unreviewed agents as `world.snapshot` publishes them
 * (`finished`, shared/worldFinished.ts, #1694): oldest finish first, each on
 * its connection's pane. Town's reception, Board and `herdr-world ls` show
 * this set; no view watches agents finish itself.
 */

import {
  validDeskIdentity,
  type DeskIdentity,
} from "../../../shared/deskState";

type WorldFinishedEntry = {
  pane: { connectionId: string; paneId: string };
  at?: number;
  /**
   * The identity and stop a review names, for a finish Desk has no stop for
   * (herdr-core): `world.desk.review` checks it against World's reads.
   */
  review?: { identity: DeskIdentity; stop: string };
  /** A failed task run World started (openspec project-tasks). */
  task?: true;
};

export type WorldFinished = { entries: WorldFinishedEntry[] };

const text = (value: unknown) =>
  typeof value === "string" && value.length > 0 ? value : null;
const record = (value: unknown) =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

/** The published set, or none when World published none. */
export function parseWorldFinished(value: unknown): WorldFinished | undefined {
  const item = record(value);
  if (!item || !Array.isArray(item.entries)) return undefined;
  const entries: WorldFinishedEntry[] = [];
  for (const each of item.entries) {
    const entry = record(each);
    const connectionId = text(entry?.connection_id);
    const paneId = text(entry?.pane_id);
    if (!entry || !connectionId || !paneId) continue;
    const at =
      typeof entry.at === "number" && Number.isFinite(entry.at)
        ? entry.at
        : undefined;
    const review = record(entry.review);
    const identity = review && {
      connection_id: review.connection_id,
      connection_generation: review.connection_generation,
      terminal_id: review.terminal_id,
      agent_session_fingerprint: review.agent_session_fingerprint,
    };
    const stop = text(review?.stop);
    entries.push({
      pane: { connectionId, paneId },
      ...(at === undefined ? {} : { at }),
      ...(identity && stop && validDeskIdentity(identity)
        ? { review: { identity, stop } }
        : {}),
      ...(entry.task === true ? { task: true as const } : {}),
    });
  }
  return { entries };
}
