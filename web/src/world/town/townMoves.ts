/**
 * Town desk and agent moves. A Herdr desk or agent moves through World
 * (world-one-object 9.1): a `placement` World command on the exact
 * connection and runtime generation that owns it, which the service runs
 * (server/src/service/world-moves.ts) and every view follows in World's
 * publication. The core compatibility endpoint submits the same placement.
 */

import { bridge } from "../../api";
import {
  placeThroughWorld,
  type PlacedEntity,
  type PlacementOutcome,
} from "../worldCommands";
import {
  requestTabReorder,
  requestWorkspaceOrder,
  type HerdrOrderOutcome,
} from "../herdrOrder";
import type {
  OfficeDesk,
  OfficePaneDevice,
  OfficeRoom,
} from "../herdrOfficeProjection";

export type TownMoveOutcome =
  | {
      status: "moved";
      tab_id: string;
      workspace_id: string;
      /** It moved, but this stayed behind (world.agent.move). */
      message?: string;
    }
  | { status: "refused"; reason: string; message: string }
  | {
      status: "failed";
      message: string;
      /** True only when every pane was confirmed back where it started. */
      rolled_back: boolean;
      /** False when any pane's location could not be found or read. */
      topology_known?: boolean;
      topology?: { terminal_id: string; pane_id: string; tab_id: string }[];
    };

/** How a move ended, for the drag animation and the notice. */
export type TownMoveResult = "moved" | "returned" | "uncertain";

export function townMoveResult(outcome: TownMoveOutcome): TownMoveResult {
  if (outcome.status === "moved") return "moved";
  return outcome.status === "failed" && !outcome.rolled_back
    ? "uncertain"
    : "returned";
}

/**
 * The notice for a move that did not complete. A failed move that could not
 * be confirmed back must not read as "nothing happened": say where the panes
 * are, or that their locations are unknown.
 */
export function townMoveNotice(
  label: string,
  outcome: TownMoveOutcome,
  sourceTab: string,
  /** The room it was moved to, by its name. */
  where?: string,
): string {
  const moved = where ? `${label} moved to ${where}` : `${label} moved`;
  if (outcome.status === "moved")
    return outcome.message ? `${moved}. ${outcome.message}` : moved;
  if (outcome.status === "refused" || outcome.rolled_back)
    return `${label} not moved: ${outcome.message}`;
  if (outcome.topology_known === false || !outcome.topology?.length)
    return `Unknown where ${label} is now: ${outcome.message} Check both rooms.`;
  const away = outcome.topology.filter(
    (pane) => pane.tab_id !== sourceTab,
  ).length;
  return `${label} was only partly moved: ${away} of ${outcome.topology.length} panes are now outside the original desk. ${outcome.message}`;
}

/** Desks and agents move only within one host and its current runtime. */
const sameOwner = (
  a: { connectionId: string; generation: number },
  b: { connectionId: string; generation: number },
) => a.connectionId === b.connectionId && a.generation === b.generation;

const moveTimeoutMs = 90_000;

/** Core derives unpinned app desk order from terminal addresses, not tab.move. */
function coreOrderRefusal(): HerdrOrderOutcome {
  return {
    status: "refused",
    reason: "unsupported",
    message:
      "herdr-core does not expose desk ordering. Pin desks to arrange their seats in Town.",
  };
}

async function requestCoreMove(
  target: { connectionId: string; generation: number },
  params: Record<string, unknown>,
): Promise<TownMoveOutcome> {
  return parseOutcome(
    await bridge.call(
      "world.core.move",
      {
        connection_id: target.connectionId,
        connection_generation: target.generation,
        ...params,
      },
      moveTimeoutMs,
    ),
  );
}

const reported = (result: unknown): TownMoveOutcome | undefined => {
  const value = result as Partial<TownMoveOutcome> & Record<string, unknown>;
  return value?.status === "moved" ||
    value?.status === "refused" ||
    value?.status === "failed"
    ? (value as TownMoveOutcome)
    : undefined;
};

