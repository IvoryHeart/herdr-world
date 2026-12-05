import type {
  HerdrOfficeProjection,
  OfficeAgent,
  OfficeDesk,
  OfficeHost,
  OfficePaneDevice,
  OfficeRoom,
} from "../herdrOfficeProjection";
import {
  hostColorKey,
  placeColor,
  terminalColor,
  terminalColorKey,
  workspaceColorKey,
  type TerminalColor,
  type TerminalColorTarget,
  type TerminalColors,
} from "../terminalColor";
import type { DeskPins } from "../deskPins";
import type { TownInput } from "./townLayout";
import { NO_ROOM_SPOTS, type TownRoomSpots } from "./townRoomPlace";
import { townBuildingOf } from "./townBuildings";

export type TownSeatRef = { deskKey: string; seat: number };

/** Indexed view of one Office projection for the town scene. */
export type TownModel = {
  projection: HerdrOfficeProjection;
  input: TownInput;
  hosts: ReadonlyMap<string, OfficeHost>;
  rooms: ReadonlyMap<string, OfficeRoom>;
  desks: ReadonlyMap<string, OfficeDesk>;
  devices: ReadonlyMap<string, OfficePaneDevice>;
  /** Agents of presented rooms; the complete roster stays on the projection. */
  agents: ReadonlyMap<string, OfficeAgent>;
  agentSeats: ReadonlyMap<string, TownSeatRef>;
  roomCounts: ReadonlyMap<string, TownRoomCounts>;
  /** Each desk's terminal colour (its Herdr tab's, see terminalColor.ts). */
  deskColors: ReadonlyMap<string, TerminalColor>;
  /** Rooms' and buildings' chosen colours; absent ones use their defaults. */
  placeColors: TownPlaceColors;
  /**
   * Pinned desks (useDeskPins.ts): they take their rooms' first seats, on
   * the room's rug, and their agents stay at them.
   */
  deskPins: ReadonlyMap<string, TownDeskPin>;
};

/**
 * A pinned desk: the key its pin is saved under, and its saved place among
 * its room's pinned seats (null: none, it follows the saved ones in tab order).
 */
export type TownDeskPin = { key: string; rank: number | null };

export type TownPlaceColors = {
  rooms: ReadonlyMap<string, TerminalColor>;
  hosts: ReadonlyMap<string, TerminalColor>;
};
export const NO_PLACE_COLORS: TownPlaceColors = {
  rooms: new Map(),
  hosts: new Map(),
};

/**
 * What a room's colour and saved spot are kept under: its workspace's card
 * key, on the connection Town places it by (`placeConnectionId`, the anchor
 * view of its Herdr endpoint, townBuildings.ts), else its own.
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
const townHostColorKey = (
  host: Pick<OfficeHost, "placeConnectionId" | "connectionId">,
) => hostColorKey(townPlaceConnectionOf(host));

/** Saved room spots (Board's `room_pins`) by workspace card key. */
export type RoomPins = Readonly<Record<string, { x: number; y: number }>>;

/** The saved spots by Town room key; the same spots keep the same map. */
export function townRoomSpots(
  projection: HerdrOfficeProjection,
  pins: RoomPins,
  last: TownRoomSpots = NO_ROOM_SPOTS,
): TownRoomSpots {
  if (!Object.keys(pins).length) return NO_ROOM_SPOTS;
  const next = new Map<string, { x: number; y: number }>();
  for (const room of projection.rooms) {
    const spot = pins[townRoomColorKey(room)];
    if (spot) next.set(room.key, { x: spot.x, y: spot.y });
  }
  if (!next.size) return NO_ROOM_SPOTS;
  return next.size === last.size &&
    [...next].every(
      ([key, spot]) =>
        last.get(key)?.x === spot.x && last.get(key)?.y === spot.y,
    )
    ? last
    : next;
}

