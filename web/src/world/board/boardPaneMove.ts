import { bridge } from "../../api";
import {
  requestPlacement,
  type TownMoveOutcome,
} from "../spatial/move/townMoves";
import { placeThroughWorld } from "../worldCommands";
import {
  cardAgentAddress,
  requestAgentHandoff,
  workspaceRoom,
} from "../spatial/move/townRuntimeMove";
import type { BoardPane, BoardTab, BoardWorkspace } from "./boardModel";

export type BoardPaneMoveRequest = {
  pane: BoardPane;
  source: BoardTab;
  target: BoardTab;
  sourceWorkspace: BoardWorkspace;
  targetWorkspace: BoardWorkspace;
};
export type BoardPaneMove = (
  request: BoardPaneMoveRequest,
  allowClose: boolean,
) => Promise<TownMoveOutcome>;

export function boardPaneMoveReason({
  pane,
  source,
  target,
  sourceWorkspace: from,
  targetWorkspace: to,
}: BoardPaneMoveRequest): string | null {
  if (source.key === target.key) return "The pane is already in that tab.";
  // Another runtime: the agent resumes there (world.agent.move).
  if (from.connectionId !== to.connectionId)
    return pane.leaf.stale || source.stale || from.stale || to.stale
      ? "The host is unavailable. Wait for a fresh connection."
      : source.workspaceKey !== from.key || target.workspaceKey !== to.key
        ? "The pane or tab changed. Try again."
        : cardAgentAddress(source, from)
          ? null
          : "Only a card with one terminal moves to another runtime.";
  if (
    !pane.leaf.actionable ||
    pane.leaf.stale ||
    !source.actionable ||
    source.stale ||
    !target.actionable ||
    target.stale ||
    !from.actionable ||
    !to.actionable
  )
    return "The host is unavailable. Wait for a fresh connection.";
  if (
    source.workspaceKey !== from.key ||
    target.workspaceKey !== to.key ||
    !source.panes.some((entry) => entry.key === pane.key)
  )
    return "The pane or tab changed. Try again.";
  if (
    from.connectionId !== to.connectionId ||
    from.generation !== to.generation ||
    pane.leaf.connectionId !== from.connectionId ||
    pane.leaf.generation !== from.generation
  )
    return "Panes move only within one host and its current runtime.";
  return null;
}

/**
 * A move within one runtime goes through World (`placement`, shared with
 * Town): the service reads the full destination layout and Board's strings
 * follow it.
 */
export async function moveBoardPane(
  request: BoardPaneMoveRequest,
  allowClose: boolean,
  place: typeof placeThroughWorld = placeThroughWorld,
  call: typeof bridge.call = bridge.call.bind(bridge),
): Promise<TownMoveOutcome> {
  const reason = boardPaneMoveReason(request);
  if (reason)
    return { status: "refused", reason: "unavailable", message: reason };
  const { pane, target, source, sourceWorkspace: from } = request;
  if (from.connectionId !== request.targetWorkspace.connectionId)
    return requestAgentHandoff(
      cardAgentAddress(source, from),
      workspaceRoom(request.targetWorkspace),
      call,
    );
  return requestPlacement(
    {
      kind: "pane",
      connection_id: pane.leaf.connectionId,
      generation: pane.leaf.generation,
      pane_id: pane.leaf.pane.pane_id,
    },
    target.nativeId,
    { allow_close_room: allowClose },
    source.nativeId,
    place,
  );
}
