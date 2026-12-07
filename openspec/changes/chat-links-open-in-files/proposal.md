## Why

Clicking a file path in an agent's Chat could leave the window on the Chat tab
with the source viewer squeezed beside the conversation, until the message box
was one letter wide (#1790). An agent with no worktree (a coordinator in a
repository root, a plain folder) could open nothing: every link asked to choose
a worktree, even for a file in the agent's own working folder that **Files**
could read. A video opened an empty viewer.

## What Changes

- A Chat file link always opens in **Files**, and the tab selection says
  **Files**. A link that cannot open says why in one line there; nothing is
  shown beside Chat, so Chat keeps its full width.
- When the agent's worktree evidence has been read and no worktree is selected,
  links read on the agent's own connection under the host's existing Files
  rules (the same reads **Files** makes), without a worktree binding. Files
  says the file is read on the host and offers **Choose a worktree**.
- Chat keeps its scroll place while another view is in front of it.
- Videos (mp4, m4v, webm, ogv, mov) stream inline; one the browser cannot play,
  and any other file no preview can show, says so and offers **Download**.

## Capabilities

### Modified Capabilities

- `world-surfaces/chat`: Chat source links.

## Impact

- `web/src/components/InspectorSourceFiles.tsx`,
  `web/src/world/WorldInspectorConversation.tsx`,
  `web/src/components/WorkspaceInspectorHost.tsx`,
  `web/src/components/AgentWorktreePicker.tsx`, `web/src/useAgentWorktree.ts`,
  `web/src/components/AgentHistoryChat.tsx`,
  `web/src/components/FilePreviewContent.tsx`,
  `web/src/components/FileMediaPreview.tsx`, `shared/filePreview.ts`,
  `server/src/workspace/preview.ts`.
- No new reads: host reads use the existing Files filesystem policy on the
  originating connection and generation. No storage changes.
