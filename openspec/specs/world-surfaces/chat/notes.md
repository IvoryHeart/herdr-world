# Chat notes

[Contract](spec.md). Navigation guidance only; OpenSpec ignores this file.

**Surfaces:**

- Inspector Chat opens from agent activation, Needs you, peek Open chat and resource tabs.
- The composer offers attachments, slash commands, explicit Send and harness menu/key controls.
- Phone Chat uses the same draft and captured prompt flows without a second terminal key bar.
- TUI/core require a readable supported conversation; guessed Codex history is read-only.

Chat keeps the conversation and one composer mounted. **Timeline** and **Session** sit beside **Refresh** on desktop and phone. Timeline expands loaded entries, search/type filters and full tool arguments/output. Session expands the shared statistics (tokens, session file, records); **Open transcript** retains raw/trajectory inspection and **Export raw session** captures the exact session and runtime. Expanded panels scroll above the conversation and keep the message box visible. Close a panel with its button. The separate Details conversation is removed.

The conversation rail uses Ranger's `ConversationMinimap`: a side rail above 600 px of conversation width, a horizontal rail below it on phones. Selecting a mark jumps to that message in the bounded loaded window; older history remains explicitly loaded.

**Code:**

- `web/src/components/TerminalComposer.css` (shared editor styles, including desktop answer recovery)
- `web/src/world/terminalComposerRequest.ts`, `web/src/world/CoreTerminalComposer.tsx`

- `server/src/adapters/agent-input.ts`
- `server/src/adapters/herdr-runtime.ts`
- `server/src/adapters/agent-input.test.ts`
- `server/src/service/rpc-dispatch.ts`
- `server/src/service/terminal-input.test.ts`
- `web/src/terminalComposer.ts`
- `web/src/terminalPaste.ts`

- `web/src/attachmentUploads.ts`
- `web/src/components/AgentChat.tsx`, `web/src/components/AgentChat.css`
- `web/src/components/ChatSessionTools.tsx`
- `web/src/components/ConversationMinimap.tsx`
- `web/src/components/InspectorChat.tsx`
- `web/src/components/TerminalComposer.tsx`
- `server/src/agent/session-projection-cache.ts` (transcript projection cache; an unchanged settled local transcript costs one stat, not a full read, so desk reads never delay Chat: #1603)
- `server/src/agent/conversation.ts`
- `server/src/agent/pending-prompt.ts`
- `server/src/herdr-core/recipient.ts`

**Tests:**

- `web/src/world/InspectorInstantOpen.browser.test.ts` and `web/src/world/testing/inspectorChatAcceptance.tsx` — desktop/phone rail, Refresh-row controls, visible panels/composer, tool hydration, statistics and qualified export.

- `server/src/agent/pending-prompt-captured.test.ts`
- `server/src/herdr-core/delivery.test.ts`
- `web/src/world/WorldInspectorChatWorktree.test.ts`
- `web/src/components/TerminalComposer.uploads.test.ts`

**Pitfalls:**

- A reported session alone does not make startup Chat readable or authorize Send.
- Prompt recognition needs complete native and transcript witnesses, not quoted prose.
- Folder trust uses its pre-session process witness; do not fabricate a session fingerprint.
- Successful input is not a confirmed answer; preserve uncertain receipts.
- CLI ask answers use the durable ask ledger, not Chat's native prompt keys.

See [Foreground admission](../../ask-answer-delivery/notes.md#foreground-admission) for send checks, temporary failures, restarts and wrapper scripts. Explicit Terminal composer submissions, draft insertion and paste keep their existing terminal authority in shells and editors. Recovery from Outbox prepares a draft for the owner to review and send.
