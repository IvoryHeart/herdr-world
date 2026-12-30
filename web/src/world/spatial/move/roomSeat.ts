/**
 * Where an agent dropped on a room sits, for every view that carries agents
 * (Town and the World view). An agent alone at its desk brings the desk: it
 * becomes a new desk of that room, and nothing is split. One that shares its
 * desk leaves it for a free desk of the room, one no agent sits at. When
 * neither is possible, the reason is said before the drop. Pure: the moves
 * are World's own (townMoves.ts).
 */

import type {
  OfficeAgent,
  OfficeDesk,
  OfficeRoom,
} from "../../herdrOfficeProjection";
import type { TownCarryCommand, TownDropModel } from "./townDropRules";
import {
  canMoveDeskToRoom,
  handoffWait,
  needsAgentHandoff,
} from "./townMoveEligibility";

export type RoomSeat =
  | {
      command: Extract<TownCarryCommand, { kind: "agent" | "desk" }>;
      /** It would resume, or start again, on the room's other runtime. */
      handoff: boolean;
    }
  | { reason: string };

/** The other agents drawn at `desk`; null when some of its panes are not drawn. */
function deskMates(desk: OfficeDesk, leaving: ReadonlySet<string>) {
  if (desk.omittedPaneCount > 0) return null;
  return desk.paneDevices.flatMap(({ agentKey }) =>
    agentKey && !leaving.has(agentKey) ? [agentKey] : [],
  );
}

/** The room's first desk no agent sits at, on the agent's own runtime. */
function freeDesk(
  agent: OfficeAgent,
  room: OfficeRoom,
  model: Pick<TownDropModel, "desks">,
  taken: ReadonlySet<string>,
) {
  for (const { key } of room.desks) {
    const desk = model.desks.get(key);
    if (
      desk &&
      !desk.stale &&
      !taken.has(key) &&
      desk.hostKey === agent.hostKey &&
      desk.paneDevices.length > 0 &&
      deskMates(desk, new Set())?.length === 0
    )
      return desk;
  }
  return null;
}

/**
 * How `agentKey` would be seated in `roomKey`, or why it can't be. `leaving`
 * holds the agents moving with it (a group's), which don't keep its desk
 * back, and `taken` the free desks the group already gave out.
 */
export function roomSeat(
  agentKey: string,
  roomKey: string,
  model: Pick<TownDropModel, "rooms" | "desks" | "agents" | "agentSeats">,
  leaving: ReadonlySet<string> = new Set([agentKey]),
  taken: ReadonlySet<string> = new Set(),
): RoomSeat {
  const agent = model.agents.get(agentKey);
  const room = model.rooms.get(roomKey);
  const seat = model.agentSeats.get(agentKey);
  const desk = seat && model.desks.get(seat.deskKey);
  if (!agent || !desk) return { reason: "it has no desk to move from" };
  if (!room) return { reason: "that room is gone" };
  if (agent.roomKey === room.key)
    return { reason: `already in ${room.displayLabel}` };
  if (agent.stale || desk.stale) return { reason: "its machine is offline" };
  const mates = deskMates(desk, leaving);
  const handoff = needsAgentHandoff(desk, room);
  if (mates?.length === 0) {
    const wait = handoff && handoffWait(desk, model.agents);
    if (wait) return { reason: wait };
    if (canMoveDeskToRoom(desk, room))
      return {
        command: {
          kind: "desk",
          deskKey: desk.key,
          roomKey: room.key,
          agentKey,
        },
        handoff,
      };
    return {
      reason: handoff
        ? "only a desk with one terminal moves to another runtime"
        : `${room.displayLabel} can't take it now`,
    };
  }
  if (handoff) return { reason: "it shares its desk, so it stays on its host" };
  if (room.stale) return { reason: `${room.displayLabel} can't take it now` };
  const free = freeDesk(agent, room, model, taken);
  return free
    ? {
        command: { kind: "agent", agentKey, deskKey: free.key },
        handoff: false,
      }
    : {
        reason: `it shares its desk and ${room.displayLabel} has no free one`,
      };
}