function parseOutcome(result: unknown): TownMoveOutcome {
  return (
    reported(result) ?? {
      status: "failed",
      message: "The host did not report the move's result.",
      rolled_back: false,
    }
  );
}

/**
 * A World move's end as the drag and the notice read it: the runtime's own
 * report when World saw the desk or agent where it went, else why not.
 */
function placementMoveOutcome(outcome: PlacementOutcome): TownMoveOutcome {
  const { command } = outcome;
  if (!command)
    return outcome.replied
      ? {
          status: "failed",
          message: outcome.detail,
          rolled_back: false,
          topology_known: false,
        }
      : { status: "refused", reason: "world", message: outcome.detail };
  const report = reported(command.result);
  const detail = command.detail ?? "World could not tell where it went.";
  switch (command.state) {
    case "observed":
    case "stored":
      if (command.observed === command.value && report?.status === "moved")
        return report;
      return report?.status === "failed"
        ? report
        : {
            status: "failed",
            message: detail,
            rolled_back: false,
            topology_known: false,
          };
    case "refused":
      return report?.status === "refused"
        ? report
        : { status: "refused", reason: "world", message: detail };
    case "failed":
      return report?.status === "failed"
        ? report
        : { status: "failed", message: detail, rolled_back: false };
    default:
      // Uncertain (or, never, still in progress): its panes may be anywhere.
      return {
        status: "failed",
        message: detail,
        rolled_back: false,
        topology_known: false,
      };
  }
}

/** Move a Herdr desk (tab) to a room, or an agent pane to a desk, through World. */
export async function requestPlacement(
  entity: PlacedEntity,
  value: string,
  options: { allow_close_room?: boolean; inherited_color?: boolean },
  /** The room or desk the view shows it in. */
  shown: string | undefined,
  place: typeof placeThroughWorld = placeThroughWorld,
): Promise<TownMoveOutcome> {
  return placementMoveOutcome(await place(entity, value, options, shown));
}

export async function requestDeskMove(
  desk: OfficeDesk,
  room: OfficeRoom,
  allowCloseRoom: boolean,
  /** The desk shows its parent's colour, which follows it on its own. */
  inheritedColor = false,
  /** The room the view shows the desk in. */
  from?: OfficeRoom | null,
): Promise<TownMoveOutcome> {
  if (!sameOwner(desk.tabRef, room.workspaceRef))
    return {
      status: "refused",
      reason: "other_host",
      message: "Desks move only within one host.",
    };
  if (desk.coreOpen)
    return requestCoreMove(desk.tabRef, {
      kind: "desk",
      tab_id: desk.tabRef.nativeId,
      workspace_id: room.workspaceRef.nativeId,
      allow_close_room: allowCloseRoom,
      ...(from
        ? { expected_source_workspace_id: from.workspaceRef.nativeId }
        : {}),
    });
  return requestPlacement(
    {
      kind: "tab",
      connection_id: desk.tabRef.connectionId,
      generation: desk.tabRef.generation,
      tab_id: desk.tabRef.nativeId,
    },
    room.workspaceRef.nativeId,
    {
      allow_close_room: allowCloseRoom,
      ...(inheritedColor ? { inherited_color: true } : {}),
    },
    from?.workspaceRef.nativeId,
  );
}

/**
 * Reorder a desk within its room: it takes `onto`'s slot, as a tab dragged
 * onto another in Spaces, or goes last when `onto` is null, through a
 * World order command (herdrOrder.ts); Town shows no order of its own: desks
 * move when World publishes the new order.
 */
export async function requestDeskReorder(
  desk: OfficeDesk,
  onto: OfficeDesk | null,
): Promise<HerdrOrderOutcome> {
  if (
    onto &&
    (!sameOwner(desk.tabRef, onto.tabRef) || desk.roomKey !== onto.roomKey)
  )
    return {
      status: "refused",
      reason: "other_room",
      message: "Desks reorder only within one room.",
    };
  if (desk.coreOpen) return coreOrderRefusal();
  return requestTabReorder(
    desk.tabRef,
    desk.tabRef.nativeId,
    onto?.tabRef.nativeId ?? null,
  );
}

