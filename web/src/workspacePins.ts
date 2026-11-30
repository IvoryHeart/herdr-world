/**
 * Spaces' room pins: the one pin World publishes for each room (openspec
 * world-one-object 6.2, world/worldPins.ts). The room list, menus and
 * worktree grouping read the pinned room IDs World publishes; a pin
 * changes only through World (`pinThroughWorld`).
 */
import type { Workspace } from "./types";

/**
 * The browser key room pins lived under before World held them; it is
 * uploaded through World once and retired (world/worldPins.ts).
 */
export const WORKSPACE_PINS_STORAGE_KEY = "workspacePins.v1";

/** Whether World shows the room pinned (`pinnedRoomIds`: its room IDs). */
export function isWorkspacePinned(
  pinnedRoomIds: ReadonlySet<string>,
  workspace: Workspace,
): boolean {
  return pinnedRoomIds.has(workspace.workspace_id);
}
