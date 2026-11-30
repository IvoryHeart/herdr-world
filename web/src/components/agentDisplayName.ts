import type { Pane, Workspace } from "../types";
import { useWorldPanes, worldPaneName } from "../world/runtimeHooks";
import type { WorkspaceInspectorContext } from "../workspaceResource";

/**
 * A Spaces pane's Inspector context. `name` is the pane's one name as World
 * publishes it (useWorldPanes); until World has, the agent is "Agent".
 */
export function inspectorAgentContext(
  pane: Pane | undefined,
  workspace: Workspace | undefined,
  name: string | undefined,
): WorkspaceInspectorContext | null {
  if (!pane?.agent) return null;
  const status = pane.agent_status || "unknown";
  return {
    kind: "agent",
    label: name ?? "Agent",
    stateLabel: pane.state_labels?.[status]?.trim() || status,
    locationLabel: workspace?.label || "Workspace",
    agent: pane.agent,
    // Spaces shows the same state badge as World: Herdr's statuses are the tones.
    statusTone: status,
    ...(pane.task_summary?.trim()
      ? { taskSummary: pane.task_summary.trim() }
      : {}),
  };
}

/** A Spaces pane's Inspector context, named by World for its connection. */
export function usePaneAgentContext(
  pane: Pane | undefined,
  workspace: Workspace | undefined,
  connection: { connectionId: string | null | undefined },
): WorkspaceInspectorContext | null {
  const panes = useWorldPanes(connection.connectionId);
  const name = pane ? worldPaneName(panes, pane) : undefined;
  return inspectorAgentContext(pane, workspace, name);
}
