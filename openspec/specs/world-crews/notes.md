# Crews notes

Navigation only. The pending [world-crews change](../../changes/world-crews/proposal.md)
owns this contract until implementation and archival; no crew capability is
implemented by this design PR. Existing current specifications stay unchanged.

**Surfaces:**

- CLI and Cmd+K palette share #1971's grammar, published help and authority.
- Town opens crew Groups and Work; Board links the same Work and Records.
- Desk opens duties, owed results and questions from the same World publication.
- Phone uses the same roster/detail and 21 settings, with Back and Advanced.
- Spaces and Herdr app display the same World IDs and source-owned facts;
  runtime-only app clients need a World client path, never writes around World.
- Skills for every registry harness describe these same commands and limitations.
- New crew, role/profile bindings and verified owner grants are planned controls,
  not available menu entries yet. Foreign crews use the same read-only detail.
- Managers read permitted log/Records first; speaker is optional (None), and
  reading sends nothing. Explicit contact can select any supported member.

**Code:**

- Publication and commands: `server/src/world/snapshot.ts`, `server/src/service/world-commands.ts`, `server/src/world/commands.ts`.
- CLI/palette boundaries: `server/src/cli/world.ts`, `server/src/world/world-cli-groups.ts`, `web/src/world/worldCommandBox.tsx`.
- Existing Groups storage/rendering: `server/src/storage/world-board.ts`, `shared/groups.ts`, `shared/worldGroups.ts`, `web/src/world/groups/`.
- Storage, retention and effects: `server/src/storage/catalog.ts`, `server/src/storage/world-schema.ts`, `server/src/storage/world-storage.ts`, `server/src/storage/world-writer.ts`, `server/src/effects/`.
- Profiles and all harnesses: `shared/agentProfile.ts`, `shared/harnessRegistry.ts`, `server/src/agent/chat-harnesses.ts`.
- Replica/write boundary: `web/src/world/worldObject.ts`, `web/src/world/worldCommands.ts`.
- Runtime/app integration: `server/src/connections/`, `server/src/herdr-core/`.
- Planned crew service, rendering, catalog rows and verification consumers are
  mapped in the change's design/tasks; none of those new files exists yet.
- Planned shared vocabulary owns the unsettled Work label/token for definitions,
  command/help/skill generation and published surface labels; no rename now.

**Tests:**

- Existing seams: `server/src/world/world-cross-view.test.ts`, `server/src/world/board-groups.test.ts`, `server/src/storage/world-storage.test.ts`, `server/src/effects/recovery-matrix.test.ts`.
- Planned crew model, parser, transactional storage, adapter, CLI/palette and
  surface cases: [verification assessment](../../changes/world-crews/design.md#verification-assessment).

**Pitfalls:**

- Tracker content stays at the tracker; foreign duties/runs stay source-owned.
- Silence is unknown; lateness does not free a holder; late evidence cannot cross Runs.
- Only channel-verified owner grants authorize; rules and imports grant nothing.
- Verified ordinary restart recovers durable state without pausing crews;
  copies/unknown installation evidence require owner activation and reconciliation.
- No speaker is valid; no speak Duty, notification fallback or wait is invented.
- No browser derives waits or stores crew facts; wakes use existing outbox.
- No automatic starts until all three examples share these surfaces and the
  owner explicitly enables the later capability for that crew.

## Usage reference

Review the [table list and definition grammar](../../changes/world-crews/design.md),
[acceptance requirements](../../changes/world-crews/specs/world-crews/spec.md)
and [three examples](../../changes/world-crews/examples.md). The examples include
non-software research and an outside read-only crew. Product controls and
installed skills remain unchanged until the implementation tasks are delivered.
