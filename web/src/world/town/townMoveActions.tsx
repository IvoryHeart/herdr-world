/**
 * Town's desk, agent and room moves: dropping or choosing a room or desk, the
 * confirmation before a move closes its room, one move at a time, and the
 * move and group menus (townMoveMenu.ts, townTeamActions.ts).
 */

import { ConfirmDialog } from "../../components/ModalDialogs";
import { inheritedColorKey } from "../../../../shared/terminalColor";
import type { ViewTrace } from "../devtools/flag";
import { DEVTOOLS } from "../devtools/flag";
import type {
  HerdrOfficeProjection,
  OfficeAgent,
  OfficeDesk,
  OfficeRoom,
} from "../herdrOfficeProjection";
import type { Relation } from "../../../../shared/relations";
import { terminalColorKey, type TerminalColor } from "../terminalColor";
import { townRoomMoveReason } from "./townRoomMovability";
import type { WorldObject } from "../worldObject";
import type { DeskPins } from "../deskPins";
import { saveDeskPinOrder } from "../useDeskPins";
import { TownChooser } from "./TownChooser";
import type { TownProgress, TownToast } from "./TownToasts";
import { townDeskColorTarget } from "./townModel";
import { roomSpotsByRuntime, saveRoomSpots } from "./townRoomPins";
import type { TownRoomPlacement } from "./townRoomPlace";
import { townMoveMenu, type TownMoveFlow } from "./townMoveMenu";
import { townPinnedReorder, townRoomPinnedSeats } from "./townPinOrder";
import {
  requestAgentMove,
  requestDeskMove,
  requestDeskReorder,
  requestBuildingRoomOrder,
  townMoveNotice,
  townMoveResult,
  type TownMoveOutcome,
  type TownMoveResult,
} from "./townMoves";
import { townTeamActions } from "./townTeamActions";
import { needsAgentHandoff } from "./townMoveEligibility";
import { deskAgentAddress, requestAgentHandoff } from "./townRuntimeMove";
import { sharedTownJoinSeats, type TownJoinSeats } from "./townJoinSeats";

/** The confirmation asked before a move closes its room. */
export type TownMoveConfirm = { message: string; run(): void };

/**
 * Town's move state lives in TownView, where its hooks have always been
 * called; these are the actions on it.
 */
