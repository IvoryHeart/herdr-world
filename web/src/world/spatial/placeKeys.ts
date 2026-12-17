/**
 * The keys World's own place settings are kept under, for every view that
 * shows rooms and desks (Town, the World view): a room's colour and spot, a
 * building's colour, a desk's colour and its pin. Each key is on the
 * connection a room or building is placed by (its Herdr endpoint's anchor
 * view, spatial/hostGroups.ts), so a takeover keeps them. Presentation keys
 * only: actions read each item's own refs.
 */

import type {
  HerdrOfficeProjection,
  OfficeDesk,
  OfficeHost,
  OfficeRoom,
} from "../herdrOfficeProjection";
import {
  hostColorKey,
  terminalColorKey,
  workspaceColorKey,
  type TerminalColorTarget,
} from "../terminalColor";

/**
 * What a room's colour and saved spot are kept under: its workspace's card
 * key, on the connection Town places it by (`placeConnectionId`, the anchor
 * view of its Herdr endpoint, spatial/hostGroups.ts), else its own.
 */
export const townRoomColorKey = (room: OfficeRoom) =>
  workspaceColorKey(townPlaceConnectionOf(room), room.workspaceRef.nativeId);

/** The connection a room's or building's place settings are kept under. */
export const townPlaceConnectionOf = (
  item:
    | Pick<OfficeRoom, "placeConnectionId" | "workspaceRef">
    | Pick<OfficeHost, "placeConnectionId" | "connectionId">,
) =>
  item.placeConnectionId ??
  ("workspaceRef" in item ? item.workspaceRef.connectionId : item.connectionId);

/** What a building's colour is kept under: its place connection's key. */
export const townHostColorKey = (
  host: Pick<OfficeHost, "placeConnectionId" | "connectionId">,
) => hostColorKey(townPlaceConnectionOf(host));

/** Each connection's workspace IDs, which qualify a colliding tab key. */
export function workspaceIdsOf(projection: HerdrOfficeProjection) {
  const ids = new Map<string, Set<string>>();
  for (const room of projection.rooms) {
    const { connectionId, nativeId } = room.workspaceRef;
    if (!ids.has(connectionId)) ids.set(connectionId, new Set());
    ids.get(connectionId)!.add(nativeId);
  }
  return ids;
}

export const deskTarget = (
  room: OfficeRoom,
  desk: OfficeDesk,
  ids: ReadonlyMap<string, ReadonlySet<string>>,
): TerminalColorTarget => ({
  connectionId: desk.tabRef.connectionId,
  workspaceId: room.workspaceRef.nativeId,
  tabId: desk.tabRef.nativeId,
  workspaceIds: ids.get(desk.tabRef.connectionId) ?? new Set(),
});

/**
 * Each place connection's workspace IDs (`townPlaceConnectionOf`), which
 * qualify a colliding tab key in a desk's pin key.
 */
export function placeWorkspaceIdsOf(projection: HerdrOfficeProjection) {
  const ids = new Map<string, Set<string>>();
  for (const room of projection.rooms) {
    const connectionId = townPlaceConnectionOf(room);
    if (!ids.has(connectionId)) ids.set(connectionId, new Set());
    ids.get(connectionId)!.add(room.workspaceRef.nativeId);
  }
  return ids;
}

/**
 * What a desk's pin is kept under: its tab's card key on the connection Town
 * places its room by, so a takeover of its endpoint (spatial/hostGroups.ts) keeps
 * the pin. Presentation and World's own pin order only: actions read the
 * desk's `tabRef`.
 */
export function deskPinKey(
  room: OfficeRoom,
  desk: OfficeDesk,
  ids: ReadonlyMap<string, ReadonlySet<string>>,
) {
  const connectionId = townPlaceConnectionOf(room);
  return terminalColorKey({
    connectionId,
    workspaceId: room.workspaceRef.nativeId,
    tabId: desk.tabRef.nativeId,
    workspaceIds: ids.get(connectionId) ?? new Set(),
  });
}

/** The key a Town desk's pin is saved under (`deskPinKey`), if it has a room. */
export function townDeskPinKey(
  projection: HerdrOfficeProjection,
  desk: OfficeDesk,
): string | null {
  const room = projection.rooms.find((entry) => entry.key === desk.roomKey);
  return room ? deskPinKey(room, desk, placeWorkspaceIdsOf(projection)) : null;
}

/** What a desk's colour is saved under: its Herdr tab on its connection. */
export function townDeskColorTarget(
  projection: HerdrOfficeProjection,
  desk: OfficeDesk,
): TerminalColorTarget | null {
  const room = projection.rooms.find((entry) => entry.key === desk.roomKey);
  return room ? deskTarget(room, desk, workspaceIdsOf(projection)) : null;
}
