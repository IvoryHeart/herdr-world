# Chat notes

[Contract](spec.md). Navigation guidance only; OpenSpec ignores this file. **World facts:** this view only displays World's publication and derives no fact. Read each fact from the browser replica ([world-model notes](../../world-model/notes.md), [`web/src/world/worldObject.ts`](../../../../web/src/world/worldObject.ts)); send every change through [`web/src/world/worldCommands.ts`](../../../../web/src/world/worldCommands.ts) (`world.command`), `world.act`, `world.launch` or `world.create`. A missing fact joins World, not this view. Chat's window takes the agent's name from `shared/worldNames.ts`, its colour and look from `shared/worldAppearance.ts` and its target's facts from `shared/worldFacts.ts`. The conversation, its status badge and receipts are the service's reading of the harness transcript (`server/src/agent/`), never a browser copy; typed input travels on the terminal session tier, not as a World fact.

**Surfaces:**

- Inspector Chat opens from agent activation, Needs you, peek Open chat and resource tabs.
- The composer offers attachments, slash commands, explicit Send and harness menu/key controls. Attachments use the captured host and runtime generation over HTTP, even during a browser socket reconnect. If the host really changes generation, reopen the same conversation and use **Retry** on a failed attachment. Its file is retained for the same connection, terminal, pane and session, while the draft and successful paths remain generation-qualified.
- Phone Chat uses the same draft and captured prompt flows without a second terminal key bar.
- TUI/core require a readable supported conversation; guessed Codex history is read-only.