export type TownRoomMoveOutcome = HerdrOrderOutcome;

/**
 * Put a building's rooms (Herdr workspaces, in reading order) in that order
 * in Herdr through World, so Spaces lists them as Town shows them, on the
 * rooms' exact connection and runtime generation.
 */
export async function requestRoomOrder(
  rooms: readonly OfficeRoom[],
): Promise<TownRoomMoveOutcome> {
  const first = rooms[0];
  if (!first) return { status: "moved" };
  if (rooms.some((room) => !sameOwner(room.workspaceRef, first.workspaceRef)))
    return {
      status: "refused",
      reason: "other_host",
      message: "Rooms stay in their own host's building.",
    };
  return requestWorkspaceOrder(
    first.workspaceRef,
    rooms.map((room) => room.workspaceRef.nativeId),
  );
}

/**
 * A building's rooms split by the runtime that owns them, in reading order.
 * A building per host (#1047) can hold the rooms of every runtime on the
 * machine, but each runtime keeps its own room spots and workspace order.
 */
export function townRoomsByRuntime<
  Room extends Pick<OfficeRoom, "workspaceRef">,
>(rooms: readonly Room[]): Room[][] {
  const groups = new Map<string, Room[]>();
  for (const room of rooms) {
    const id = room.workspaceRef.connectionId;
    const group = groups.get(id);
    if (group) group.push(room);
    else groups.set(id, [room]);
  }
  return [...groups.values()];
}

/**
 * Put a building's rooms in order in each runtime that owns some of them and
 * keeps a workspace order (`ordersRooms`: a Herdr TUI, not herdr-core, whose
 * rooms keep only their spots), each on its own connection and generation.
 * A stale runtime's rooms keep Herdr's order until it is back. Every
 * runtime's ordering finishes before this does; the first refusal is the
 * outcome.
 */
export async function requestBuildingRoomOrder(
  rooms: readonly OfficeRoom[],
  ordersRooms: (room: OfficeRoom) => boolean,
): Promise<TownRoomMoveOutcome> {
  const outcomes = await Promise.all(
    townRoomsByRuntime(
      rooms.filter((room) => !room.stale && ordersRooms(room)),
    ).map((group) =>
      requestRoomOrder(group).catch(
        (cause: unknown): TownRoomMoveOutcome => ({
          status: "refused",
          reason: "failed",
          message: String(cause),
        }),
      ),
    ),
  );
  return (
    outcomes.find((outcome) => outcome.status !== "moved") ?? {
      status: "moved",
    }
  );
}

/**
 * Move one agent pane to another desk. The service reads the destination's
 * full layout and joins the pane next to its last pane, so crowded desks
 * (more panes than Town draws) land correctly.
 */
export async function requestAgentMove(
  device: OfficePaneDevice,
  desk: OfficeDesk,
  allowCloseRoom: boolean,
  /** The desk the view shows the agent at. */
  from?: OfficeDesk | null,
): Promise<TownMoveOutcome> {
  if (!sameOwner(device.paneRef, desk.tabRef))
    return {
      status: "refused",
      reason: "other_host",
      message: "Agents move only within one host.",
    };
  if (device.coreOpen)
    return requestCoreMove(device.paneRef, {
      kind: "pane",
      pane_id: device.paneRef.nativeId,
      tab_id: desk.tabRef.nativeId,
    });
  return requestPlacement(
    {
      kind: "pane",
      connection_id: device.paneRef.connectionId,
      generation: device.paneRef.generation,
      pane_id: device.paneRef.nativeId,
    },
    desk.tabRef.nativeId,
    { allow_close_room: allowCloseRoom },
    from?.tabRef.nativeId,
  );
}
