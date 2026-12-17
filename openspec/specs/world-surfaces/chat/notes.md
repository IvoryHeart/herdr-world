# Chat notes

[Contract](spec.md). Navigation guidance only; OpenSpec ignores this file. **World facts:** this view only displays World's publication and derives no fact. Read each fact from the browser replica ([world-model notes](../../world-model/notes.md), [`web/src/world/worldObject.ts`](../../../../web/src/world/worldObject.ts)); send every change through [`web/src/world/worldCommands.ts`](../../../../web/src/world/worldCommands.ts) (`world.command`), `world.act`, `world.launch` or `world.create`. A missing fact joins World, not this view. Chat's window takes the agent's name from `shared/worldNames.ts`, its colour and look from `shared/worldAppearance.ts` and its target's facts from `shared/worldFacts.ts`. The conversation, its status badge and receipts are the service's reading of the harness transcript (`server/src/agent/`), never a browser copy; typed input travels on the terminal session tier, not as a World fact.

**Surfaces:**

- Inspector Chat opens from agent activation, Needs you, peek Open chat and resource tabs.
- The composer offers attachments, slash commands, explicit Send and harness menu/key controls. Attachments use the captured host and runtime generation over HTTP, even during a browser socket reconnect. If the host really changes generation, reopen the same conversation and use **Retry** on a failed attachment. Its file is retained for the same connection, terminal, pane and session, while the draft and successful paths remain generation-qualified.
- Phone Chat uses the same draft and captured prompt flows without a second terminal key bar.
- TUI/core require a readable supported conversation; guessed Codex history is read-only.

Chat keeps the conversation and one composer mounted. **Timeline** and **Session** sit beside **Refresh** on desktop and phone. Timeline expands loaded entries, search/type filters and full tool arguments/output. Session expands the shared statistics (tokens, session file, records); **Open transcript** retains raw/trajectory inspection and **Export raw session** captures the exact session and runtime. Expanded panels scroll above the conversation and keep the message box visible. Close a panel with its button. The separate Details conversation is removed.

The conversation rail uses Ranger's `ConversationMinimap`: a side rail above 600 px of conversation width, a horizontal rail below it on phones. Selecting a mark jumps to that message in the bounded loaded window; older history remains explicitly loaded. A long local JSONL transcript is read as it grows (#1668): World reads only the bytes appended since the last read and keeps the last 6–10 MiB parsed; older records are folded into a small summary, so the quest, artefacts, title, commands, statistics and token totals still cover the whole session. Chat's older history therefore reaches back to the start of that kept window. The ATIF download and a summary with the trajectory read the whole file once more, in chunks. Remote, `.zst` and Antigravity transcripts are still read whole. For testing, `HERDR_WORLD_TEST_TAIL_KIB=<n>` keeps about n KiB (at least 64) so an ordinary session crosses the kept window.

**Code:**

