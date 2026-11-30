/**
 * The one pin of each tab and room as every view reads it (openspec
 * world-one-object, tasks 6.1 and 6.2): World publishes `pins` in
 * `world.snapshot` (shared/worldPins.ts) and the replica shows pending pins
 * over them (worldReplica.ts). Town's desks, Board's cards, Spaces' tab bar,
 * room list and phone sheet, close guards and the Bin read it here; every
 * change is `pinThroughWorld` (worldCommands.ts).
 *
 * Pins this browser kept before World held them (`tabPins.v1`,
 * `workspacePins.v1`) are uploaded once through World and then retired.
 */
import { useSyncExternalStore } from "react";
import { cardKey, tabCardKey } from "../../../shared/terminalColor";
import type { WorldPins } from "../../../shared/worldPins";
import { worldLocalStorage } from "../browserStorage";
import { connectionStorageKey } from "../connectionStorage";
import { workspacePreferenceKey } from "../workspaceIdentity";
import { WORKSPACE_PINS_STORAGE_KEY } from "../workspacePins";
import {
  worldRuntimeStore,
  type WorldRuntimeConnection,
  type WorldRuntimeState,
} from "./runtimeStore";

const NONE: ReadonlySet<string> = new Set();
const NO_PINS: WorldPins = { tabs: {}, rooms: [] };

const connectionOf = (state: WorldRuntimeState, connectionId: string) =>
  state.connections.find((each) => each.connectionId === connectionId);

const workspaceIdsOf = (connection: WorldRuntimeConnection | undefined) =>
  new Set(
    connection?.snapshot?.workspaces.map((room) => room.workspace_id) ?? [],
  );

/** World's pins as every view shows them now. */
export const worldPins = () => worldRuntimeStore.get().pins ?? NO_PINS;

/** Whether World shows the tab pinned. */
export function worldTabPinned(connectionId: string, tabId: string) {
  const state = worldRuntimeStore.get();
  const key = tabCardKey(
    connectionId,
    tabId,
    workspaceIdsOf(connectionOf(state, connectionId)),
  );
  return Boolean(state.pins?.tabs[key]);
}

/** Whether World shows the room pinned. */
export function worldRoomPinned(connectionId: string, roomId: string) {
  return Boolean(
    worldRuntimeStore.get().pins?.rooms.includes(cardKey(connectionId, roomId)),
  );
}

const tabSets = new WeakMap<
  WorldPins,
  Map<string, { connection: unknown; tabs: ReadonlySet<string> }>
>();
const roomSets = new WeakMap<WorldPins, Map<string, ReadonlySet<string>>>();

/** A connection's pinned tab IDs; the same pins give the same set. */
export function pinnedTabIds(
  state: WorldRuntimeState,
  connectionId: string,
): ReadonlySet<string> {
  const pins = state.pins;
  const connection = connectionOf(state, connectionId);
  if (!pins || !connection?.snapshot) return NONE;
  let byConnection = tabSets.get(pins);
  if (!byConnection) tabSets.set(pins, (byConnection = new Map()));
  const held = byConnection.get(connectionId);
  if (held?.connection === connection.snapshot) return held.tabs;
  const workspaceIds = workspaceIdsOf(connection);
  const tabs = new Set(
    connection.snapshot.tabs
      .map((tab) => tab.tab_id)
      .filter(
        (tabId) => pins.tabs[tabCardKey(connectionId, tabId, workspaceIds)],
      ),
  );
  const set = tabs.size ? tabs : NONE;
  byConnection.set(connectionId, {
    connection: connection.snapshot,
    tabs: set,
  });
  return set;
}

/**
 * A connection's pinned room IDs; the same pins give the same set.
 * @internal exported for tests
 */
export function pinnedRoomIds(
  state: WorldRuntimeState,
  connectionId: string,
): ReadonlySet<string> {
  const pins = state.pins;
  if (!pins) return NONE;
  let byConnection = roomSets.get(pins);
  if (!byConnection) roomSets.set(pins, (byConnection = new Map()));
  const held = byConnection.get(connectionId);
  if (held) return held;
  const prefix = `${connectionId}:`;
  const rooms = new Set(
    pins.rooms
      .filter((key) => key.startsWith(prefix))
      .map((key) => key.slice(prefix.length)),
  );
  const set = rooms.size ? rooms : NONE;
  byConnection.set(connectionId, set);
  return set;
}

/** A connection's pinned tab IDs, as World publishes them. */
export function useWorldTabPins(connectionId: string): ReadonlySet<string> {
  const select = () =>
    connectionId ? pinnedTabIds(worldRuntimeStore.get(), connectionId) : NONE;
  return useSyncExternalStore(worldRuntimeStore.subscribe, select, select);
}

/** A connection's pinned room IDs, as World publishes them. */
export function useWorldRoomPins(connectionId: string): ReadonlySet<string> {
  const select = () =>
    connectionId ? pinnedRoomIds(worldRuntimeStore.get(), connectionId) : NONE;
  return useSyncExternalStore(worldRuntimeStore.subscribe, select, select);
}

/** World's pins, for views that read every connection's (Town, Board). */
export function useWorldPins(): WorldPins {
  return useSyncExternalStore(
    worldRuntimeStore.subscribe,
    worldPins,
    worldPins,
  );
}

/**
 * The browser keys pins lived under before World held them.
 * @internal exported for tests
 */
