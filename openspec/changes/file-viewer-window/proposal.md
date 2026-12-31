## Why

Opening a file from an agent's Chat, a terminal link, Changes or the Files tree
replaced the agent's Chat or Terminal with Files in the same window (#1988).
Reading a file meant losing the conversation, only one file could be open, and
the file followed the agent's current folder, so a moved worktree could close
or blank it.

## What Changes

- A file opened from Files, a Chat or Ranger link, a terminal link, Changes or a
  document link opens in the room's **file viewer** window, beside the agent
  window on desktop and as a screen with Back on a phone. Chat and Terminal stay
  shown.
- The viewer has its own tabs and remembers the files each room has open in
  this browser (`fileViewer.v1`, listed in the storage catalog).
- Each open file is held by its absolute path and the room's connection and is
  read without the agent's worktree binding, so a moved working folder never
  closes or blanks it. The shown file is read again every few seconds while
  the viewer is visible; a deleted file says so and keeps the last text.
- The viewer uses the same preview as Files. The Files tree stays in the agent
  window and becomes tree-only: clicking a file opens it in the viewer.

## Capabilities

### Modified Capabilities

- `world-surfaces/inspector`: file viewer window; terminal and agent file
  references open in it.
- `world-surfaces/chat`: Chat source links open in the file viewer and Chat
  stays shown. This supersedes the Files wording of the active
  `chat-links-open-in-files` change for Town, Board and Desk.

## Impact

- New `web/src/world/fileViewer/` (state, reads, windows, styles).
- `web/src/world/WorldInspectorConversation.tsx`,
  `web/src/components/WorkspaceInspectorHost.tsx`,
  `web/src/components/FileExplorerDialog.tsx`,
  `web/src/components/InspectorSourceFiles.tsx`,
  `web/src/world/useWorldInspectorWindows.ts`,
  `web/src/world/windows/windowManager.ts`, `web/src/world/windows/WorldPanel.tsx`,
  `web/src/world/WorldControlPlane.tsx`.
- One browser storage key (`fileViewer.v1`) and its in-page store, catalogued in
  `server/src/storage/catalog.ts`. No server changes, no new reads: the viewer
  uses the existing `file.read` on the room's own connection under the host's
  Files rules.
- Spaces keeps its docked Inspector and opens files in Files as before.