/** The chosen colours of the projection's rooms and buildings. */
export function townPlaceColors(
  projection: HerdrOfficeProjection,
  colors: TerminalColors,
): TownPlaceColors {
  const rooms = new Map<string, TerminalColor>();
  for (const room of projection.rooms) {
    const color = placeColor(colors, townRoomColorKey(room));
    if (color) rooms.set(room.key, color);
  }
  const hosts = new Map<string, TerminalColor>();
  // Every building, even one with no rooms shown, has its host's colour.
  for (const host of projection.hosts) {
    const color = placeColor(colors, townHostColorKey(host));
    if (color) hosts.set(host.key, color);
  }
  return rooms.size || hosts.size ? { rooms, hosts } : NO_PLACE_COLORS;
}

/** The same colours keep the same object, so nothing is repainted. */
export function keepPlaceColors(
  last: TownPlaceColors,
  next: TownPlaceColors,
): TownPlaceColors {
  const same = (
    a: ReadonlyMap<string, string>,
    b: ReadonlyMap<string, string>,
  ) =>
    a.size === b.size && [...a].every(([key, color]) => b.get(key) === color);
  return same(last.rooms, next.rooms) && same(last.hosts, next.hosts)
    ? last
    : next;
}

export type TownRoomCounts = {
  desks: number;
  agents: number;
  working: number;
  blocked: number;
  done: number;
  idle: number;
  unknown: number;
  /** Stopped on a usage limit (townOutOfFuel.ts), counted apart from idle. */
  outOfFuel: number;
};

export type TownAgentStatus = OfficeAgent["semanticStatus"];

/** Each connection's workspace IDs, which qualify a colliding tab key. */
function workspaceIdsOf(projection: HerdrOfficeProjection) {
  const ids = new Map<string, Set<string>>();
  for (const room of projection.rooms) {
    const { connectionId, nativeId } = room.workspaceRef;
    if (!ids.has(connectionId)) ids.set(connectionId, new Set());
    ids.get(connectionId)!.add(nativeId);
  }
  return ids;
}

