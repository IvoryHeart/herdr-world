## Why

An agent working in a folder that is not a Git repository got nothing in its
window's **Files**: the window said **Choose a worktree · No current agent
worktree evidence is available**, and the chooser said **Could not confirm a
reachable Git worktree** (#2025). The service's agent folder lookup accepted Git
checkouts only. A folder is enough; Git only adds the branch, Changes and history
(decided on #1988).

## What Changes

- The agent folder lookup accepts a plain folder as the agent's folder, on the
  target runtime and over SSH, with no Git directory and no branch.
- Files lists that folder and opens its files, and Chat links open them in the
  file viewer. The header names the folder and says **not in Git**; Changes and
  Commits are absent. The chooser marks it **folder, not in Git** and says in one
  line that it has no branch, Changes or history.
- A plain folder never seeds `git worktree list` discovery.
- A removed or unreachable folder says so plainly (**Folder unavailable · The
  agent's folder was removed or can't be reached.**), without guessing another
  folder.
- An agent in a Git checkout works as before.

## Capabilities

### Modified Capabilities

- `world-surfaces/inspector`: agent worktree source-control context.

## Impact

- `server/src/agent/worktree-git.ts`, `server/src/agent/worktree.ts`,
  `shared/agentWorktree.ts` (`gitCommonDir` is null for a plain folder),
  `server/src/herdr-core/host-runtime.ts`, `server/src/herdr-core/worktrees.ts`,
  `server/src/usage/projects.ts`.
- `web/src/components/AgentWorktreePicker.tsx`,
  `web/src/components/WorkspaceInspectorLocation.tsx`,
  `web/src/world/WorldInspectorConversation.tsx`.
- No new reads beyond the existing Files rules on the agent's own connection and
  generation. No storage changes.
