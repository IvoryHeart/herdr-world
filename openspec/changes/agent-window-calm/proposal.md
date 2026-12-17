## Why

Opening an agent's window showed three different screens in its first second
(#1847): a loading frame with another header, then Terminal with a bordered
"Chat is not available yet" box and **Stay on Terminal**, then Chat replacing
the whole body. Chat drew every artefact the agent made as a card in the
conversation, so a busy agent's Chat opened on a wall of DOCUMENT/REPORT rows,
and "Loading conversation…" was drawn over them. The Chat toolbar gave five
icon buttons the same weight, with Refresh last and flush against a phone's
edge. Failed uploads showed one red row per file, wider than a phone, hiding
their Retry and Remove, and the same message again under the composer. Toasts
printed codes such as `Default: plugin_not_found: plugin not found`.

## What Changes

- An agent's window looks the same from its first frame: the loading frame
  shows the agent's name and place as its bar will, and a window opening on
  Chat shows Chat's quiet placeholders (grey bubbles, composer room) while it
  learns whether Chat can read the conversation. An agent whose conversation
  reads opens straight on Chat. When Chat cannot read it, the window shows
  Terminal with one plain line under the bar; the bar's Chat and Terminal
  buttons are the choice, so the line asks nothing. Choosing Terminal there
  still keeps the window on Terminal.
- Chat lists what an agent made in its **Made N** line and the Library, not as
  cards in the conversation. While messages load, placeholders stand where
  they will appear; no loading text is drawn over anything.
- Chat's toolbar: the state in words with its task, then **Timeline** and one
  **⋯** holding **Session**, **Open transcript**, **Export raw session** and
  **Refresh**. A failed read says so with **Try again** beside its words.
  On a phone nothing sits within 12 px of the edge and the controls are 40 px.
- Files that fail to upload for the same reason are one row in plain words
  ("4 images didn't upload. The connection changed.") with **Retry all**,
  **Remove all** and **Show files**; one file's row names it with **Retry**
  and **Remove**. The row wraps on a phone and keeps its buttons in view. The
  composer does not repeat a reason its row already shows.
- Every toast's detail reads as a plain sentence; a code and the host it ran
  on move behind **Details**, which can copy the raw text. One formatter does
  this for every toast in every view.

## Capabilities

### Modified Capabilities

- `world-surfaces/chat`: opening presentation, conversation tools.
- `world-surfaces/agent-peeks`: failed upload rows.
- `world-artefacts`: Chat's Made summary without per-turn cards.
- `world-surfaces/notifications`: plain notice details.

## Impact

Browser only: `WorldInspectorConversation`, `InspectorLoadingShell`,
`WorkspaceInspectorHost`, `AgentChat`, `ChatSessionTools`, `ChatMade`,
`AttachmentChips`, `TerminalComposer`, `NoticeContent`, `plainErrors` and the
store's failure notice. No World state, storage or protocol changes: the
window still decides from the same `agent_conversation.latest` read, and what
it shows while it decides is per-window presentation.
