import type { TownLevel } from "./townCamera";
import type { TownHit } from "./townHitTest";
import type { TownModel } from "./townModel";
import { canMoveDeskToRoom, needsAgentHandoff } from "./townMoveEligibility";
import { TOWN_TILE, type TownLayout } from "./townLayout";
import {
  townRoomPlacement,
  townRoomSpotAt,
  type TownRoomPlacement,
} from "./townRoomPlace";
import { townBuildingOf } from "../spatial/hostGroups";

/** A desk, agent or room being dragged, and where it would land. */
export type TownDrag = {
  kind: "desk" | "agent" | "room";
  key: string;
  hostKey: string;
  /**
   * The desk's room, the agent's desk, or the room itself: dropping there
   * does nothing.
   */
  from: string;
  label: string;
  target?: TownDropTarget;
};

/**
 * Where a drag lands. A desk dropped on another room moves there. In its own
 * room it is reordered: onto another desk it takes that desk's slot (`key` is
 * that desk), onto the free spot it goes last (`key` is the room). Rested on
 * any desk it joins that desk's team (moving rooms first when needed), and a
 * grouped desk dropped on its own room's floor leaves its team.
 */
export type TownDropTarget = {
  key: string | null;
  label: string;
  /** bin: over the bin or a bus stop, where a drop puts it in the bin. */
  action?: "move" | "reorder" | "group" | "ungroup" | "bin";
  /** Over a bus stop (its key): put in the bin, it waits there. */
  stop?: string | null;
};

/** A carry over the bin, or over the bus stop `stop` (its key). */
export type TownBinAim = { stop: string | null };

/**
 * A room picked up by its name, its edge or its Move handle: it moves
 * anywhere in its own building. A stale or immovable room, or one alone in
 * its building, stays where it is. Core rooms need no Spaces permission.
 */
export function townRoomDrag(
  roomKey: string,
  model: TownModel,
  canMove: (key: string) => boolean = () => true,
): TownDrag | null {
  const room = model.rooms.get(roomKey);
  if (!room || room.stale || !canMove(roomKey)) return null;
  if (
    ![...model.rooms.values()].some(
      (other) =>
        other.key !== room.key &&
        townBuildingOf(other) === townBuildingOf(room),
    )
  )
    return null;
  // A room moves in its building, which may hold another runtime's rooms
  // (spatial/hostGroups.ts); desks and agents keep to their own runtime's.
  return {
    kind: "room",
    key: room.key,
    hostKey: townBuildingOf(room),
    from: room.key,
    label: `Move ${room.displayLabel}`,
  };
}

/** Another runtime's item in the same building (one per machine). */
function sameBuilding(
  a: { hostKey: string; buildingKey?: string },
  b: { hostKey: string; buildingKey?: string } | undefined,
) {
  return !!b && townBuildingOf(a) === townBuildingOf(b);
}

/**
 * What a held press picks up: a seated agent zoomed in, a desk from the
 * room-card zoom (overview) in, where desks are already finger-sized, or a
 * room by its edge.
 */
export function townDragFor(
  hit: TownHit | null,
  model: TownModel,
  level: TownLevel,
): TownDrag | null {
  if (!hit || level === "town") return null;
  if (hit.kind === "room")
    return hit.edge ? townRoomDrag(hit.key, model) : null;
  const zoomedIn = level === "room" || level === "desk";
  if (hit.kind === "agent") {
    if (!zoomedIn) return null;
    const agent = model.agents.get(hit.key);
    const seat = model.agentSeats.get(hit.key);
    if (
      !agent ||
      !seat ||
      (!agent.canOpenInSpaces && !agent.coreChat) ||
      agent.stale
    )
      return null;
    return {
      kind: "agent",
      key: agent.key,
      hostKey: agent.hostKey,
      from: seat.deskKey,
      label: `Move ${agent.displayLabel}`,
    };
  }
  const deskKey =
    hit.kind === "desk" ? hit.key : hit.kind === "pane" ? hit.deskKey : null;
  const desk = deskKey ? model.desks.get(deskKey) : undefined;
  // A pinned desk moves too, among its room's pinned seats (townDropTarget).
  // Live core desks use the same gestures and their own placement adapter.
  if (!desk || (!desk.canOpenInSpaces && !desk.coreOpen) || desk.stale)
    return null;
  return {
    kind: "desk",
    key: desk.key,
    hostKey: desk.hostKey,
    from: desk.roomKey,
    label: `Move ${desk.displayLabel}`,
  };
}

/**
 * What a carried pinned desk says anywhere but another pinned seat of its
 * room: it goes back to its seat. It is never unpinned by a drag, as its pin
 * is shared with Herdr's apps.
 */
