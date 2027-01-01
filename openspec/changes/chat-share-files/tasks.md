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

## 3. Review fixes

- [x] 3.1 Admit a share for the exact generation and seated agent before opening files; recheck before saving; save only on that agent (`server/src/features/shares/register.test.ts`, `server/src/storage/agent-shares.test.ts`).
- [x] 3.2 Open sources and copies without following a link in any part of the path; serve only the identified copy from its opened descriptor (`server/src/features/shares/store.test.ts`, `server/src/features/shares/register.test.ts`).
- [x] 3.3 Sweep the upload store on World's own schedule and publish expiry as `state` (`server/src/features/shares/register.test.ts`, `web/src/components/chat/ChatShares.quick.browser.test.ts`).
- [x] 3.4 Seal shared pages without outside requests; check the PDF viewer reads the document (`web/src/components/chat/ChatShares.quick.browser.test.ts`).
- [x] 3.5 Publish per agent without a global cap; refuse at 50 live records (`server/src/world/world-cross-view.test.ts`, `server/src/storage/agent-shares.test.ts`).
- [x] 3.6 Share to Chat refuses a send other than the one the card showed (`server/src/features/shares/register.test.ts`).
- [x] 3.7 Share to Chat binds the maker's session and the card's generation; another agent in the pane is refused before and during the copy (`server/src/features/shares/register.test.ts`).
- [x] 3.8 The CLI resolves paths as the system reads them; native sends keep their exact path; copies finish short writes; unknown extensions download; refusals and captions are one line; `share ls` prints its own lines on a terminal (`server/src/features/shares/cli.test.ts`, `server/src/features/shares/store.test.ts`, `server/src/agent/artefacts.test.ts`).
- [x] 3.9 Chat shows shares beside an unreadable conversation, once in it when it loads; the guide covers core terminals (`web/src/components/AgentChat.browser.tsx`, `server/src/cli/integration.test.ts`).
- [x] 3.10 A path ending in `/`, `.` or `..` is refused by the CLI and offers no native send; Share to Chat of one keeps no copy or record (`shared/worldShares.test.ts`, `server/src/features/shares/cli.test.ts`, `server/src/agent/artefacts.test.ts`, `server/src/features/shares/register.test.ts`).

## 4. Previews in place (#1983)

- [x] 4.1 Copies of valid UTF-8 text up to 512 KiB are published as `markdown` or `text`; others keep their kind (`server/src/features/shares/store.test.ts`, `shared/worldShares.test.ts`).
- [x] 4.2 Chat shows Markdown, text and PDF shares in place through Files' viewers, keeps what it showed after expiry, and fits a phone (`web/src/components/chat/ChatShares.quick.browser.test.ts`).
- [x] 4.3 `chatNativeSends` is a World setting changed through `world.command` and shown in Settings → Agents → Files your agents send (`server/src/world/setting-commands.test.ts`, `web/src/components/chat/ChatSendsPage.test.tsx`).
- [x] 4.4 With the setting on, a verified recent send lands once as a share, records its send, and hides its card; any other send waits (`server/src/features/shares/register.test.ts`, `web/src/components/chat/chatSentCards.test.ts`, `server/src/storage/agent-shares.test.ts`).
- [x] 4.5 Every browser and the CLI agree on the setting and the landed share (`server/src/world/world-cross-view.test.ts`).
