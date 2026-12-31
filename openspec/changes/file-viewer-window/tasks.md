## 1. Browser

- [x] 1.1 File viewer state: tabs per room, bounded and remembered in browser storage (`web/src/world/fileViewer/fileViewerState.test.ts`).
- [x] 1.2 Reads by absolute path on the room's connection without the worktree binding; refresh, deleted and stale notices (`web/src/world/fileViewer/fileViewerRead.test.ts`).
- [x] 1.3 The viewer opens beside the agent window (`web/src/world/windows/windowManager.test.ts`); on a phone it is a screen with Back (`WorldPanel`).
- [x] 1.4 Chat, terminal, Changes, document and Files tree opens go to the viewer; Chat stays shown (`server/src/herdr-core/source-links.quick.browser.test.ts`, `server/src/herdr-core/source-links-host.quick.browser.test.ts`).
- [x] 1.5 Storage catalog lists `fileViewer.v1` and its in-page store.
