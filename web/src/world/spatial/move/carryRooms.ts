/**
 * Which rooms can take what is carried, and why each other one can't, for
 * every view that carries agents and desks: known when the carry begins, so
 * a room lights up, or says why not, before anything is let go. By the same
 * rules the drop itself uses (townDropRules.ts, groupMove.ts).
 */

import { planGroupMove } from "./groupMove";
import {
  type TownDrag,
  type TownDropHit,
  type TownDropModel,
  type TownDropTarget,
  townDropTarget,
} from "./townDropRules";

/** Where several carried agents would land: always a room, never one desk. */
export function groupDropTarget(
  keys: readonly string[],
  hit: TownDropHit | null,
  model: TownDropModel,
): TownDropTarget {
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
  if (!roomKey)
    return { key: null, label: `${keys.length} agents: drop on a room` };
  const plan = planGroupMove(keys, roomKey, model);
  return "reason" in plan
    ? { key: null, label: plan.reason }
    : { key: roomKey, label: plan.title, action: "move" };
}

/** Each room's key with null when it can take the carry, else why not. */
export function carryRooms(
  drag: TownDrag | null,
  group: readonly string[],
  model: TownDropModel,
): ReadonlyMap<string, string | null> {
  const rooms = new Map<string, string | null>();
  if (!drag && group.length < 2) return rooms;
  for (const key of model.rooms.keys()) {
    const hit: TownDropHit = { kind: "room", key };
    const target =
      group.length > 1
        ? groupDropTarget(group, hit, model)
        : townDropTarget(drag!, hit, model);
    rooms.set(key, target.key === null ? target.label : null);
  }
  return rooms;
}
