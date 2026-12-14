## 1. Service

- [x] 1.1 `share` copies named regular files into the upload store; refuses unverified, remote, folder, symbolic-link, missing and too-large files (`server/src/features/shares/store.test.ts`, `server/src/features/shares/register.test.ts`).
- [x] 1.2 Share records are saved on the seated World agent and published once as `shares` (`server/src/storage/agent-shares.test.ts`, `server/src/world/world-cross-view.test.ts`).
- [x] 1.3 Shared copies are served only by ID on the World origin behind login; expired copies answer 410 (`server/src/features/shares/register.test.ts`).
- [x] 1.4 `share ls` and the human CLI output (`server/src/features/shares/cli.test.ts`).
- [x] 1.5 Native send-file calls become `native_send` artefact evidence (`server/src/agent/artefacts.test.ts`); `world.shares.adopt` copies only a call the Library recorded.

## 2. Browser

- [x] 2.1 Chat shows share cards from the published replica: inline picture, full-size viewer, PDF/HTML viewer, download and expired cards.
- [x] 2.2 Browser acceptance at 1280px and 390px (`web/src/components/chat/ChatShares.quick.browser.test.ts`).
- [x] 2.3 A native send card offers Share to Chat.
