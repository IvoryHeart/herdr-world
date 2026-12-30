/**
 * Desk and agent moves for every spatial view (Town and the World view):
 * dropping or choosing a room or desk, the confirmation before a move closes
 * its room, one move at a time, and the move and group menus
 * (townMoveMenu.ts, townTeamActions.ts). Moving rooms within a building is
 * Town's (town/townRoomPlaceActions.ts), since only Town lays rooms out.
 */

import { ConfirmDialog } from "../../../components/ModalDialogs";
import { inheritedColorKey } from "../../../../../shared/terminalColor";
import type { ViewTrace } from "../../devtools/flag";
import { DEVTOOLS } from "../../devtools/flag";
import type {
  HerdrOfficeProjection,
  OfficeAgent,
  OfficeDesk,
  OfficeRoom,
} from "../../herdrOfficeProjection";
import type { Relation } from "../../../../../shared/relations";
import { terminalColorKey, type TerminalColor } from "../../terminalColor";
import type { WorldObject } from "../../worldObject";
import type { DeskPins } from "../../deskPins";
import { saveDeskPinOrder } from "../../useDeskPins";
import { TownChooser } from "./TownChooser";
import type { TownToast } from "./TownToasts";
import { townDeskColorTarget } from "../placeKeys";
import { townMoveMenu, type TownMoveFlow } from "./townMoveMenu";
import { townPinnedReorder, townRoomPinnedSeats } from "../pinOrder";
import {
  requestAgentMove,
  requestDeskMove,
  requestDeskReorder,
  townMoveNotice,
  townMoveResult,
  type TownMoveOutcome,
  type TownMoveResult,
} from "./townMoves";
import { townTeamActions, type TownJoinRequest } from "./townTeamActions";
import type { TownCarryCommand } from "./townDropRules";
import { needsAgentHandoff } from "./townMoveEligibility";
import { deskAgentAddress, requestAgentHandoff } from "./townRuntimeMove";

/** The confirmation asked before a move closes its room. */
export type TownMoveConfirm = { message: string; run(): void };