export const TOWN_PINNED_HINT = "Unpin to move it out of the front row";

/** The desk whose slot the pointer marks: a desk, its pane or seated agent. */
function slotDesk(hit: TownHit | null, model: TownModel) {
  const key =
    hit?.kind === "desk"
      ? hit.key
      : hit?.kind === "pane"
        ? hit.deskKey
        : // Only a seated agent marks its desk's slot; one in the lounge,
          // the queue or walking is not where its desk is drawn.
          hit?.kind === "agent" && !hit.standing
          ? model.agentSeats.get(hit.key)?.deskKey
          : undefined;
  return key ? model.desks.get(key) : undefined;
}

/** How long a dragged desk rests on another desk before it snaps to it. */
export const TOWN_MAGNET_MS = 450;

/** The desk under a dragged desk, if it is one it could group with. */
export function townMagnetDesk(
  drag: TownDrag,
  hit: TownHit | null,
  model: TownModel,
): string | null {
  if (drag.kind !== "desk") return null;
  const key =
    hit?.kind === "desk"
      ? hit.key
      : hit?.kind === "pane"
        ? hit.deskKey
        : hit?.kind === "agent"
          ? model.agentSeats.get(hit.key)?.deskKey
          : undefined;
  return key && key !== drag.key && model.desks.has(key) ? key : null;
}

/**
 * Where a drag would land under the pointer, or why it can't. A desk dropped
 * at once on another desk reorders (same room) or moves (another room); held
 * still on it for TOWN_MAGNET_MS (`magnet`), it snaps to that desk and groups
 * with it, so moving, reordering and grouping stay separate gestures. A
 * pinned desk moves as a pinned browser tab does: only onto another pinned
 * seat of its room (or into a team there), or to another room, where it
 * stays pinned; unpinned desks cannot take a pinned seat. A carried room is
 * aimed by townRoomDropTarget.
 */
