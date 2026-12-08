/**
 * A room's seat +, the same in every spatial view (world-view design D6):
 * whether a view shows it, whether it can start a seat now and why not, and
 * the room's launcher it opens. Town's + and the World view's read these
 * rules, so they never disagree about a room.
 */

import { useMemo } from "react";
import {
  creationPendingReason,
  type useCreationProgress,
} from "../../creationRequests";
import { connectionSnapshot, endpointCreationReason } from "../../store";
import { requestAgentLaunch } from "../agentProfiles";
import type { AgentStartFrom } from "../agentStarts";
import type {
  HerdrOfficeProjection,
  OfficeRoom,
} from "../herdrOfficeProjection";
import {
  officeCreationActionState,
  officeRoomActionCapabilities,
  type OfficeCreationActionState,
} from "../officeRoomActions";
import type { WorldObject } from "../worldObject";

export type RoomSeats = {
  showCreateSeat(roomKey: string): boolean;
  canCreateSeat(roomKey: string): boolean;
  createSeatReason(roomKey: string): string | null;
};

export function useRoomSeats({
  world,
  office,
  creationSnapshot,
  creationProgress,
}: {
  world: WorldObject;
  office: HerdrOfficeProjection;
  /** The store state creation readiness reads (endpointCreationReason). */
  creationSnapshot: Parameters<typeof connectionSnapshot>[0];
  creationProgress: ReturnType<typeof useCreationProgress>;
}): RoomSeats {
  const states = useMemo(
    () =>
      Object.fromEntries(
        office.rooms.map((room) => {
          const capabilities = officeRoomActionCapabilities(world, room);
          const admitted = capabilities.createSeat;
          return [
            room.key,
            officeCreationActionState(
              admitted,
              // A core room starts a shell through world.create, not a TUI tab.
              admitted && !capabilities.core
                ? (creationPendingReason(
                    {
                      connectionId: room.workspaceRef.connectionId,
                      runtimeGeneration: room.workspaceRef.generation,
                    },
                    "tab",
                    room.workspaceRef.nativeId,
                    creationProgress,
                  ) ??
                    endpointCreationReason(
                      connectionSnapshot(
                        creationSnapshot,
                        room.workspaceRef.connectionId,
                      ),
                      "tab.create",
                      room.workspaceRef.nativeId,
                    ))
                : null,
              capabilities.viewOnly,
            ),
          ];
        }),
      ) as Record<string, OfficeCreationActionState>,
    [creationSnapshot, creationProgress, office.rooms, world],
  );
  const state = (roomKey: string) =>
    states[roomKey] ?? officeCreationActionState(false, null);
  return {
    showCreateSeat: (roomKey) => state(roomKey).visible,
    canCreateSeat: (roomKey) => state(roomKey).enabled,
    createSeatReason: (roomKey) => state(roomKey).reason,
  };
}

/** Opens the room's launcher (Terminal, a profile or an agent kind) there. */
export function launchInRoom(room: OfficeRoom, from?: AgentStartFrom) {
  requestAgentLaunch(
    {
      connectionId: room.workspaceRef.connectionId,
      generation: room.observedGeneration,
      workspaceId: room.workspaceRef.nativeId,
      workspaceLabel: room.displayLabel,
    },
    from,
  );
}
