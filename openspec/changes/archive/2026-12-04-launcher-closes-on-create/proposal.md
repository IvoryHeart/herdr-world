## Why

New agent stayed open after World had created the agent whenever the agent
stopped on a question before it was ready (a folder-trust, update or first-run
prompt). The launch reports such a start as uncertain with the new terminal,
and the dialog closed only for a confirmed start, so the user saw the dialog
with "Open its tab" although the agent already existed (#1633).

## What Changes

- New agent closes and opens the agent's terminal once World reports the agent
  created, ready or not; the reason (for example, waiting on a question) stays
  as a notice and the agent's desk shows it waiting for you.
- A failed creation, or an uncertain one that names no terminal, keeps the
  dialog open with its reason.
- Town's arrival still plays for confirmed starts only.

## Impact

- `web/src/world/AgentLauncherDialog.tsx`, `web/src/world/agentStarts.ts`
- `web/src/world/agentStarts.test.ts`, `web/src/components/AgentLaunch.browser.tsx`
- `world-surfaces/creation-profiles`: New agent from a profile or a kind
