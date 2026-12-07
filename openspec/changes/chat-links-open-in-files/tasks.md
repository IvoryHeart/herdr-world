## 1. Browser

- [x] 1.1 Chat links open in Files with Files selected; failures show their reason in Files, never beside Chat (`web/src/sourceFileNavigation.test.ts`).
- [x] 1.2 An agent with no worktree reads links on the host's Files rules on its own connection, without a binding.
- [x] 1.3 Chat keeps its scroll place behind another view (`web/src/components/AgentHistoryChat.tsx`).
- [x] 1.4 Videos stream inline; unplayable and unpreviewable files explain and offer Download.
- [x] 1.5 Browser acceptance at 1280px and 390px in Town's agent window (`server/src/herdr-core/source-links-host.quick.browser.test.ts`); the worktree case still passes (`server/src/herdr-core/source-links.quick.browser.test.ts`).
