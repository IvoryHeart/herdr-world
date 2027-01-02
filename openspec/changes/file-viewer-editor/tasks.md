## 1. Browser

- [x] 1.1 Drafts, unsaved marks, one tab per absolute path from Files and the Library, unsaved drafts never dropped (12 edits at most), navigator side, project and visibility in the viewer state, page memory only (`web/src/world/fileViewer/fileViewerState.test.ts`).
- [x] 1.2 Navigator: Files | Library switch; Files with the host's rooms and their tree; Library in its colours with a project picker, who reads each file and the rules page (`web/src/world/fileViewer/FileViewerNavigator.tsx`, `FileViewerLibrary.tsx`, `fileViewerLibraryModel.test.ts`).
- [x] 1.3 Lazy CodeMirror 6 editor with VS Code-style keys, keeping the file's line separator; View/Edit switch, Save, Discard, changed-on-disk Reload or Keep mine, read-only reasons (`web/src/world/fileViewer/FileViewerEditor.tsx`, `fileViewerEditorDoc.test.ts`, `FileViewerBody.tsx`, `fileViewerSave.test.ts`).
- [x] 1.5 Agent window Library button opening the project's rules page, and the "Read by" line under a Library file (`web/src/world/fileViewer/AgentLibraryButton.tsx`, `FileViewerLibrary.tsx`).
- [x] 1.4 The viewer window moves by its title bar and resizes, and its place per pane is remembered (`web/src/world/floatingTerminalPreferences.test.ts`).

## 2. Server

- [x] 2.1 `file.write` writes an existing text file through the local, SSH and herdr-core routes, refusing folders, binary and big files and a changed file (`server/src/workspace/file-write.test.ts`).
- [x] 2.2 `file.write` is a closed World action on the room's own connection, denied to agents by default (`server/src/rpc/dispatch.test.ts`).
