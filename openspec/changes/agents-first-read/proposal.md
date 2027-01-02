## Why

Two answers about the same agents disagreed (#1928):

- A herdr-core agent that finished a turn and was not reviewed was published
  `idle` and `finished`, so the Board's room card and agent labels said
  "idle" while Town, the Board header and the CLI said "done". The same
  finish on a Herdr TUI agent was published `done`.
- The first `herdr-world ls --json` after World started listed the Herdr TUI
  agents with their status but without `agent_id` or `conversation`, because
  World records the agents a read saw a moment after it replies. The answer
  looked complete, so a script that reads once had no sign it was not.

## What Changes

- A finished, unreviewed agent is published `done` on every runtime, in its
  row and in its room's and host's counts, until it is reviewed or works
  again. The rule runs once on the service when World builds
  `world.snapshot`; no view decides it.
- While World is still recording the agents a read saw on a connection, that
  connection is published with `agents_reading: true` in `world.snapshot`
  and in `herdr-world ls --json`. When the record is saved, World publishes
  a new revision with each agent's `agent_id` and `conversation` and without
  the marker. Replies do not wait for the store.

## Capabilities

### Modified Capabilities

- `world-model`: One agent status.
- `world-identity`: Agents still being recorded (added).

## Impact

- `shared/worldFinished.ts`, `server/src/world/snapshot.ts` (finished agents
  are done).
- `server/src/world/agent-records.ts`, `server/src/world/snapshot-types.ts`,
  `server/src/world/world-cli-ls.ts`, `web/src/world/runtimeDecode.ts`,
  `web/src/world/runtimeStore.ts` (the `agents_reading` marker).
- No new table, file or browser storage key.
