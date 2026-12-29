# History notes

[Contract](spec.md). Navigation guidance only; OpenSpec ignores this file.

**Surfaces:**

- Inspector Chat’s Timeline and Session controls read the captured pane’s transcript; other History consumers retain their drawer.
- Manual Codex linking uses preview plus confirmation; task-summary CLI reports current work on desks/cards.
- Phone History shares the qualified terminal Message draft and explicit send confirmation.
- TUI and core read the conversation World publishes for the seat; SSH transcripts stay on the selected host.

**Code:**

- `web/src/agentPrompt.ts`, `web/src/components/promptKeys.ts` and `web/src/components/TerminalViewLayout.tsx` recheck editable permission choices. `web/src/chatImages.ts` recognizes World and legacy paths, including older remote uploads with repeated separators from `server/src/http/terminal-upload.ts`.

- `web/src/components/ChatSessionTools.tsx` — reuses history cards, filters, statistics and transcript/export helpers inside Chat without a second composer.

- `server/src/agent/session-history.ts`
- `server/src/herdr/task-summary.ts`
- `server/src/agent/published-conversation.ts` — Chat, History and Details read the conversation World publishes for the seat, on both runtimes.
- `web/src/components/AppTerminalView.tsx` — lazy terminal boundary and existing chat-aware fallback.
- `web/src/components/AgentHistoryChat.tsx` — the one message list every Chat view renders (agent window, Desk, Board, History drawer, Apartments). While it follows the newest message it re-pins on every change in size; content that grows after a scroll (images, late markdown, payloads) never leaves it short. Any scroll up by the reader (touch, wheel, keys or scrollbar), however little, stops following, and only the very bottom or Jump to latest follows again (#1810; before, a band near the end kept following and pulled a reader back down while they read the end of a long last message). The list tells its own scrolls from the reader's by where it last put itself: it moves itself only to the newest line or to keep the row being read in place, and a scroll event at or below that spot while following is its own (content that grew before the event arrived); a list clamped by shrinking content is at its end and keeps following. Older pages keep the reader's place. Every geometry read (pinning, the reader's place, a scroll) runs in its resize observer after layout, never in the commit or the scroll handler, so a new message forces no layout (#1741); rows are keyed per item, so a new message keeps the rows of every unchanged entry. The list is a composited layer of its own (`will-change: scroll-position` in `AgentHistoryChat.css`) and the tool row's wrench is drawn solid: painted into the page's layer, every new message re-rastered the full page width, and the stroked wrench made the GPU build a shader program the first time a message moved it (#1795).
- `web/src/components/HistoryChatBubbles.tsx` — message rendering, images, receipts and memoized bubble comparison shared by History and Chat. A message longer than the preview (`HISTORY_PREVIEW_CHARS`) ends in a full-width **Read more** row on its bottom edge that opens the rest in place and becomes **Show less** (#1810; it used to open a dialog). Opening stops the list following, so the message's top stays put; shortening a message whose top was scrolled away brings its top back to the list's top edge. Compaction summaries, slash-command messages and tool output still open in the dialog. A bubble's body ignores its place number and highlight, which its shell writes on its own, so a window that drops its oldest entry re-renders no other message.
- `web/src/components/HistoryTerminalComposer.tsx`
- `web/src/clock.ts` — shared browser time, timers and animation frames, including pane chat and metadata refresh.
- `server/src/connections/tab-auto-rename.ts` — injected service scheduler owns debounce, periodic refresh and cancellation.

**Tests:**

- `server/src/agent/session-history.test.ts`
- `server/src/herdr/task-summary.test.ts`
- `server/src/agent/published-conversation.test.ts`
- `web/src/components/AgentHistoryComposer.test.tsx`
- `web/src/components/AgentHistoryDrawer.paneChat.test.tsx`
- `web/src/components/ChatNewMessage.browser.tsx`, `web/src/components/chatWindow.fixture.tsx` — a new message in a full 200-entry window keeps the Chat element and every unchanged row (no mutation, no markdown re-run), follows the newest line, keeps the place of a reader 30px or 80px above the end or well above it, and follows again from the very bottom; phone and desktop widths (run by `VisualPreview.browser.test.ts`).
- `web/src/world/ChatFrameBudget.browser.test.ts`, `web/src/world/testing/chat-frame/ChatFrame.browser.tsx` — performance lane: a new message in a full window gives no long animation frame (50 ms and over) and no forced style or layout. The frame includes the GPU raster it waits for, so a new message must not repaint more than its own rows (#1746: the minimap's eased marks did; later its 4px glide on the first new message did; until #1795 the list painted into the page's layer, so each message re-rastered the whole page width, 52–75 ms on two CPUs).
- `web/src/components/ChatFollow.browser.tsx` — Chat stays on the newest line when content grows late, a reader who scrolled up (even an 80px nudge as a message lands) is never moved, older pages keep the place; `ChatReading.browser.tsx` — a reader 30px up the end of a long last message stays put through a new message and streaming text, 12px short of the bottom still does, the very bottom follows, and Read more opens in place without moving the message; phone and desktop widths (both run by `VisualPreview.browser.test.ts`).
- `web/src/components/AgentHistoryDrawer.paneChatFocus.test.tsx` — fixture clock advances focus frames; no elapsed-time sleeps.
- `server/src/connections/tab-auto-rename.test.ts` — scheduler debounce, polling and disposal.

**Pitfalls:**

- Guessed Codex history is read-only and has no session fingerprint or Send authority.
- A shared daemon's unseen clients limit inference; uniqueness is within the selected connection.
- Task summaries expire with their exact session fingerprint; task-summary has no --clear.
- Switching Chat/Timeline cannot imply older transcript pages were fetched.
- Never use local transcript fallback for a failed remote lookup.

## Usage reference

## Pane chat and input

In Spaces, **Show as a chat** on an agent pane displays its conversation while the
terminal keeps running. **Show the terminal** restores the live terminal; Ctrl+Alt+M
switches the active pane. The terminal remains the default; Settings → Agents →
Open agents as a chat can choose Chat for new agent panes. Town remains World's
phone entry point and the shared top app bar stays reachable. History retains its bounded window and
original Codex linking and transcript controls.

Pane chat shows screen-derived questions and working activity. Choice buttons type
only into that pane's captured connection/runtime; a hidden terminal cannot take
keyboard focus. Before a transcript exists the message box remains available;
a failed send stays marked for explicit retry or discard. Busy or unknown agents
still require confirmation. Drafts stay in memory and are shared with that pane's
terminal input. Switching or replacing the runtime never redirects a send.

Claude sessions expose their recorded slash commands and published artifact links.
Images recorded with recent messages load on demand within bounded per-session
budgets and open in a dismissible lightbox; host paths use World's qualified,
same-origin file endpoint. Optional Vim keys are configured under Settings → Keyboard →
Vim keys in agent chats. Settings → Integrations offers a submit key per agent
(Enter, Shift/Alt/Ctrl or Cmd/Super+Enter). If the text arrives but the modified submit key fails, the draft
is not restored or automatically sent again.

Automatic agent tab naming is enabled by default and can be disabled in Settings.
The control is under Settings → Agents → Automatic tab renaming. It names default
tabs from the active bound session or terminal title; custom names and manual
renames retain ownership.

Pane lifecycle: `web/src/components/usePaneChat.tsx`; screen state: `web/src/components/terminalViewState.ts`; metadata routing: `server/src/rpc/agent.ts`. Consumers: `web/src/components/AgentHistoryDrawer.paneChatFocus.test.tsx`, `web/src/agentChatMetadata.test.tsx`.