export const LEGACY_TAB_PINS_KEY = "tabPins.v1";
/** @internal exported for tests */
export const LEGACY_ROOM_PINS_KEY = WORKSPACE_PINS_STORAGE_KEY;

const strings = (raw: string | null): string[] => {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value)
      ? value
          .filter((each): each is string => typeof each === "string")
          .slice(0, 256)
      : [];
  } catch {
    return [];
  }
};

/**
 * The pins one connection kept in this browser (its raw `tabPins.v1` and
 * `workspacePins.v1` values) that World does not show yet: tab IDs and room
 * IDs it still has.
 * @internal exported for tests
 */
export function legacyPins(
  connection: WorldRuntimeConnection,
  pins: WorldPins,
  saved: { tabs: string | null; rooms: string | null },
) {
  const snapshot = connection.snapshot;
  if (!snapshot) return { tabs: [], rooms: [] };
  const id = connection.connectionId;
  const workspaceIds = workspaceIdsOf(connection);
  const savedTabs = new Set(strings(saved.tabs));
  const savedRooms = new Set(strings(saved.rooms));
  return {
    tabs: snapshot.tabs
      .map((tab) => tab.tab_id)
      .filter(
        (tabId) =>
          savedTabs.has(tabId) &&
          !pins.tabs[tabCardKey(id, tabId, workspaceIds)],
      ),
    rooms: snapshot.workspaces
      .filter(
        (room) =>
          savedRooms.has(workspacePreferenceKey(room)) &&
          !pins.rooms.includes(cardKey(id, room.workspace_id)),
      )
      .map((room) => room.workspace_id),
  };
}

type PinTarget =
  | { kind: "tab"; connectionId: string; tabId: string }
  | { kind: "room"; connectionId: string; roomId: string };
type Pin = (target: PinTarget, pinned: boolean) => Promise<string | null>;
type PinStorage = Pick<Storage, "getItem" | "removeItem" | "setItem">;

/**
 * Whether a connection's published snapshot holds every room, tab and pane
 * the host reported (its coverage counts), so an ID it lacks is gone rather
 * than left out by World's bounded publication.
 */
export function publishesEverything(connection: WorldRuntimeConnection) {
  const snapshot = connection.snapshot;
  const coverage = snapshot?.coverage;
  return Boolean(
    snapshot &&
      coverage &&
      coverage.workspaces === snapshot.workspaces.length &&
      coverage.tabs === snapshot.tabs.length &&
      coverage.panes === snapshot.panes.length,
  );
}

/**
 * Keep the saved entries World could not see in a browser key, or remove
 * the key once none is left or the snapshot shows they are gone.
 */
function retire(
  storage: PinStorage,
  key: string,
  unseen: readonly string[],
  complete: boolean,
) {
  if (complete || !unseen.length) storage.removeItem(key);
  else storage.setItem(key, JSON.stringify(unseen));
}

/**
 * Pin one connection's browser pins through World, then retire what it
 * uploaded. A pin World refused stays in the browser for the next load, and
 * so does a saved pin whose tab or room the bounded publication left out:
 * it is dropped only when the snapshot publishes everything and lacks it.
 * @internal exported for tests
 */
export async function uploadConnectionPins(
  connection: WorldRuntimeConnection,
  pin: Pin,
  storage: PinStorage,
) {
  const id = connection.connectionId;
  const tabsKey = connectionStorageKey(id, LEGACY_TAB_PINS_KEY);
  const roomsKey = connectionStorageKey(id, LEGACY_ROOM_PINS_KEY);
  const saved = {
    tabs: storage.getItem(tabsKey),
    rooms: storage.getItem(roomsKey),
  };
  if (saved.tabs === null && saved.rooms === null) return;
  const found = legacyPins(connection, worldPins(), saved);
  const failures = await Promise.all([
    ...found.tabs.map((tabId) =>
      pin({ kind: "tab", connectionId: id, tabId }, true),
    ),
    ...found.rooms.map((roomId) =>
      pin({ kind: "room", connectionId: id, roomId }, true),
    ),
  ]);
  if (failures.some(Boolean)) return;
  const tabs = new Set(connection.snapshot?.tabs.map((tab) => tab.tab_id));
  const rooms = new Set(
    connection.snapshot?.workspaces.map((room) => workspacePreferenceKey(room)),
  );
  const complete = publishesEverything(connection);
  if (saved.tabs !== null)
    retire(
      storage,
      tabsKey,
      strings(saved.tabs).filter((tabId) => !tabs.has(tabId)),
      complete,
    );
  if (saved.rooms !== null)
    retire(
      storage,
      roomsKey,
      strings(saved.rooms).filter((room) => !rooms.has(room)),
      complete,
    );
}

/**
 * Upload each connection's browser pins through World once it is observed
 * live (`uploadConnectionPins`), once per connection and page load.
 */
export function uploadLegacyPins(
  pin: Pin,
  storage: PinStorage = worldLocalStorage,
) {
  const tried = new Set<string>();
  const check = () => {
    const state = worldRuntimeStore.get();
    if (state.status !== "ready" || !state.pins) return;
    for (const connection of state.connections)
      if (
        !tried.has(connection.connectionId) &&
        connection.actionable &&
        !connection.stale &&
        connection.snapshot
      ) {
        tried.add(connection.connectionId);
        void uploadConnectionPins(connection, pin, storage);
      }
  };
  check();
  return worldRuntimeStore.subscribe(check);
}