- `web/src/components/TerminalComposer.tsx`, `web/src/components/TerminalComposer.css` (shared editor and styles, including desktop answer recovery)
- `web/src/world/terminalComposerRequest.ts`, `web/src/world/CoreTerminalComposer.tsx`
- `server/src/adapters/agent-input.ts`, `server/src/adapters/herdr-runtime.ts`, `server/src/adapters/agent-input.test.ts`
- `server/src/service/rpc-dispatch.ts`, `server/src/service/terminal-input.test.ts`
- `web/src/terminalComposer.ts`, `web/src/terminalPaste.ts`
- `web/src/attachmentUploads.ts`, `web/src/components/useComposerAttachments.ts`, `web/src/terminalImageUpload.ts`, `web/src/components/chat/ChatComposer.tsx` (qualified HTTP uploads and explicit attachment retry)
- `web/src/components/AgentChat.tsx`, `web/src/components/AgentChat.css`, `web/src/components/ChatSessionTools.tsx` — Chat's first load also reads the summary without the harness menu, so the message box arrives with the messages instead of waiting for Herdr's screen read (#1800); the menu-aware read replaces it, and the service still refuses a message while a menu is open
- `web/src/components/ConversationMinimap.tsx`, `web/src/components/ConversationMinimap.css` — only the hover magnification (`--mark-magnify`) eases; a new message or scroll changes the marks at once, because easing them gave the rail its own layers and repainted the page behind it on every new message (#1746). The rail follows the in-view marks after layout, through its track's resize observer, so a new message forces no layout. It glides to them only for a move of more than 16px; a mark or two (a new message at the end) moves the track at once, because a glide redraws the page for several frames and gave the first new message in a full window 50–60 ms frames on CI's software renderer. The rail itself keeps one composited layer for good (`will-change: transform`), so a new message re-rasters the rail, not the conversation under it; unlike #1746's eased layers it is never created or dropped while a message arrives (#1795). `ConversationMinimap.test.ts` covers both; `AgentHistoryChat.styles.test.ts` covers the layers.
- `web/src/components/InspectorChat.tsx`; files agents share: [Shared files](#shared-files)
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

- `web/src/world/InspectorInstantOpen.quick.browser.test.ts` and `web/src/world/testing/inspectorChatAcceptance.tsx` — desktop/phone rail, Refresh-row controls, visible panels/composer, tool hydration, statistics and qualified export. `web/src/world/ChatLongConversation.quick.browser.test.ts` (page `ChatLongConversation.browser.tsx`): on a 6000-message synthetic conversation the message box and Send arrive in the same frame as the first messages at both widths, with the screen read still out (#1800).
- `server/src/agent/session-message-folders.test.ts`
- `server/src/agent/grok-session.test.ts`, `server/src/agent/antigravity-session.test.ts`, `server/src/agent/session-projection-cache.test.ts`, `server/src/agent/session-tail.test.ts`
- `web/src/sourceFileNavigation.test.ts`, `web/src/sourceFileLinks.test.ts`, `server/src/herdr-core/source-links.quick.browser.test.ts`, `server/src/herdr-core/source-links-host.quick.browser.test.ts`
- `server/src/agent/pending-prompt-captured.test.ts`
- `server/src/herdr-core/delivery.test.ts`
- `web/src/world/WorldInspectorChatWorktree.test.ts`
- `web/src/components/TerminalComposer.uploads.test.ts`, `web/src/components/TerminalComposer.chat.test.ts`, `web/src/terminalImageUpload.test.ts`

**Pitfalls:**

- Relative source links use the message's native folder to identify an exact path on its originating host, even outside the current selected worktree. Files labels the actual location without changing that selection. Missing folder evidence is unavailable and has no worktree chooser. Try `?messageFoldersFixture=1` and the Older Codex/Claude file links with Current worktree selected. A Chat link never shows anything beside the conversation: it opens Files, and its failure reason shows there. Chat (`web/src/components/AgentHistoryChat.tsx`) ignores layouts while hidden behind another view, so it keeps its place.
- Grok summary cwd and Antigravity workspace URI supply native session folders when a message omits its own; Kimi's store has no native working folder.
- A reported session alone does not make startup Chat readable or authorize Send.
- Prompt recognition needs complete native and transcript witnesses, not quoted prose.
- Folder trust uses its pre-session process witness; do not fabricate a session fingerprint.
- Successful input is not a confirmed answer; preserve uncertain receipts.
- CLI ask answers use the durable ask ledger, not Chat's native prompt keys.

See [Foreground admission](../../ask-answer-delivery/notes.md#foreground-admission) for send checks, temporary failures, restarts and wrapper scripts. Explicit Terminal composer submissions, draft insertion and paste keep their existing terminal authority in shells and editors. Recovery from Outbox prepares a draft for the owner to review and send.

## Usage reference

## Shared files

- Shared files (#1837): `herdr-world share FILE… [--caption TEXT]` from an agent's terminal on World's own computer shows the files in that agent's Chat at the time they were shared: pictures inline (tap opens full size; Escape or **Close** closes), PDFs and HTML with **Open** (a viewer on the World origin) and **Download**, other files as a download card. Files shared together are one card with their caption. Copies live in the upload store and expire like answer attachments; World publishes each share's `state` by its own clock (and republishes within a minute of an expiry), so an open card or viewer turns to "Expired: the agent can share it again" without a reload and is never fetched again. A live picture that does not load reads "Preview unavailable" with **Retry** and **Download**. `herdr-world share ls` lists the same records. A remote or unverified caller, a stale runtime generation, a terminal whose agent changed while World copied, a folder, a symbolic link anywhere in the path, a missing or a too-large file is refused in one line; the CLI resolves the path's folder as the system reads it (a temporary folder behind a link, or `link/..`, which is the link target's parent), keeps the file's own name as written, then World opens the result without following any link. A file whose name holds a line break is named on one line in the refusal, and a caption is one line. Shares show beside the reason when the agent's conversation can't be read (an unsupported harness or a missing transcript), and in the conversation once it loads. An agent keeps at most 50 records; only expired ones make room, otherwise the share is refused. A shared page runs no script and loads nothing from outside, in Chat or opened alone.
- A harness's own send-file call (Claude Code's SendUserFile) shows a Made card "Sent in Claude Code, not available here." with **Share to Chat**; World copies the file only after matching the host's Library record of that call, with the caption and time the card showed, at the generation the card's shelf was read at (`world.shares.adopt`); a later send of the same file is refused as stale. The send's maker (its reported session) must still be the agent in that pane when World admits the share and when it saves it, so another agent that took the pane is never credited; a send with no reported session can't be shared this way (the agent runs `herdr-world share`). The sent path is kept exactly as sent, spaces included; one ending in `/`, `.` or `..` names a folder and gets no card, the same rule as the CLI (`namesFolder` in `shared/worldShares.ts`).

**Code:**

- `web/src/components/chat/ChatShares.tsx`, `web/src/components/chat/chatShares.css` (shared-file cards and the viewer), `web/src/world/agentShares.ts` (the pane's agent and its published shares), `shared/worldShares.ts` (record, kinds, limits, address)
- `server/src/features/shares/` (`share`, `share ls`, `world.shares.adopt`; `serve.ts` answers `/api/world/shares/<id>` on the service side, since the storage worker loads every feature registration, streaming the descriptor it opened; `opened.ts` opens a path without following a link in any part (Linux: folder by folder through `/proc/self/fd`; macOS: `O_NOFOLLOW_ANY`) and reopens a copy only if its recorded identity matches; `store.ts` copies into the upload store; `register.ts` admits the seat, rechecks it before saving, sweeps the upload store at start and hourly and republishes expiries), `server/src/storage/agent-shares.ts` (share items on the World agent), `server/src/http/terminal-upload.ts` (upload store root, limit and retention), `server/src/service/listener.ts` (route behind the login), `server/src/service/world-commands.ts` (`shares` in `world.snapshot`)

**Tests:**

- `server/src/features/shares/store.test.ts`, `server/src/features/shares/register.test.ts`, `server/src/features/shares/cli.test.ts`, `server/src/storage/agent-shares.test.ts`, `shared/worldShares.test.ts`; `server/src/world/world-cross-view.test.ts` ("shares:"); `web/src/components/chat/ChatShares.quick.browser.test.ts` (page `ChatShares.browser.tsx`, served through the real `serveShare`: inline picture, full-size viewer, Chrome's PDF viewer reading the document, a sealed page checked over DevTools in Chat and opened alone, download, unavailable and expired cards, expiry while open, a skewed browser clock, at 1280px and 390px)
