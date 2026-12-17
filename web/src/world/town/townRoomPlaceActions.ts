/**
 * Town's room moves within a building: where its rooms stand (World keeps
 * the spots), Herdr's workspace order to match, and the toasts for rooms that
 * stayed and for a tidy. Only Town lays rooms out; desk and agent moves are
 * every spatial view's (spatial/move/townMoveActions.tsx).
 */

import { DEVTOOLS, type ViewTrace } from "../devtools/flag";
import type { OfficeRoom } from "../herdrOfficeProjection";
import type { WorldObject } from "../worldObject";
import {
  requestBuildingRoomOrder,
  type TownMoveResult,
} from "../spatial/move/townMoves";
import type { TownToast } from "../spatial/move/TownToasts";
import { townRoomMoveReason } from "./townRoomMovability";
import { roomSpotsByRuntime, saveRoomSpots } from "./townRoomPins";
import type { TownRoomPlacement } from "./townRoomPlace";

/** Town's room move actions (TownRoomActions). */
export function townRoomPlaceActions({
  world,
  movingKey,
  setMovingKey,
  roomForKey,
  toast,
  trace,
}: {
  world: WorldObject;
  /** The desk, agent or room being moved; further moves wait for it. */
  movingKey: string | null;
  setMovingKey(key: string | null): void;
  roomForKey(roomKey: string | null): OfficeRoom | null;
  toast: TownToast;
  trace: ViewTrace;
}) {
  const moveReason = (roomKey: string) =>
    townRoomMoveReason(world, roomForKey(roomKey));
  const canMoveRoom = (roomKey: string) => moveReason(roomKey) === null;
  /**
   * Save where a building's rooms stand (World keeps the spots, so a reload
   * and every device show them), then put Herdr's workspace order in their
   * reading order, so Spaces matches.
   */
  const runRoomPlace = async (
    roomKey: string,
    placement: TownRoomPlacement,
    what?: string,
  ): Promise<TownMoveResult> => {
    const room = roomForKey(roomKey);
    if (!room || movingKey) return "returned";
    const label = what ?? room.displayLabel;
    const rooms = placement.order.map(roomForKey);
    if (rooms.some((other) => !other)) {
      toast("error", `${label} not moved: the building changed.`);
      return "returned";
    }
    // The first room can be fixed, or a core app space. Check every changed
    // spot instead; collision placement must never displace a fixed room.
    const refused = [...placement.spots].find(([key, spot]) => {
      const before = placement.before.get(key);
      return (
        (!before || before.x !== spot.x || before.y !== spot.y) &&
        !canMoveRoom(key)
      );
    });
    if (refused) {
      const key = refused[0];
      toast(
        "error",
        `${label} not moved: ${roomForKey(key)!.displayLabel}: ${moveReason(key)}.`,
      );
      return "returned";
    }
    // A building per host can hold several runtimes' rooms: each runtime
    // keeps its own spots and workspace order.
    const spots = roomSpotsByRuntime(
      [...placement.spots].map(([key, spot]) => [roomForKey(key)!, spot]),
    );
    setMovingKey(room.key);
    try {
      const conflict = await saveRoomSpots(spots);
      if (conflict) {
        toast("error", `${label} not moved: ${conflict}`);
        return "returned";
      }
      // herdr-core keeps no workspace order: its rooms keep their spots.
      const outcome = await requestBuildingRoomOrder(
        rooms as OfficeRoom[],
        (each) =>
          canMoveRoom(each.key) &&
          world.hosts.find(
            (host) => host.connectionId === each.workspaceRef.connectionId,
          )?.connection.runtime !== "herdr-core",
      ).catch((cause: unknown) => ({
        status: "refused" as const,
        reason: "failed",
        message: String(cause),
      }));
      if (DEVTOOLS) trace.record("move", { label, status: outcome.status });
      if (outcome.status !== "moved")
        toast(
          "error",
          `${label} moved, but Spaces may show the old order: ${outcome.message}`,
        );
      return "moved";
    } catch (cause) {
      toast("error", `${label} may not have moved: ${String(cause)}`);
      return "uncertain";
    } finally {
      setMovingKey(null);
    }
  };
  return {
    onPlaceRooms: runRoomPlace,
    canMoveRoom,
    onRoomsStayed: (keys: readonly string[]) => {
      toast(
        "ok",
        `Stayed in place: ${keys
          .map(
            (key) =>
              `“${roomForKey(key)?.displayLabel ?? "Room"}” (${moveReason(key) ?? "the room cannot move now"})`,
          )
          .join("; ")}.`,
      );
    },
    onRoomsTidied: (
      hostLabel: string,
      undo: (() => Promise<TownMoveResult>) | null,
    ) => {
      if (!undo) toast("ok", `${hostLabel}'s rooms are already tidy`);
      else
        toast("ok", `Tidied ${hostLabel}'s rooms`, {
          label: "Undo",
          run: () =>
            void undo().then((result) => {
              if (result === "moved") toast("ok", "Restored");
            }),
        });
    },
  };
}
