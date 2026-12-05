## Why

World's own reads are the only record of a herdr-core agent's finished turn
and of when it began waiting (#1723), and they were kept in memory: a World
restart forgot them, so Town, Desk, Board and the CLI lost each herdr-core
agent that had finished and not been reviewed, and restarted every wait
(#1756).

## What Changes

- A herdr-core agent's turn (working, waiting, or finished and not reviewed)
  is saved as the `turn` fact of the World agent seated in its terminal, in
  World's existing agent store. No new table or file.
- After a restart, or a reconnect at a new connection generation, the saved
  turn is carried unpublished until a read at the new generation shows the
  same program (herdr-core's occupant fingerprint) and session in that
  terminal; it then publishes the same finish and waiting start, at the times
  the first service saw. A host that is offline or not yet read at its new
  generation publishes nothing from it.
- A reviewed or settled turn, or a new program in the terminal, deletes the
  saved row. Per connection at most `AGENT_TURN_LIMIT` (256) rows are kept;
  past it the least recently changed go first.
- Herdr TUI agents are unchanged: Desk's marks already keep their finishes.

## Capabilities

### Modified Capabilities

- `world-model`: One reception order and one finished set.

## Impact

- `server/src/storage/agent-turns.ts`, `server/src/storage/agent-store.ts`,
  `server/src/world/world-finishes.ts`, `server/src/features/desk/service.ts`,
  `server/src/service/world-service.ts`
- Storage: the `turn` item of `world.sqlite: facts` in
  `server/src/storage/catalog.ts`.