/**
 * The move state lives in the view (TownView, IslesLayer) that shows the
 * chooser; these are the actions on it.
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
  trace,
  seatJoin = () => undefined,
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
  trace: ViewTrace;
  /**
   * Seat a desk that joined a team beside its teammate: Town holds the cell
   * (town/townJoinSeats.ts); a view that draws no desks has none to hold.
   */
  seatJoin?(request: TownJoinRequest): void;
}) {
  const deskForKey = (key: string) =>
    office.deskRoster.find(({ desk }) => desk.key === key)?.desk ?? null;
  const reportMove = (
    label: string,
    outcome: TownMoveOutcome,
    sourceTab: string,
  ) => {
    if (DEVTOOLS) trace.record("move", { label, status: outcome.status });
    toast(
      // A move that left something behind reads as a problem to look at.
      outcome.status === "moved" && !outcome.message ? "ok" : "error",
      townMoveNotice(label, outcome, sourceTab),
    );
    return townMoveResult(outcome);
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
    seatJoin,
  });
  /** A desk to a room: its runtime's own move, or a handoff to another's. */
  const deskOutcome = (
    desk: OfficeDesk,
    room: OfficeRoom,
    allowCloseRoom: boolean,
  ): Promise<TownMoveOutcome> => {
    const source = roomForKey(desk.roomKey);
    return needsAgentHandoff(desk, room)
      ? requestAgentHandoff(
          deskAgentAddress(
            desk,
            source?.workspaceRef.nativeId ?? "",
            office.roomRoster
              .filter(
                (r) => r.workspaceRef.connectionId === desk.tabRef.connectionId,
              )
              .map((r) => r.workspaceRef.nativeId),
          ),
          room,
        )
      : requestDeskMove(
          desk,
          room,
          allowCloseRoom,
          inheritsColor(desk),
          source,
        );
  };
  const deviceOf = (agentKey: string) =>
    office.paneRoster.find(({ device }) => device.agentKey === agentKey)
      ?.device;
  const runDeskMove = async (
    deskKey: string,
    roomKey: string,
    allowCloseRoom = false,
    /** After a move: seat the moved tab (its new ID) next to a teammate. */
    then?: (tabId: string) => Promise<void>,
    /** The agent that was carried here, which brings its desk along. */
    agentKey?: string,
  ): Promise<TownMoveResult> => {
    const desk = deskForKey(deskKey);
    const room = roomForKey(roomKey);
    const source = desk ? roomForKey(desk.roomKey) : null;
    if (!desk || !room || movingKey) return "returned";
    const agent = agentKey ? agentByKey.get(agentKey)?.agent : undefined;
    const label = agent?.displayLabel ?? desk.displayLabel;
    // Herdr closes a room when its last desk leaves; ask first.
    if (
      !desk.coreOpen &&
      !allowCloseRoom &&
      (source?.observedDeskCount ?? 2) <= 1
    ) {
      setMoveConfirm({
        message: `“${label}” is ${agent ? "at " : ""}the last desk in “${source?.displayLabel}”. Moving it to “${room.displayLabel}” closes that room.`,
        run: () => void runDeskMove(deskKey, roomKey, true, then, agentKey),
      });
      return "returned";
    }
    setMovingKey(desk.key);
    toast("ok", `Moving ${label} to ${room.displayLabel}…`);
    try {
      const outcome = await deskOutcome(desk, room, allowCloseRoom);
      const result = reportMove(label, outcome, desk.tabRef.nativeId);
      if (outcome.status === "moved" && then) await then(outcome.tab_id);
      return result;
    } catch (cause) {
      toast("error", `${label} may not have moved: ${String(cause)}`);
      return "uncertain";
    } finally {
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
    if (!desk || !room || (ontoKey && !onto) || movingKey) return "returned";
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
        `${desk.displayLabel} may not have moved: ${String(cause)}`,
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
    const device = deviceOf(agentKey);
    const target = deskForKey(deskKey);
    const sourceDesk = device ? deskForKey(device.deskKey) : null;
    const sourceRoom = sourceDesk ? roomForKey(sourceDesk.roomKey) : null;
    if (!agent || !device || !target || movingKey) return "returned";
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
    toast("ok", `Moving ${agent.displayLabel} to ${target.displayLabel}…`);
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
        `${agent.displayLabel} may not have moved: ${String(cause)}`,
      );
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
  /** A carried desk or agent's drop (townDropRules.ts), as Town's drops run. */
  const runCarry = (command: TownCarryCommand): Promise<TownMoveResult> => {
    switch (command.kind) {
      case "agent":
        return runAgentMove(command.agentKey, command.deskKey);
      case "group":
        return teams.runGroupDesk(command.deskKey, command.targetDeskKey);
      case "ungroup":
        return teams.runUngroupDesk(command.deskKey);
      case "reorder":
        return runDeskReorder(command.deskKey, command.ontoDeskKey);
      case "desk":
        return runDeskMove(
          command.deskKey,
          command.roomKey,
          false,
          undefined,
          command.agentKey,
        );
    }
  };
  /**
   * One move of a group's (groupMove.ts), which reports it itself: never one
   * that closes a room, so World refuses it if the room came to that.
   */
  const sendGroupStep = async (
    command: Extract<TownCarryCommand, { kind: "agent" | "desk" }>,
  ): Promise<TownMoveOutcome> => {
    const gone = {
      status: "refused",
      reason: "gone",
      message: "World does not show it now.",
    } as const;
    if (command.kind === "desk") {
      const desk = deskForKey(command.deskKey);
      const room = roomForKey(command.roomKey);
      return desk && room ? deskOutcome(desk, room, false) : gone;
    }
    const device = deviceOf(command.agentKey);
    const desk = deskForKey(command.deskKey);
    return device && desk
      ? requestAgentMove(device, desk, false, deskForKey(device.deskKey))
      : gone;
  };
  return {
    deskForKey,
    runDeskMove,
    runDeskReorder,
    runAgentMove,
    runCarry,
    sendGroupStep,
    teams,
    dialogs,
  };
}