export function townDropTarget(
  drag: TownDrag,
  hit: TownHit | null,
  model: TownModel,
  /** Each related desk's team (townTeams.ts). */
  deskTeams: ReadonlyMap<string, string> = new Map(),
  /** The desk the dragged desk has rested on long enough to snap to. */
  magnet: string | null = null,
  /** Desks in a manual group: only these can leave one. */
  groupedDesks: ReadonlySet<string> = new Set(),
): TownDropTarget {
  // A carried room is aimed by where it is, not what it is over.
  if (drag.kind === "room") return { key: null, label: drag.label };
  if (drag.kind === "desk") {
    const pinned = model.deskPins.has(drag.key);
    const mate = magnet ? model.desks.get(magnet) : undefined;
    if (mate && magnet === townMagnetDesk(drag, hit, model)) {
      if (pinned && mate.roomKey !== drag.from)
        return { key: null, label: TOWN_PINNED_HINT };
      if (mate.hostKey !== drag.hostKey)
        return { key: null, label: "Desks group only within one host" };
      const team = deskTeams.get(mate.key);
      if (team && team === deskTeams.get(drag.key))
        return { key: null, label: `${drag.label}: already in this team` };
      return {
        key: mate.key,
        label: `Group with ${mate.displayLabel}`,
        action: "group",
      };
    }
    const roomKey =
      hit?.kind === "room"
        ? hit.key
        : hit?.kind === "cell"
          ? hit.roomKey
          : hit?.kind === "desk"
            ? model.desks.get(hit.key)?.roomKey
            : hit?.kind === "pane"
              ? model.desks.get(hit.deskKey)?.roomKey
              : hit?.kind === "agent"
                ? model.agents.get(hit.key)?.roomKey
                : undefined;
    const room = roomKey ? model.rooms.get(roomKey) : undefined;
    const name = model.desks.get(drag.key)?.displayLabel ?? "desk";
    if (pinned) {
      const onto = room?.key === drag.from ? slotDesk(hit, model) : undefined;
      if (onto && onto.key !== drag.key && model.deskPins.has(onto.key))
        return {
          key: onto.key,
          label: `Put ${name} in ${onto.displayLabel}’s place`,
          action: "reorder",
        };
      if (room?.key === drag.from && hit?.kind === "room")
        if (groupedDesks.has(drag.key))
          return { key: room.key, label: "Leave the team", action: "ungroup" };
      // To another room a pinned desk goes, pinned there: the move carries
      // its pin (town-move.ts, agent-move.ts; a core pin is the terminal's).
      const desk = model.desks.get(drag.key);
      if (
        room &&
        desk &&
        room.key !== drag.from &&
        canMoveDeskToRoom(desk, room)
      )
        return {
          key: room.key,
          label: `${drag.label} to ${room.displayLabel}`,
          action: "move",
        };
      return { key: null, label: TOWN_PINNED_HINT };
    }
    if (!room) return { key: null, label: `${drag.label}: drop on a room` };
    // Another runtime's room takes a desk with one terminal (world.agent.move).
    const desk = model.desks.get(drag.key);
    if (!desk || !canMoveDeskToRoom(desk, room))
      return {
        key: null,
        label:
          desk && needsAgentHandoff(desk, room)
            ? "Only a desk with one terminal moves to another runtime"
            : `${drag.label}: ${room.displayLabel} can't take it now`,
      };
    if (room.key === drag.from) {
      const onto = slotDesk(hit, model);
      if (onto && onto.key !== drag.key && model.deskPins.has(onto.key))
        return {
          key: null,
          label: `${onto.displayLabel} is pinned: unpin it to take its place`,
        };
      if (onto && onto.key !== drag.key)
        return {
          key: onto.key,
          label: `Put ${name} in ${onto.displayLabel}’s place`,
          action: "reorder",
        };
      // The free spot is the room's last drawn slot. In a room with more
      // tabs than it draws, that is the last drawn desk's place, so the desk
      // stays in view instead of joining the hidden ones.
      const lastDrawn = room.desks[room.desks.length - 1]?.key;
      if (hit?.kind === "cell" && lastDrawn && lastDrawn !== drag.key)
        return room.omittedDeskCount > 0
          ? {
              key: lastDrawn,
              label: `Put ${name} last of the desks shown in ${room.displayLabel}`,
              action: "reorder",
            }
          : {
              key: room.key,
              label: `Put ${name} last in ${room.displayLabel}`,
              action: "reorder",
            };
      if (hit?.kind === "room" && groupedDesks.has(drag.key))
        return { key: room.key, label: "Leave the team", action: "ungroup" };
      return {
        key: null,
        label: `${drag.label}: drop on a desk to reorder`,
      };
    }
    return {
      key: room.key,
      label: `${drag.label} to ${room.displayLabel}`,
      action: "move",
    };
  }
  const deskKey =
    hit?.kind === "desk"
      ? hit.key
      : hit?.kind === "pane"
        ? hit.deskKey
        : hit?.kind === "agent"
          ? model.agentSeats.get(hit.key)?.deskKey
          : undefined;
  const desk = deskKey ? model.desks.get(deskKey) : undefined;
  if (!desk) return { key: null, label: `${drag.label}: drop on a desk` };
  if (desk.hostKey !== drag.hostKey)
    return {
      key: null,
      label: sameBuilding(desk, model.agents.get(drag.key))
        ? "Agents move only within one runtime"
        : "Agents move only within one host",
    };
  if (desk.key === drag.from)
    return { key: null, label: `${drag.label}: already at this desk` };
  return { key: desk.key, label: `${drag.label} to ${desk.displayLabel}` };
}

/**
 * Where a carried room would land with its top-left at world point (x, y)
 * and the pointer at (px, py): anywhere in its own building, whole tiles,
 * kept inside the walls, with the other rooms moving out of its way
 * (townRoomPlacement). Over another host's building, or back on its own
 * spot, it goes back.
 */
export function townRoomDropTarget(
  drag: TownDrag,
  layout: TownLayout,
  model: TownModel,
  x: number,
  y: number,
  px: number,
  py: number,
  canMove: (key: string) => boolean = (key) => !model.rooms.get(key)?.stale,
): { target: TownDropTarget; placement: TownRoomPlacement | null } {
  const name = model.rooms.get(drag.key)?.displayLabel ?? "room";
  const over = layout.buildings.find(
    (b) =>
      px >= b.x * TOWN_TILE &&
      px < (b.x + b.w) * TOWN_TILE &&
      py >= b.y * TOWN_TILE &&
      py < (b.y + b.h) * TOWN_TILE,
  );
  if (over && over.hostKey !== drag.hostKey)
    return {
      target: { key: null, label: "Rooms stay in their own host’s building" },
      placement: null,
    };
  const spot = townRoomSpotAt(layout, drag.key, x / TOWN_TILE, y / TOWN_TILE);
  const placement = spot
    ? townRoomPlacement(
        layout,
        drag.hostKey,
        new Map([[drag.key, spot]]),
        canMove,
      )
    : null;
  if (!placement?.changed)
    return {
      target: { key: null, label: `Move ${name}: drag it to a new spot` },
      placement: null,
    };
  return {
    target: { key: drag.key, label: `Move ${name} here`, action: "move" },
    placement,
  };
}
