## 1. Shared resolver

- [x] 1.1 `resolveSourceFileLink`, `sourceFileBases` and `sourceFileCandidates`: recorded folder, its repository root, starting folder; first existing file; bounded batches (`web/src/sourceFileLinks.ts`, `web/src/sourceFileLinks.test.ts`).
- [x] 1.2 Chat, History and the Inspector conversation open the first existing candidate, or say **File not found** with the places looked; a failed existence check opens the recorded folder's file as before (`web/src/components/InspectorSourceFiles.tsx`, `web/src/sourceFileNavigation.test.ts`).
- [x] 1.3 Terminal link detection resolves relative paths through the same bases, workspace root last (`web/src/terminalFileLinks.ts`, `web/src/terminalFileLinks.test.ts`).
