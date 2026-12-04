/**
 * World's finished, unreviewed agents as `world.snapshot` publishes them
 * (`finished`, shared/worldFinished.ts, #1694): oldest finish first, each on
 * its connection's pane. Town's reception, Board and `herdr-world ls` show
 * this set; no view watches agents finish itself.
 */

type WorldFinishedEntry = {
  pane: { connectionId: string; paneId: string };
  at?: number;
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
    entries.push({
      pane: { connectionId, paneId },
      ...(at === undefined ? {} : { at }),
    });
  }
  return { entries };
}
