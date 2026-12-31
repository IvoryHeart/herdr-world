import type { TownLevel } from "./townCamera";
import type { TownHit } from "./townHitTest";
import type { TownModel } from "./townModel";
import {
  townCarryFor,
  type TownDrag,
  type TownDropTarget,
} from "../spatial/move/townDropRules";
import { TOWN_TILE, type TownLayout } from "./townLayout";
import {
  townRoomPlacement,
  townRoomSpotAt,
  type TownRoomPlacement,
} from "./townRoomPlace";
import { townBuildingOf } from "../spatial/hostGroups";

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
  if (hit.kind === "agent" && !zoomedIn) return null;
  return townCarryFor(hit, model);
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
