import { InspectorPaneMap } from "../components/InspectorPaneMap";
import type { Pane, Tab } from "../types";
import { publishedTabName } from "./publishedRows";
import type { WorldInspectorConversation } from "./worldTerminalPresentation";

/** Both runtime projections publish their tab membership through World. */
export function InspectorPaneSelector({
  conversation,
  tabs,
  panes,
  onSelect,
}: {
  conversation: WorldInspectorConversation;
  tabs: readonly Tab[];
  panes: readonly Pane[];
  onSelect?: (paneId: string) => void;
}) {
  if (!conversation.tabId || !onSelect) return null;
  return (
    <InspectorPaneMap
      connectionId={conversation.connectionId}
      workspaceId={conversation.workspaceId}
      tabId={conversation.tabId}
      // World's published name; none shows no prefix.
      tabLabel={publishedTabName(tabs, conversation.tabId)}
      tabPanes={panes.filter(
        (pane) =>
          pane.workspace_id === conversation.workspaceId &&
          pane.tab_id === conversation.tabId,
      )}
      selectedPaneId={conversation.paneId}
      onSelect={onSelect}
    />
  );
}
