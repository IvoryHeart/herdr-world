## 1. Browser

- [x] 1.1 File viewer state per pane: tabs, scroll, tree folders and picked checkout, bounded, in page memory only (nothing stored) and forgotten when the pane closes (`web/src/world/fileViewer/fileViewerState.test.ts`).
- [x] 1.2 Reads by absolute path on the room's connection without the worktree binding; refresh, deleted and stale notices (`web/src/world/fileViewer/fileViewerRead.test.ts`).
- [x] 1.3 The viewer opens beside the agent window (`web/src/world/windows/windowManager.test.ts`); on a phone it is a screen with Back (`WorldPanel`).
- [x] 1.4 Chat, terminal, Changes, document and Files tree opens go to the viewer; Chat stays shown (`server/src/herdr-core/source-links.quick.browser.test.ts`, `server/src/herdr-core/source-links-host.quick.browser.test.ts`).
- [x] 1.5 Storage catalog lists the in-page store; no browser storage key.
- [x] 1.6 Spaces: Files, quick open, Changes, preview, Chat and terminal links open the active pane's viewer (the room's viewer when the Inspector shows another room), docked beside the terminal and Inspector (the open viewer the latest open targeted, whichever room the Inspector shows), a screen with Back on a phone; the Inspector keeps its Files tree (`web/src/world/fileViewer/SpacesFileViewer.tsx`, `web/src/filePreviewNavigation.browser.test.ts`).
- [x] 1.7 An offline or stale host keeps the viewer's last text (`server/src/herdr-core/source-links-host.quick.browser.test.ts`).

## 2. Server

- [x] 2.1 An absolute path is read without the room's current folder; a relative one still needs it (`server/src/workspace/local-files.test.ts`, `server/src/workspace/host-file-read.test.ts`).
