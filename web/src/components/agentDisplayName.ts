import type { Pane } from "../types";
import { useWorldPublishedHost, worldPaneName } from "../world/runtimeHooks";
import {
  publishedPaneStatus,
  publishedRoomName,
  type PublishedHost,
} from "../world/publishedRows";
import type { WorkspaceInspectorContext } from "../workspaceResource";

/**
 * A pane's Inspector context, from what World publishes on its host: `name`
 * is the pane's one name (useWorldPanes), the room is the room's published
 * name and the status World's, `unknown` on a stale host as Town shows it.
 * Until World has named the agent, it is "Agent".
 */
export function inspectorAgentContext(
  pane: Pane | undefined,
  host: PublishedHost | undefined,
  name: string | undefined,
): WorkspaceInspectorContext | null {
  if (!pane?.agent) return null;
  const status = publishedPaneStatus(host, pane);
  return {
    kind: "agent",
    label: name ?? "Agent",
    stateLabel: pane.state_labels?.[status]?.trim() || status,
    locationLabel: publishedRoomName(host, pane.workspace_id) ?? "Workspace",
    agent: pane.agent,
    // Spaces shows the same state badge as World: World's statuses are the tones.
    statusTone: status,
    ...(pane.task_summary?.trim()
      ? { taskSummary: pane.task_summary.trim() }
      : {}),
  };
}

/** A Spaces pane's Inspector context, named by World for its connection. */
export function usePaneAgentContext(
  pane: Pane | undefined,
  connection: { connectionId: string | null | undefined },
): WorkspaceInspectorContext | null {
  const host = useWorldPublishedHost(connection.connectionId);
  const name = pane ? worldPaneName(host?.snapshot?.panes, pane) : undefined;
  return inspectorAgentContext(pane, host, name);
}
