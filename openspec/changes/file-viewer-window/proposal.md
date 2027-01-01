## Why

Opening a file from an agent's Chat, a terminal link, Changes or the Files tree
replaced the agent's Chat or Terminal with Files in the same window (#1988).
Reading a file meant losing the conversation, only one file could be open, and
the file followed the agent's current folder, so a moved worktree could close
or blank it.

## What Changes

- In Town, Board and Desk, a file opened from Files, a Chat or Ranger link, a
  terminal link, Changes or a document link opens in the pane's **file
  viewer**: a window beside the agent window on desktop and a screen with Back
  on a phone. Chat and Terminal stay shown.
- In Spaces, every file the Inspector or the room opens (Files tree, quick
  open, Changes, links in a preview, Chat and terminal links) opens in the
  viewer of the room's active pane, docked beside the terminal and Inspector
  on desktop and a screen with Back on a phone. Spaces docks the open viewer the
  latest open targeted, so a file opened from an Inspector showing another
  room appears, and a later terminal or Chat open in the focused room shows
  that room's file. The Inspector keeps its Files
  tree, as in Town, so reading never requires leaving Chat.
- The navigator and viewer belong to the pane. Each pane keeps its own open
  files, shown file, scroll position per file, the Files tree's open folders
  and a checkout picked instead of its own working folder, keyed by connection
  and pane id, never by the agent's current folder. The state stays while the
  pane lives (its agent finishing or waiting in the bin does not clear it) and
  is forgotten when a fully observed host no longer has the pane. Nothing is
  stored for now (#1988): the state lives in page memory only, every view of
  the page shows the same state for a pane, and a reload or another device
  starts fresh, with each pane showing its own working folder.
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
- One in-page store, catalogued in `server/src/storage/catalog.ts`; no browser
  storage key and no World field. No new RPC: the viewer uses the existing
  `file.read` on the room's own connection under the host's Files rules.
- In every view the Files preview leaves the agent window and the Spaces
  Inspector. The viewer does not offer review annotations on a file or the
  file's changes yet; Changes keeps its diff annotations.
- `web/src/useAgentWorktree.ts` takes the checkout picked for the pane on this
  page, which lasts until reload.
