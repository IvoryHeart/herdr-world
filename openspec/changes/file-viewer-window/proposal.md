## Why

Opening a file from an agent's Chat, a terminal link, Changes or the Files tree
replaced the agent's Chat or Terminal with Files in the same window (#1988).
Reading a file meant losing the conversation, only one file could be open, and
the file followed the agent's current folder, so a moved worktree could close
or blank it.

## What Changes

- In Town, Board and Desk, a file opened from Files, a Chat or Ranger link, a
  terminal link, Changes or a document link opens in the room's **file
  viewer**: a window beside the agent window on desktop and a screen with Back
  on a phone. Chat and Terminal stay shown.
- In Spaces, a Chat link or a terminal link opens the same viewer, docked
  beside the room's terminal and Inspector on desktop and a screen with Back
  on a phone. The Inspector's own Files (tree, tabs, quick open, Changes and
  links inside a Files preview) keeps its preview there, because it carries
  review annotations and the file's changes, which the viewer does not have
  yet.
- The viewer has its own tabs and remembers the files each room has open in
  this browser (`fileViewer.v1`, listed in the storage catalog); every view of
  the browser shows the same tabs for a room.
- Each open file is held by its absolute path and the room's connection and is
  read without the agent's worktree binding, so a moved working folder never
  closes or blanks it. The host reads an absolute path without the room's
  current folder, so a removed room folder does not make an existing file
  "not found". The shown file is read again every few seconds while the viewer
  is visible; a deleted file says so and keeps the last text, and an offline or
  stale host keeps the last text and says so.
- The viewer uses the same preview as Files. The Files tree stays in the agent
  window and becomes tree-only: clicking a file opens it in the viewer.

## Capabilities

### Modified Capabilities

- `world-surfaces/inspector`: file viewer window; terminal and agent file
  references open in it.
- `world-surfaces/chat`: Chat source links open in the file viewer and Chat
  stays shown. This supersedes the Files wording of the active
  `chat-links-open-in-files` change for Town, Board, Desk and Spaces.

## Impact

- New `web/src/world/fileViewer/` (state, reads, windows, styles).
- `web/src/world/WorldInspectorConversation.tsx`,
  `web/src/components/WorkspaceInspectorHost.tsx`,
  `web/src/components/FileExplorerDialog.tsx`,
  `web/src/components/InspectorSourceFiles.tsx`,
  `web/src/world/useWorldInspectorWindows.ts`,
  `web/src/world/windows/windowManager.ts`, `web/src/world/windows/WorldPanel.tsx`,
  `web/src/world/WorldControlPlane.tsx`; Spaces: `web/src/appShellLayout.tsx`,
  `web/src/appShellChrome.tsx`, `web/src/appPanelActions.ts`.
- Server: `server/src/workspace/files.ts`, `local-files.ts` and
  `host-file-read.ts` read an absolute path without resolving the room's
  current folder; relative paths stay confined to it.
- One browser storage key (`fileViewer.v1`) and its in-page store, catalogued in
  `server/src/storage/catalog.ts`. No new RPC: the viewer uses the existing
  `file.read` on the room's own connection under the host's Files rules.
- In Town, Board and Desk the Files preview leaves the agent window. The
  viewer does not offer review annotations on a file yet; Changes keeps its
  diff annotations.
