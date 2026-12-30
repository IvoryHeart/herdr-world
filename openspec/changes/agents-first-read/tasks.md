## 1. Service

- [x] 1.1 Publish a finished, unreviewed agent as `done` on both runtimes, in its row and its room's and host's counts, until it is reviewed. Verify in `shared/worldFinished.test.ts` and `server/src/world/world-cross-view.test.ts`.
- [x] 1.2 Mark a connection `agents_reading` while World is still recording its read's agents, and drop the marker in the revision that carries their IDs and conversations. Verify in `server/src/world/snapshot-first-read.test.ts`.

## 2. Views and CLI

- [x] 2.1 Town, Board, Spaces and `herdr-world ls --json` show the same state for a finished herdr-core agent, and the browser replica and `ls --json` carry the same `agents_reading` marker. Verify in `server/src/world/world-cross-view.test.ts`.