Chat keeps the conversation and one composer mounted. Its bar says the agent's state in words (with the task from the terminal title), then **Timeline** and **⋯** (**More conversation tools**) on desktop and phone (#1847). Timeline expands loaded entries, search/type filters and full tool arguments/output. **⋯ → Session** expands the shared statistics (tokens, session file, records; **Close session details** closes it); **⋯ → Open transcript** retains raw/trajectory inspection, **⋯ → Export raw session** captures the exact session and runtime, and **⋯ → Refresh** reads again. A failed read says so with **Try again** beside it. Expanded panels scroll above the conversation and keep the message box visible. The separate Details conversation is removed. Opening an agent's window (#1847): while the Inspector's code downloads, its loading frame shows the agent's name and place and, opening on Chat, Chat's placeholders (`web/src/components/InspectorLoadingShell.tsx`). A window opening on Chat then shows the same placeholders until its first `agent_conversation.latest` read answers (at most `CHAT_OPENING_WAIT_MS`, 3 s, in `web/src/world/useChatOpening.ts`); the window's view stays Terminal underneath (`awaitChatSession`), so the chosen-view rules are unchanged. A readable conversation opens Chat directly; otherwise Terminal shows with one plain line under the bar (`.world-inspector-chat-wait`), and choosing Terminal in the bar keeps it there. While messages load, Chat shows placeholders where they will appear (`web/src/components/chat/ChatLoading.tsx`). What the agent made is the **Made N** line, not cards in the conversation. Failed uploads in any composer are one row per plain reason (`web/src/components/AttachmentChips.tsx`, wording in `web/src/plainErrors.ts`): **Retry all**, **Remove all** and **Show files** for several, **Retry** and **Remove** for one. The composer repeats a failure only when it now shows another draft.

The conversation rail uses Ranger's `ConversationMinimap`: a side rail above 600 px of conversation width, a horizontal rail below it on phones. Selecting a mark jumps to that message in the bounded loaded window; older history remains explicitly loaded. A long local JSONL transcript is read as it grows (#1668): World reads only the bytes appended since the last read and keeps the last 6–10 MiB parsed; older records are folded into a small summary, so the quest, artefacts, title, commands, statistics and token totals still cover the whole session. Chat's older history therefore reaches back to the start of that kept window. The ATIF download and a summary with the trajectory read the whole file once more, in chunks. Remote, `.zst` and Antigravity transcripts are still read whole. For testing, `HERDR_WORLD_TEST_TAIL_KIB=<n>` keeps about n KiB (at least 64) so an ordinary session crosses the kept window.

**Code:**

- `web/src/components/TerminalComposer.tsx`, `web/src/components/TerminalComposer.css` (shared editor and styles, including desktop answer recovery)
- `web/src/world/terminalComposerRequest.ts`, `web/src/world/CoreTerminalComposer.tsx`
- `server/src/adapters/agent-input.ts`, `server/src/adapters/herdr-runtime.ts`, `server/src/adapters/agent-input.test.ts`
- `server/src/service/rpc-dispatch.ts`, `server/src/service/terminal-input.test.ts`
- `web/src/terminalComposer.ts`, `web/src/terminalPaste.ts`
- `web/src/attachmentUploads.ts`, `web/src/components/useComposerAttachments.ts`, `web/src/terminalImageUpload.ts`, `web/src/components/chat/ChatComposer.tsx` (qualified HTTP uploads and explicit attachment retry)
- `web/src/components/chat/ChatLoading.tsx` (placeholders for Chat, the loading frame and the opening wait), `web/src/world/useChatOpening.ts` (the opening wait), `web/src/components/AttachmentChips.tsx`, `web/src/components/attachmentFailures.ts`, `web/src/plainErrors.ts` (failed uploads by reason, in plain words), `web/src/components/AgentChat.tsx`, `web/src/components/AgentChat.css`, `web/src/components/ChatSessionTools.tsx` (Timeline and the ⋯ conversation tools) — Chat's first load also reads the summary without the harness menu, so the message box arrives with the messages instead of waiting for Herdr's screen read (#1800); the menu-aware read replaces it, and the service still refuses a message while a menu is open
- `web/src/components/ConversationMinimap.tsx`, `web/src/components/ConversationMinimap.css` — only the hover magnification (`--mark-magnify`) eases; a new message or scroll changes the marks at once, because easing them gave the rail its own layers and repainted the page behind it on every new message (#1746). The rail follows the in-view marks after layout, through its track's resize observer, so a new message forces no layout. It glides to them only for a move of more than 16px; a mark or two (a new message at the end) moves the track at once, because a glide redraws the page for several frames and gave the first new message in a full window 50–60 ms frames on CI's software renderer. The rail itself keeps one composited layer for good (`will-change: transform`), so a new message re-rasters the rail, not the conversation under it; unlike #1746's eased layers it is never created or dropped while a message arrives (#1795). `ConversationMinimap.test.ts` covers both; `AgentHistoryChat.styles.test.ts` covers the layers.
- `web/src/components/InspectorChat.tsx`
- `server/src/agent/trajectory-common.ts`, `server/src/agent/session-trajectory.ts`, `server/src/agent/claude-trajectory.ts` (native message folders)
- `server/src/agent/grok-session.ts`, `server/src/agent/antigravity-session.ts`, `server/src/agent/session-types.ts` (native session folder descriptors)
- `server/src/agent/session-projection-cache.ts` (folder evidence refresh and transcript projection cache; an unchanged settled local transcript costs one stat, not a full read, so desk reads never delay Chat: #1603; live tails within a memory budget: #1668)
- `server/src/agent/session-tail.ts` (append-aware reads of a local JSONL transcript: head/edge probes, chunked parsing with yields, the kept window and the folded summary), `server/src/agent/session-file-access.ts` (`readRange`)
- `server/src/agent/session-history.ts`, `server/src/agent/session-messages.ts` (paged and full messages)
- `web/src/sourceFileLinks.ts` (`sourceFileFromMessage` resolves native cwd), `web/src/components/InspectorSourceFiles.tsx` (qualified navigation; a link always opens Files, failures say why there; host reads for an agent without a worktree, #1790)
- `web/src/components/HistoryChatBubbles.tsx`, `web/src/components/AgentMessageContent.tsx`, `web/src/world/AgentHoverCard.tsx` (shared consumers)
- `web/src/testing/MessageFoldersFixture.tsx` (synthetic preview)
- `server/src/agent/conversation.ts`, `server/src/agent/pending-prompt.ts`
- `server/src/herdr-core/recipient.ts`

**Tests:**

- `web/src/world/InspectorInstantOpen.quick.browser.test.ts` and `web/src/world/testing/inspectorChatAcceptance.tsx` — desktop/phone rail, Timeline and ⋯ row with Session, transcript and export under ⋯, visible panels/composer, tool hydration, statistics and qualified export. `web/src/world/ChatLongConversation.quick.browser.test.ts` (page `ChatLongConversation.browser.tsx`): on a 6000-message synthetic conversation the message box and Send arrive in the same frame as the first messages at both widths, with the screen read still out (#1800).
- `server/src/agent/session-message-folders.test.ts`
- `server/src/agent/grok-session.test.ts`, `server/src/agent/antigravity-session.test.ts`, `server/src/agent/session-projection-cache.test.ts`, `server/src/agent/session-tail.test.ts`
- `web/src/sourceFileNavigation.test.ts`, `web/src/sourceFileLinks.test.ts`, `server/src/herdr-core/source-links.quick.browser.test.ts`, `server/src/herdr-core/source-links-host.quick.browser.test.ts`
- `server/src/agent/pending-prompt-captured.test.ts`
- `server/src/herdr-core/delivery.test.ts`
- `web/src/world/WorldInspectorChatWorktree.test.ts`
- `web/src/components/TerminalComposer.uploads.test.ts`, `web/src/components/TerminalComposer.chat.test.ts`, `web/src/terminalImageUpload.test.ts`, `web/src/components/attachmentFailures.test.ts`; `web/src/world/SharedViewCreation.browser.tsx` (opening: placeholders until the first read, then Terminal with its one line)

**Pitfalls:**

- Relative source links use the message's native folder to identify an exact path on its originating host, even outside the current selected worktree. Files labels the actual location without changing that selection. Missing folder evidence is unavailable and has no worktree chooser. Try `?messageFoldersFixture=1` and the Older Codex/Claude file links with Current worktree selected. A Chat link never shows anything beside the conversation: it opens Files, and its failure reason shows there. Chat (`web/src/components/AgentHistoryChat.tsx`) ignores layouts while hidden behind another view, so it keeps its place.
- Grok summary cwd and Antigravity workspace URI supply native session folders when a message omits its own; Kimi's store has no native working folder.
- A reported session alone does not make startup Chat readable or authorize Send.
- Prompt recognition needs complete native and transcript witnesses, not quoted prose.
- Folder trust uses its pre-session process witness; do not fabricate a session fingerprint.
- Successful input is not a confirmed answer; preserve uncertain receipts.
- CLI ask answers use the durable ask ledger, not Chat's native prompt keys.

See [Foreground admission](../../ask-answer-delivery/notes.md#foreground-admission) for send checks, temporary failures, restarts and wrapper scripts. Explicit Terminal composer submissions, draft insertion and paste keep their existing terminal authority in shells and editors. Recovery from Outbox prepares a draft for the owner to review and send.
