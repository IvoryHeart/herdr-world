## Why

The file viewer (#1988) reads files beside the agent, but to find another file
the user had to go back to the agent's Files tree, World's Library opened
elsewhere, a small fix meant leaving for the Code view, and the viewer window
could not be moved or resized (#2035).

## What Changes

- The viewer gets a navigator in its side panel: a **Project** picker with the
  pane host's rooms and the Library as top folders, and the same Files tree
  Files uses (Library notes are listed by source). Opening a file there opens
  it in the viewer's tabs; a Library note opens in the same viewer and editor.
  On a narrow window the navigator hides and a button shows it.
- A light editor for text and code: **Edit** turns the shown file into a
  CodeMirror 6 editor (loaded the first time a file is edited) with
  multi-cursor, find and replace, go to line and undo/redo; Markdown keeps its
  rendered view with a View/Edit switch. A tab with unsaved changes shows a dot.
- **Save** (or Ctrl+S) goes through World: a Files file with the closed World
  action `file.write` on the room's own connection and generation (local, SSH
  or herdr-core host), a Library note with the Library's revisioned update.
  The write carries the fingerprint of the text the draft started from; a file
  that changed on disk since is refused and the viewer says so, with Reload or
  Keep mine. A draft with no unsaved changes follows the file on disk.
- Folders, binary files and files over the preview limit stay read-only, as do
  Library entries the Library does not edit.
- On desktop the viewer window moves by its title bar and resizes like other
  windows, and its place and size per pane are remembered like a floating
  terminal's. On a phone it stays a screen with Back.
- Drafts live in the page's viewer state with the open files: closing a tab or
  leaving the page with unsaved changes asks first, and nothing is stored.

## Capabilities

### Modified Capabilities

- `world-surfaces/inspector`: the file viewer's navigator, editor and window
  place.

## Impact

- Browser: `web/src/world/fileViewer/` (`FileViewerBody.tsx`,
  `FileViewerNavigator.tsx`, `FileViewerEditor.tsx`, `fileViewerSave.ts`,
  `fileViewerState.ts`, `FileViewerWindows.tsx`, `fileViewer.css`),
  `web/src/components/FilePreviewTabs.tsx`,
  `web/src/world/windows/WorldPanel.tsx`,
  `web/src/world/useWorldInspectorWindows.ts`,
  `web/src/world/WorldControlPlane.tsx`,
  `web/src/world/floatingTerminalPreferences.ts`.
- Server: new RPC `file.write` (`server/src/workspace/file-write.ts`,
  `server/src/rpc/files.ts`, `server/src/rpc/core-host.ts`,
  `shared/coreHostMethods.ts`), a closed reconcilable World action
  (`server/src/verbs/rpc.ts`, `shared/worldActions.ts`) denied to every agent
  role by default (`server/src/verbs/policy-baseline.json`), and
  `shared/textFingerprint.ts`. It writes only an existing text file within
  the preview limit, keeps its byte-order mark and line endings, under the
  same host file rules as `file.read`.
- Storage: no new key. The window place reuses the catalogued
  `worldFloatingTerminalGeometry:v1` entry, keyed by the pane.
- The editor and navigator are lazy chunks, outside startup.
