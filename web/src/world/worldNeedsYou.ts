/**
 * World's one "needs you" set as `world.snapshot` publishes it
 * (shared/needsYou.ts, world-one-object task 7.2): the open
 * questions oldest first, each on the pane it was asked from or unplaced,
 * then the blocked agents on live hosts oldest first, and the count.
 * Desk, Board, Town, the Needs you list and the other-hosts list show this
 * set; none decides who needs you itself.
 */
import type { WorldLeafObject, WorldObject } from "./worldObject";

type WorldNeedsYouEntry =
  | {
      kind: "result";
      result: import("../../../shared/worldResults").WorldResult;
      at: number;
      pane?: WorldNeedsYouPane;
    }
  | { kind: "ask"; askId: string; at: number; pane?: WorldNeedsYouPane }
  | { kind: "blocked"; pane: WorldNeedsYouPane; at?: number };

type WorldNeedsYouPane = { connectionId: string; paneId: string };

export type WorldNeedsYou = {
  entries: WorldNeedsYouEntry[];
  count: number;
  resultCount?: number;
  /** Per connection: its placed questions and blocked agents. */
  byConnection: Readonly<Record<string, { asks: number; blocked: number }>>;
};

export const NO_NEEDS_YOU: WorldNeedsYou = {
  entries: [],
  count: 0,
  byConnection: {},
};

const text = (value: unknown) =>
  typeof value === "string" && value.length > 0 ? value : null;
const time = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) ? value : undefined;
const record = (value: unknown) =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

function pane(item: Record<string, unknown>): WorldNeedsYouPane | null {
  const connectionId = text(item.connection_id);
  const paneId = text(item.pane_id);
  return connectionId && paneId ? { connectionId, paneId } : null;
}

/** The published set, or none when World published none. */
export function parseWorldNeedsYou(value: unknown): WorldNeedsYou | undefined {
  const item = record(value);
  if (!item || !Array.isArray(item.entries)) return undefined;
  const entries: WorldNeedsYouEntry[] = [];
  for (const each of item.entries) {
    const entry = record(each);
    if (!entry) continue;
    const at = time(entry.at);
    const where = pane(entry);
    if (entry.kind === "ask" && text(entry.ask_id) && at !== undefined)
      entries.push({
        kind: "ask",
        askId: entry.ask_id as string,
        at,
        ...(where ? { pane: where } : {}),
      });
    else if (
      entry.kind === "result" &&
      record(entry.result) &&
      at !== undefined
    )
      entries.push({
        kind: "result",
        result:
          entry.result as import("../../../shared/worldResults").WorldResult,
        at,
      });
    else if (entry.kind === "blocked" && where)
      entries.push({
        kind: "blocked",
        pane: where,
        ...(at === undefined ? {} : { at }),
      });
  }
  const byConnection: Record<string, { asks: number; blocked: number }> = {};
  for (const [id, counts] of Object.entries(record(item.by_connection) ?? {})) {
    const value = record(counts);
    const asks = time(value?.asks) ?? 0;
    const blocked = time(value?.blocked) ?? 0;
    byConnection[id] = { asks, blocked };
  }
  return {
    entries,
    count: entries.length,
    byConnection,
    ...(time(item.result_count)
      ? { resultCount: time(item.result_count) }
      : {}),
  };
}

/** The published pane key: a connection's own pane. */
export const needsYouPaneKey = (connectionId: string, paneId: string) =>
  JSON.stringify([connectionId, paneId]);

const leavesByPane = (world: Pick<WorldObject, "leaves">) =>
  new Map(
    world.leaves.map((leaf) => [
      needsYouPaneKey(leaf.connectionId, leaf.pane.pane_id),
      leaf,
    ]),
  );

/**
 * Each placed question's agent or terminal among these leaves, by ask ID,
 * oldest question first. A question World left unplaced, or placed on a host
 * these leaves leave out, has none.
 */
export function placedAsks(
  published: WorldNeedsYou,
  world: Pick<WorldObject, "leaves">,
): ReadonlyMap<string, WorldLeafObject> {
  const result = new Map<string, WorldLeafObject>();
  if (!published.entries.length) return result;
  const leaves = leavesByPane(world);
  for (const entry of published.entries) {
    const leaf =
      entry.kind === "ask" && entry.pane
        ? leaves.get(
            needsYouPaneKey(entry.pane.connectionId, entry.pane.paneId),
          )
        : undefined;
    if (leaf) result.set(entry.kind === "ask" ? entry.askId : "", leaf);
  }
  return result;
}

/** The blocked agents World published, oldest first, among these leaves. */
export function blockedLeaves(
  published: WorldNeedsYou,
  world: Pick<WorldObject, "leaves">,
): WorldLeafObject[] {
  if (!published.entries.length) return [];
  const leaves = leavesByPane(world);
  return published.entries.flatMap((entry) => {
    const leaf =
      entry.kind === "blocked"
        ? leaves.get(
            needsYouPaneKey(entry.pane.connectionId, entry.pane.paneId),
          )
        : undefined;
    return leaf ? [leaf] : [];
  });
}
