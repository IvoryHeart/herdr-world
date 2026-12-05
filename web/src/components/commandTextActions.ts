import type { useOperationalStore } from "../store";
import type { Tab, Workspace } from "../types";
import { renameRoom } from "../world/roomRenameClose";
import { renameTabThroughWorld } from "../world/worldCommands";

/** A command-box row that asks for a name before it runs. */
export type TextAction =
  | { type: "rename-workspace"; workspace: Workspace }
  | { type: "rename-tab"; tab: Tab }
  | { type: "create-worktree"; workspace: Workspace };

/** Run a text action with its name: renames go through World. */
export function runTextAction(
  store: ReturnType<typeof useOperationalStore>,
  action: TextAction,
  name: string,
) {
  if (action.type === "rename-workspace")
    void renameRoom(
      store.room(action.workspace.workspace_id),
      action.workspace.name ?? "",
      name,
    );
  else if (action.type === "rename-tab")
    void renameTabThroughWorld(
      store.get().activeConnectionId,
      action.tab.tab_id,
      name,
    );
  else store.createWorktree(action.workspace.workspace_id, name);
}
