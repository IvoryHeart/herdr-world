## Why

A relative file path in an agent's message could open a file that does not
exist (#1875). An agent in a repository wrote `.agents/notes/design.md`,
relative to the repository root, while its folder was `.agents/notes`; Chat
joined the two and opened `.agents/notes/.agents/notes/design.md`. The
recorded folder was right; the agent meant another base.

## What Changes

- A relative link opens the first file that exists under, in order: the folder
  recorded with the message, that folder's repository root (the nearest folder
  holding `.git`, as Git finds it), then the agent's starting folder when it
  differs.
- When none exists, Files says **File not found** with the path and every
  place looked; no missing file is read.
- One shared resolver (`resolveSourceFileLink` in `web/src/sourceFileLinks.ts`)
  serves every view that renders agent links: Chat, History and the Inspector
  conversation through `InspectorSourceFiles`, and terminal link detection,
  which keeps the workspace root as its last fallback.
- An unknown message folder stays unavailable; no other folder replaces it.

## Capabilities

### Modified Capabilities

- `world-surfaces/inspector`: agent file references open on their originating
  host.

## Impact

- `web/src/sourceFileLinks.ts`, `web/src/components/InspectorSourceFiles.tsx`,
  `web/src/components/WorkspaceInspectorHost.tsx`, `web/src/terminalFileLinks.ts`,
  `web/src/components/useTerminalViewSession.ts`.
- No new reads or server API: existence uses the existing bounded, read-only
  `file.resolve` (at most 32 paths a call; at most 16 `.git` markers and 3
  candidates a link) on the originating connection and generation. No storage.