export function townMoveActions({
  moveFlow,
  setMoveFlow,
  movingKey,
  setMovingKey,
  moveConfirm,
  setMoveConfirm,
  world,
  office,
  deskPins,
  relations,
  terminalColors,
  agentByKey,
  roomForKey,
  toast,
  progress = (text) => {
    toast("ok", text);
    return () => {};
  },
  showMoved,
  trace,
  joinSeats = sharedTownJoinSeats(),
}: {
  /** A desk or agent move being chosen: what to move, then where. */
  moveFlow: TownMoveFlow | null;
  setMoveFlow(flow: TownMoveFlow | null): void;
  /** The desk or agent being moved; further moves wait for it. */
  movingKey: string | null;
  setMovingKey(key: string | null): void;
  moveConfirm: TownMoveConfirm | null;
  setMoveConfirm(confirm: TownMoveConfirm | null): void;
  world: WorldObject;
  office: HerdrOfficeProjection;
  deskPins: DeskPins;
  relations: readonly Relation[];
  terminalColors: Readonly<Record<string, TerminalColor>>;
  agentByKey: { get(key: string): { agent: OfficeAgent } | undefined };
  roomForKey(roomKey: string | null): OfficeRoom | null;
  toast: TownToast;
  /** The note of a move still going on. */
  progress?: TownProgress;
  /** Show a desk moved to this room: its tab's new ID there. */
  showMoved?(room: OfficeRoom, tabId: string): void;
  trace: ViewTrace;
  /** Where Town seats a desk that joins a team. */
  joinSeats?: TownJoinSeats;
}) {
  const deskForKey = (key: string) =>
    office.deskRoster.find(({ desk }) => desk.key === key)?.desk ?? null;
  const reportMove = (
    label: string,
    outcome: TownMoveOutcome,
    sourceTab: string,
    where?: string,
  ) => {
    if (DEVTOOLS) trace.record("move", { label, status: outcome.status });
    toast(
      // A move that left something behind reads as a problem to look at.
      outcome.status === "moved" && !outcome.message ? "ok" : "error",
      townMoveNotice(label, outcome, sourceTab, where),
    );
    return townMoveResult(outcome);
  };
  /** Why `label` cannot move now, said at once: a drop never just fails. */
  const notNow = (label: string | undefined, seen: boolean) => {
    const moving = movingKey
      ? (deskForKey(movingKey)?.displayLabel ??
        agentByKey.get(movingKey)?.agent.displayLabel ??
        roomForKey(movingKey)?.displayLabel ??
        "the last move")
      : null;
    if (moving === null && seen) return false;
    toast(
      "error",
      moving === null
        ? `${label ?? "It"} not moved: Town changed meanwhile; look again.`
        : moving === label
          ? `${label} is still moving. Wait for it to end.`
          : `${label ?? "It"} not moved: ${moving} is still moving. Try again when it ends.`,
    );
    return true;
  };
  /** The desk shows its parent's colour rather than one of its own. */
  const inheritsColor = (desk: OfficeDesk) => {
    const target = townDeskColorTarget(office, desk);
    if (!target) return false;
    const key = terminalColorKey(target);
    return (
      !terminalColors[key] && Boolean(terminalColors[inheritedColorKey(key)])
    );
  };
  const teams = townTeamActions({
    world,
    office,
    deskPins,
    relations,
    movingKey,
    deskForKey,
    roomForKey,
    toast,
    confirm: (message, run) => setMoveConfirm({ message, run }),
    runDeskMove: (deskKey, roomKey, allowCloseRoom, then) =>
      runDeskMove(deskKey, roomKey, allowCloseRoom, then),
    closeMenu: () => setMoveFlow(null),
    openGroupMenu: (deskKey) => setMoveFlow({ step: "group", deskKey }),
    seatJoin: (request) => joinSeats.request(request),
  });
  const runDeskMove = async (
    deskKey: string,
    roomKey: string,
    allowCloseRoom = false,
    /** After a move: seat the moved tab (its new ID) next to a teammate. */
    then?: (tabId: string) => Promise<void>,
  ): Promise<TownMoveResult> => {
    const desk = deskForKey(deskKey);
    const room = roomForKey(roomKey);
    const source = desk ? roomForKey(desk.roomKey) : null;
    if (notNow(desk?.displayLabel, Boolean(desk && room)) || !desk || !room)
      return "returned";
    // Herdr closes a room when its last desk leaves; ask first.
    if (
      (!desk.coreOpen || !needsAgentHandoff(desk, room)) &&
      !allowCloseRoom &&
      (source?.observedDeskCount ?? 2) <= 1
    ) {
      setMoveConfirm({
        message: `“${desk.displayLabel}” is the last desk in “${source?.displayLabel}”. Moving it to “${room.displayLabel}” closes that room.`,
        run: () => void runDeskMove(deskKey, roomKey, true, then),
      });
      return "returned";
    }
    setMovingKey(desk.key);
    const ended = progress(
      `Moving ${desk.displayLabel} to ${room.displayLabel}…`,
    );
    try {
      const outcome = needsAgentHandoff(desk, room)
        ? await requestAgentHandoff(
            deskAgentAddress(
              desk,
              source?.workspaceRef.nativeId ?? "",
              office.roomRoster
                .filter(
                  (r) =>
                    r.workspaceRef.connectionId === desk.tabRef.connectionId,
                )
                .map((r) => r.workspaceRef.nativeId),
            ),
            room,
          )
        : await requestDeskMove(
            desk,
            room,
            allowCloseRoom,
            inheritsColor(desk),
            source,
          );
      const result = reportMove(
        desk.displayLabel,
        outcome,
        desk.tabRef.nativeId,
        room.displayLabel,
      );
      if (outcome.status === "moved") showMoved?.(room, outcome.tab_id);
      if (outcome.status === "moved" && then) await then(outcome.tab_id);
      return result;
    } catch (cause) {
      toast(
        "error",
        `Unknown whether ${desk.displayLabel} moved to ${room.displayLabel}: ${String(cause)}`,
      );
      return "uncertain";
    } finally {
      ended();
      setMovingKey(null);
    }
  };
  /**
   * A pinned desk takes another pinned desk's place on the rug: World saves
   * the order as its own view layout; Herdr's tab order stays as it is.
   */
  const runPinnedReorder = async (
    deskKey: string,
    label: string,
    seats: ReturnType<typeof townRoomPinnedSeats>,
    ontoKey: string | null,
  ): Promise<TownMoveResult> => {
    const next = ontoKey ? townPinnedReorder(seats, deskKey, ontoKey) : null;
    if (!next) return "returned";
    setMovingKey(deskKey);
    try {
      const conflict = await saveDeskPinOrder(next.map((seat) => seat.pinKey));
      if (DEVTOOLS)
        trace.record("move", { label, status: conflict ? "failed" : "moved" });
      if (!conflict) return "moved";
      toast("error", `${label} was not moved: ${conflict}`);
      return "returned";
    } catch (cause) {
      toast("error", `${label} may not have moved: ${String(cause)}`);
      return "uncertain";
    } finally {
      setMovingKey(null);
    }
  };
  /** Reorder a desk in its room: into `ontoKey`'s slot, or last when null. */
  const runDeskReorder = async (
    deskKey: string,
    ontoKey: string | null,
  ): Promise<TownMoveResult> => {
    const desk = deskForKey(deskKey);
    const room = desk ? roomForKey(desk.roomKey) : null;
    const onto = ontoKey ? deskForKey(ontoKey) : null;
    const seen = Boolean(desk && room && (!ontoKey || onto));
    if (notNow(desk?.displayLabel, seen) || !desk || !room) return "returned";
    const pinned = townRoomPinnedSeats(office, room, deskPins);
    if (pinned.some((seat) => seat.deskKey === desk.key))
      return runPinnedReorder(desk.key, desk.displayLabel, pinned, ontoKey);
    setMovingKey(desk.key);
    try {
      const outcome = await requestDeskReorder(desk, onto);
      if (outcome.status === "moved") {
        if (DEVTOOLS)
          trace.record("move", {
            label: desk.displayLabel,
            status: outcome.status,
          });
        return "moved";
      }
      return reportMove(desk.displayLabel, outcome, desk.tabRef.nativeId);
    } catch (cause) {
      toast(
        "error",
        `Unknown whether ${desk.displayLabel} moved to ${room.displayLabel}: ${String(cause)}`,
      );
      return "uncertain";
    } finally {
      setMovingKey(null);
    }
  };
  const runAgentMove = async (
    agentKey: string,
    deskKey: string,
    allowCloseRoom = false,
  ): Promise<TownMoveResult> => {
    const agent = agentByKey.get(agentKey)?.agent;
    const device = office.paneRoster.find(
      ({ device }) => device.agentKey === agentKey,
    )?.device;
    const target = deskForKey(deskKey);
    const sourceDesk = device ? deskForKey(device.deskKey) : null;
    const sourceRoom = sourceDesk ? roomForKey(sourceDesk.roomKey) : null;
    const seen = Boolean(agent && device && target);
    if (notNow(agent?.displayLabel, seen) || !agent || !device || !target)
      return "returned";
    if (
      !device.coreOpen &&
      !allowCloseRoom &&
      (sourceDesk?.observedPaneCount ?? 2) <= 1 &&
      (sourceRoom?.observedDeskCount ?? 2) <= 1
    ) {
      setMoveConfirm({
        message: `${agent.displayLabel} is alone at the last desk in “${sourceRoom?.displayLabel}”. Moving it closes that room.`,
        run: () => void runAgentMove(agentKey, deskKey, true),
      });
      return "returned";
    }
    setMovingKey(agentKey);
    const ended = progress(
      `Moving ${agent.displayLabel} to ${target.displayLabel}…`,
    );
    try {
      const outcome = await requestAgentMove(
        device,
        target,
        allowCloseRoom,
        sourceDesk,
      );
      return reportMove(
        agent.displayLabel,
        outcome,
        sourceDesk?.tabRef.nativeId ?? "",
      );
    } catch (cause) {
      toast(
        "error",
        `Unknown whether ${agent.displayLabel} moved to ${target.displayLabel}: ${String(cause)}`,
      );
      return "uncertain";
    } finally {
      ended();
      setMovingKey(null);
    }
  };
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
    if (notNow(what ?? room?.displayLabel, Boolean(room)) || !room)
      return "returned";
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
  /** The choices for each step of a move (townMoveMenu.ts). */
  const moveChooser = (flow: NonNullable<typeof moveFlow>) =>
    townMoveMenu(flow, {
      office,
      deskForKey,
      roomForKey,
      agentOf: (key) => agentByKey.get(key)?.agent,
      pinnedSeats: (room) =>
        townRoomPinnedSeats(office, room, deskPins).map((seat) => seat.deskKey),
      close: () => setMoveFlow(null),
      runDeskReorder,
      runDeskMove,
      runAgentMove,
      teams,
    });
  const dialogs = (
    <>
      {moveFlow ? (
        <TownChooser
          {...moveChooser(moveFlow)}
          onClose={() => setMoveFlow(null)}
        />
      ) : null}
      <ConfirmDialog
        open={moveConfirm !== null}
        title="Close the room?"
        message={moveConfirm?.message ?? ""}
        confirmLabel="Move and close room"
        danger
        onClose={() => setMoveConfirm(null)}
        onConfirm={() => {
          const run = moveConfirm?.run;
          setMoveConfirm(null);
          run?.();
        }}
      />
    </>
  );
  return {
    deskForKey,
    runDeskMove,
    runDeskReorder,
    runAgentMove,
    /** Town's room move actions (TownRoomActions). */
    roomMoves: {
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
    },
    teams,
    dialogs,
  };
}
