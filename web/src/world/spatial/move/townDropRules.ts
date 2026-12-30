/**
 * Where a carried desk or agent lands, shared by Town (town/townDrag.ts,
 * its pointer and renderer) and the World view (isles/useIslesCarry.ts):
 * the same rules, labels and commands on the same office projection.
 */

import type {
  OfficeAgent,
  OfficeDesk,
  OfficeRoom,
} from "../../herdrOfficeProjection";
import { townBuildingOf } from "../hostGroups";
import type { OfficeSeatRef } from "../officeIndex";
import { TOWN_PINNED_HINT } from "../pinOrder";
import { roomSeat } from "./roomSeat";
import {
  canMoveDeskToRoom,
  handoffWait,
  needsAgentHandoff,
} from "./townMoveEligibility";

/** What a pointer is over, as far as a drop cares (Town's TownHit). */
export type TownDropHit =
  /** `standing` when the agent was hit away from its seat (lounge, queue, walking). */
  | { kind: "agent"; key: string; standing?: true }
  | { kind: "pane"; key: string; deskKey: string }
  | { kind: "desk"; key: string }
  | { kind: "cell"; roomKey: string; cellIndex: number }
  | { kind: "room"; key: string; edge?: true }
  /** Where nothing lands: Town's reception, buildings, center and places. */
  | { kind: "reception" | "building" | "center" | "place" };

/** The office as a drop reads it (Town's model, spatial/officeIndex.ts). */
export type TownDropModel = {
  rooms: ReadonlyMap<string, OfficeRoom>;
  desks: ReadonlyMap<string, OfficeDesk>;
  agents: ReadonlyMap<string, OfficeAgent>;
  agentSeats: ReadonlyMap<string, OfficeSeatRef>;
  deskPins: { has(key: string): boolean };
};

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
 * Where a drag lands. An agent dropped on a room is seated there (`seat`).
 * A desk dropped on another room moves there. In its own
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
  /** An agent over a room: how it is seated there (roomSeat.ts). */
  seat?: TownCarryCommand;
};

/**
 * A carry over the bin, or over the bus stop `stop` (its key); `armed` once
 * it has rested there long enough for a drop to count (binDrop.ts).
 */
export type TownBinAim = { stop: string | null; armed: boolean };

/** Another runtime's item in the same building (one per machine). */
function sameBuilding(
  a: { hostKey: string; buildingKey?: string },
  b: { hostKey: string; buildingKey?: string } | undefined,
) {
  return !!b && townBuildingOf(a) === townBuildingOf(b);
}

/**
 * What a carry picks up from a hit (Town's held press zoomed in, the World
 * view's plate or figure): a seated agent that can open, or a desk that
 * can (a pinned one too, among its room's pinned seats).
 */
export function townCarryFor(
  hit: TownDropHit | null,
  model: TownDropModel,
): TownDrag | null {
  if (!hit) return null;
  if (hit.kind === "agent") {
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

/** The desk whose slot the pointer marks: a desk, its pane or seated agent. */
function slotDesk(hit: TownDropHit | null, model: TownDropModel) {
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
  hit: TownDropHit | null,
  model: TownDropModel,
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
  hit: TownDropHit | null,
  model: TownDropModel,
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
    const carried = model.desks.get(drag.key);
    const wait =
      carried &&
      room &&
      needsAgentHandoff(carried, room) &&
      handoffWait(carried, model.agents);
    if (wait) return { key: null, label: `${drag.label}: ${wait}` };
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
  // On a room's floor or a free spot an agent is seated there (roomSeat.ts).
  const floor =
    hit?.kind === "room"
      ? model.rooms.get(hit.key)
      : hit?.kind === "cell"
        ? model.rooms.get(hit.roomKey)
        : undefined;
  if (floor) {
    const seat = roomSeat(drag.key, floor.key, model);
    return "reason" in seat
      ? { key: null, label: `${drag.label}: ${seat.reason}` }
      : {
          key: floor.key,
          label: `${drag.label} to ${floor.displayLabel}`,
          action: "move",
          seat: seat.command,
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
  if (!desk)
    return { key: null, label: `${drag.label}: drop on a desk or a room` };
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

/** What a carried desk or agent's drop asks for (Town's TownMoveCommand). */
export type TownCarryCommand =
  | { kind: "agent"; agentKey: string; deskKey: string }
  /** `agentKey`: the agent that was carried, which brings its desk along. */
  | { kind: "desk"; deskKey: string; roomKey: string; agentKey?: string }
  | { kind: "group"; deskKey: string; targetDeskKey: string }
  | { kind: "ungroup"; deskKey: string }
  /** Into `ontoDeskKey`'s slot, or last in its room when null. */
  | { kind: "reorder"; deskKey: string; ontoDeskKey: string | null };

/** The command a desk or agent dropped on `targetKey` (its target's key) asks for. */
export function townCarryCommand(
  drag: TownDrag,
  targetKey: string,
): TownCarryCommand {
  const action = drag.target?.action;
  if (drag.target?.seat) return drag.target.seat;
  if (drag.kind === "agent")
    return { kind: "agent", agentKey: drag.key, deskKey: targetKey };
  if (action === "group")
    return { kind: "group", deskKey: drag.key, targetDeskKey: targetKey };
  if (action === "ungroup") return { kind: "ungroup", deskKey: drag.key };
  if (action === "reorder")
    return {
      kind: "reorder",
      deskKey: drag.key,
      ontoDeskKey: targetKey === drag.from ? null : targetKey,
    };
  return { kind: "desk", deskKey: drag.key, roomKey: targetKey };
}
