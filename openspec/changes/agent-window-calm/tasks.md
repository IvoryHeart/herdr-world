## 1. Opening an agent's window

- [x] 1.1 The loading frame shows the agent's identity and, opening on Chat, Chat's placeholders (`web/src/components/InspectorLoadingShell.tsx`).
- [x] 1.2 Until the first read answers (at most 3 s), a window opening on Chat shows Chat's placeholders, not Terminal; a read that cannot open Chat shows Terminal with one plain status line and no buttons (`web/src/world/useChatOpening.ts`, `web/src/world/SharedViewCreation.browser.tsx`).
- [x] 1.3 Chat's loading state is placeholders where messages appear; no text over content (`web/src/components/chat/ChatLoading.tsx`).

## 2. Chat

- [x] 2.1 Made items leave the message list; the Made line and Library keep them, and a native send keeps its Share to Chat card (`web/src/components/chat/ChatMade.tsx`).
- [x] 2.2 Toolbar: state word and task, Timeline, and ⋯ with Session, Open transcript, Export raw session and Refresh (`web/src/components/ChatSessionTools.tsx`, `web/src/world/testing/inspectorChatAcceptance.tsx`).
- [x] 2.3 Failed reads offer Try again beside their words (`web/src/components/AgentChat.browser.tsx`).

## 3. Errors

- [x] 3.1 Failed uploads group by plain reason, wrap and keep Retry/Remove in view at phone width; the composer does not repeat a shown reason (`web/src/components/attachmentFailures.test.ts`, `web/src/components/TerminalComposer.uploads.test.ts`, `web/src/components/AgentChat.browser.tsx`).
- [x] 3.2 Toast details read plainly with codes and host behind Details (`web/src/plainErrors.test.ts`, `web/src/components/NoticePlainDetail.test.tsx`, `web/src/store.test.ts`).
