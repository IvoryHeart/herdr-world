import { InspectorPaneMap } from "../components/InspectorPaneMap";
import type { Pane, Tab, Workspace } from "../types";
import type { WorldInspectorConversation } from "./worldTerminalPresentation";

/** Both runtime projections publish their tab membership through World. */
export function InspectorPaneSelector({
  conversation,
  tabs,
  panes,
  workspace,
  onSelect,
}: {
  conversation: WorldInspectorConversation;
  tabs: readonly Tab[];
  panes: readonly Pane[];
  workspace?: Workspace;
  onSelect?: (paneId: string) => void;
}) {
  if (!conversation.tabId || !onSelect) return null;
  return (
    <InspectorPaneMap
      connectionId={conversation.connectionId}
      workspaceId={conversation.workspaceId}
      tabId={conversation.tabId}
      tabLabel={tabs.find((tab) => tab.tab_id === conversation.tabId)?.label}
      tabPanes={panes.filter(
        (pane) =>
          pane.workspace_id === conversation.workspaceId &&
          pane.tab_id === conversation.tabId,
      )}
      workspace={workspace}
      selectedPaneId={conversation.paneId}
      onSelect={onSelect}
    />
  );
}
