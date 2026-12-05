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
  same program and session in that terminal. The program is compared by its
  restart-stable print (`core_program`: core, address, pid, argv, template,
  liveness), not by the occupant fingerprint, whose occupancy token a fresh
  mirror numbers afresh. It then publishes the same finish and waiting start,
  at the times the first service saw.
- A herdr-core turn that ends between two reads is reported done; the first
  read showing it done is its finish, saved like any other, so a restart
  whose first sight reads the same turn idle still shows it finished. A host that is offline or not yet read at its new
  generation publishes nothing from it.
- A reviewed or settled turn, or a new program in the terminal, deletes the
  saved row. Per connection at most `AGENT_TURN_LIMIT` (256) rows are kept;
  past it the least recently changed go first.
- Herdr TUI agents are unchanged: Desk's marks already keep their finishes.

## Capabilities

### Modified Capabilities

- `world-model`: One reception order and one finished set.

## Impact

- `server/src/herdr-core/occupant.ts`, `server/src/herdr-core/topology.ts`
  (the `core_program` pane print),
  `server/src/storage/agent-turns.ts`, `server/src/storage/agent-store.ts`,
  `server/src/world/world-finishes.ts`, `server/src/features/desk/service.ts`,
  `server/src/service/world-service.ts`
- Storage: the `turn` item of `world.sqlite: facts` in
  `server/src/storage/catalog.ts`.