const deskTarget = (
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
function placeWorkspaceIdsOf(projection: HerdrOfficeProjection) {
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
 * places its room by, so a takeover of its endpoint (townBuildings.ts) keeps
 * the pin. Presentation and World's own pin order only: actions read the
 * desk's `tabRef`.
 */
function deskPinKey(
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

/**
 * Each desk's terminal colour. Kept apart from the model's layout input, so a
 * colour change repaints tables without placing the town again.
 */
export function townDeskColors(
  projection: HerdrOfficeProjection,
  colors: TerminalColors,
): ReadonlyMap<string, TerminalColor> {
  const ids = workspaceIdsOf(projection);
  const deskColors = new Map<string, TerminalColor>();
  for (const room of projection.rooms)
    for (const desk of room.desks)
      deskColors.set(
        desk.key,
        terminalColor(colors, deskTarget(room, desk, ids)),
      );
  return deskColors;
}

/**
 * Each pinned desk, by desk key. Like colours, kept apart from the model's
 * layout input; layoutTown takes the keys.
 */
export function townDeskPins(
  projection: HerdrOfficeProjection,
  pins: DeskPins,
): ReadonlyMap<string, TownDeskPin> {
  const deskPins = new Map<string, TownDeskPin>();
  if (!Object.keys(pins).length) return deskPins;
  const ids = placeWorkspaceIdsOf(projection);
  for (const room of projection.rooms)
    for (const desk of room.desks) {
      const key = deskPinKey(room, desk, ids);
      const pin = pins[key];
      if (pin) deskPins.set(desk.key, { key, rank: pin.rank ?? null });
    }
  return deskPins;
}

export function townModelFromProjection(
  projection: HerdrOfficeProjection,
  colors: TerminalColors = {},
  pins: DeskPins = {},
): TownModel {
  const hosts = new Map(projection.hosts.map((host) => [host.key, host]));
  const rooms = new Map<string, OfficeRoom>();
  const desks = new Map<string, OfficeDesk>();
  const devices = new Map<string, OfficePaneDevice>();
  const agentSeats = new Map<string, TownSeatRef>();
  for (const room of projection.rooms) {
    rooms.set(room.key, room);
    for (const desk of room.desks) {
      desks.set(desk.key, desk);
      desk.paneDevices.forEach((device, seat) => {
        devices.set(device.key, device);
        if (device.agentKey && !agentSeats.has(device.agentKey))
          agentSeats.set(device.agentKey, { deskKey: desk.key, seat });
      });
    }
  }
  // One pass over the complete roster, keeping only agents of presented rooms.
  const agents = new Map<string, OfficeAgent>();
  const roomCounts = new Map<string, TownRoomCounts>();
  for (const room of projection.rooms)
    roomCounts.set(room.key, {
      desks: room.observedDeskCount,
      agents: 0,
      working: 0,
      blocked: 0,
      done: 0,
      idle: 0,
      unknown: 0,
      outOfFuel: 0,
    });
  const admit = (agent: OfficeAgent) => {
    const counts = roomCounts.get(agent.roomKey);
    if (!counts || agents.has(agent.key)) return;
    const shown = agent.stale
      ? { ...agent, semanticStatus: "unknown" as const }
      : agent;
    agents.set(agent.key, shown);
    counts.agents += 1;
    if (shown.usageStop) counts.outOfFuel += 1;
    else counts[shown.semanticStatus] += 1;
  };
  for (const entry of projection.roster) admit(entry.agent);
  for (const room of projection.rooms)
    for (const agent of room.roomAgents) admit(agent);
  for (const reception of projection.receptions)
    for (const agent of reception.waitingAgents) admit(agent);
  for (const agent of projection.barAgents) admit(agent);
  return {
    projection,
    input: {
      // A machine's later runtimes have no building of their own: their
      // rooms stand in its first runtime's (townBuildings.ts).
      hosts: projection.hosts
        .filter((host) => !host.buildingKey)
        .map(({ key, displayOrder }) => ({ key, displayOrder })),
      rooms: projection.rooms.map((room) => ({
        deskFold: room.deskFold,
        key: room.key,
        hostKey: townBuildingOf(room),
        order: room.buildingOrder ?? room.order,
        deskKeys: room.desks.map((desk) => desk.key),
        deskSeats: room.desks.map((desk) =>
          Math.max(1, Math.min(4, desk.paneDevices.length)),
        ),
      })),
    },
    hosts,
    rooms,
    desks,
    devices,
    agents,
    agentSeats,
    roomCounts,
    deskColors: townDeskColors(projection, colors),
    placeColors: townPlaceColors(projection, colors),
    deskPins: townDeskPins(projection, pins),
  };
}

/** Counts for one room, as shown on its status card. */
export function townRoomCounts(
  model: TownModel,
  room: OfficeRoom,
): TownRoomCounts {
  return (
    model.roomCounts.get(room.key) ?? {
      desks: room.observedDeskCount,
      agents: 0,
      working: 0,
      blocked: 0,
      done: 0,
      idle: 0,
      unknown: 0,
      outOfFuel: 0,
    }
  );
}

/**
 * Agents that need the user, in World's reception order
 * (town/townWaiting.ts): blocked oldest first, then asking, then done.
 */
export function townAttention(
  model: TownModel,
  asking: ReadonlySet<string> = new Set(),
): OfficeAgent[] {
  const order = (agent: OfficeAgent) =>
    agent.receptionOrder ?? Number.MAX_SAFE_INTEGER;
  const agents = asking.size
    ? [
        ...new Map([
          ...model.agents,
          ...(model.projection?.roster ?? [])
            .filter((entry) => asking.has(entry.agent.key))
            .map((entry) => [entry.agent.key, entry.agent] as const),
        ]).values(),
      ]
    : [...model.agents.values()];
  return [
    ...agents
      .filter((agent) => agent.semanticStatus === "blocked")
      .sort((a, b) => order(a) - order(b) || a.key.localeCompare(b.key)),
    ...agents.filter(
      (agent) => agent.semanticStatus !== "blocked" && asking.has(agent.key),
    ),
    ...agents
      .filter(
        (agent) => agent.semanticStatus === "done" && !asking.has(agent.key),
      )
      .sort((a, b) => order(a) - order(b) || a.key.localeCompare(b.key)),
  ];
}
