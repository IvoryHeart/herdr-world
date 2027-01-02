import { runtimeHas } from "./runtimeAbilities";
/**
 * One pin per tab and per room (openspec world-one-object, tasks 6.1 and
 * 6.2). World derives it once per publication and publishes it as `pins` in
 * `world.snapshot`; Town's desks, Board's cards, Spaces' tabs and rooms, the
 * phone sheet, close guards and the Bin read it, and every pin or unpin is a
 * `world.command` (field `pinned`).
 *
 * - A herdr-core tab is pinned while any of its terminals carries Herdr's
 *   shared `herdr.pinned` label (the runtime's own pin, shared with Herdr's
 *   apps). World keeps only its rank.
 * - A Herdr TUI tab has no runtime pin: World keeps it in its own store
 *   (Board document `desk_pins`, keyed by the tab's card key), with its rank.
 * - A room's pin is World's own for both runtimes, kept beside the tab pins
 *   under the room's card key, as colours keep rooms and tabs side by side.
 * - Two connections of one Herdr endpoint show the same tabs, so a pin is
 *   kept under the endpoint's anchor and published under every view's key.
 *
 * Keys are Board card keys (shared/terminalColor.ts), so every view looks a
 * pin up the way it looks up a colour.
 */
import { cardKey, tabCardKey } from "./terminalColor";

type Row = Record<string, unknown>;

/** A connection as `world.snapshot` publishes it, as far as this reads it. */
export type PinsConnection = {
  connection_id: string;
  runtime?: string;
  snapshot: { workspaces: Row[]; tabs: Row[]; panes: Row[] } | null;
};

/** World's saved pins (Board document `desk_pins`), by card key. */
export type SavedPins = Readonly<
  Record<string, { rank?: number | null } | undefined>
>;

export type WorldPins = {
  /** Pinned tabs by card key, with their rank among a room's pinned desks. */
  tabs: Record<string, { rank: number | null }>;
  /** Pinned rooms by card key. */
  rooms: string[];
};

const NO_ANCHORS: ReadonlyMap<string, string> = new Map();
const text = (value: unknown) =>
  typeof value === "string" && value ? value : null;

/** The card key a pin is kept under: the endpoint's anchor's, else its own. */
export const anchoredKey = (
  key: string,
  connectionId: string,
  anchors: ReadonlyMap<string, string>,
) => {
  const anchor = anchors.get(connectionId);
  return anchor ? `${anchor}:${key.slice(connectionId.length + 1)}` : key;
};

/** A core tab is pinned while any of its terminals is (shared label). */
export const coreTabPinned = (panes: readonly Row[], tabId: string) =>
  panes.some((pane) => pane.tab_id === tabId && pane.favourite === true);

/**
 * The pins World publishes: every observed tab and room that is pinned,
 * under each view connection's own key.
 */
export function publishedPins(
  connections: readonly PinsConnection[],
  saved: SavedPins,
  anchors: ReadonlyMap<string, string> = NO_ANCHORS,
): WorldPins {
  const tabs: WorldPins["tabs"] = {};
  const rooms: string[] = [];
  const savedPin = (key: string, connectionId: string) =>
    saved[anchoredKey(key, connectionId, anchors)] ?? saved[key];
  for (const connection of connections) {
    const snapshot = connection.snapshot;
    if (!snapshot) continue;
    const id = connection.connection_id;
    const workspaceIds = new Set(
      snapshot.workspaces.flatMap((row) => text(row.workspace_id) ?? []),
    );
    for (const workspaceId of workspaceIds) {
      const key = cardKey(id, workspaceId);
      if (savedPin(key, id)) rooms.push(key);
    }
    for (const tab of snapshot.tabs) {
      const tabId = text(tab.tab_id);
      if (!tabId) continue;
      const key = tabCardKey(id, tabId, workspaceIds);
      const pin = savedPin(key, id);
      const pinned = runtimeHas(connection.runtime, "sharedLayout")
        ? coreTabPinned(snapshot.panes, tabId)
        : Boolean(pin);
      if (pinned)
        tabs[key] = {
          rank: typeof pin?.rank === "number" ? pin.rank : null,
        };
    }
  }
  return { tabs, rooms };
}

const LIMIT = 4096;

/** `pins` as World published it; null when absent or malformed. */
export function parseWorldPins(value: unknown): WorldPins | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const input = value as { tabs?: unknown; rooms?: unknown };
  if (
    !input.tabs ||
    typeof input.tabs !== "object" ||
    Array.isArray(input.tabs) ||
    !Array.isArray(input.rooms)
  )
    return null;
  const tabs: WorldPins["tabs"] = {};
  for (const [key, pin] of Object.entries(input.tabs).slice(0, LIMIT)) {
    const rank = (pin as { rank?: unknown } | null)?.rank;
    tabs[key] = {
      rank: typeof rank === "number" && Number.isFinite(rank) ? rank : null,
    };
  }
  const rooms = input.rooms
    .slice(0, LIMIT)
    .filter((key): key is string => typeof key === "string" && key !== "");
  return { tabs, rooms };
}
