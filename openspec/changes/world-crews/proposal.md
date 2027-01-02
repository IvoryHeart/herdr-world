# Crews in eight words

## Why

World needs one model for shared agent work across harnesses, runtimes and outside
crews. World Crew (#2007) must be its first template, rather than another model.

## What Changes

- Use Crew, Member, Work, Duty, Run, Record, Rule and Mandate everywhere; the main
  duty is **make**. A Crew is a Group whose work has explicit ownership.
- Specify World-owned work, linked tracker work and outside-owned duties/runs;
  publish waits once through World for every view.
- Define `crew/1`, 21 ordinary creation settings, role bindings, owner-granted
  mandates, exact-version independent checks, limits and channel authority.
- Make the speaker optional; managers read the log and Records first and contact
  a speaker only when needed. Keep Work in one shared vocabulary entry.
- Recover active crews after ordinary restart from durable records without a
  new grant; require owner activation for copied or unprovable installations.
- Start with automatic wakes only. Automatic starts and admission at limits are
  later, separately enabled per crew, after three different crews share the UI.
- Propose existing-database storage, result protection, commands in #1971's shared
  CLI/palette grammar, and model/consumer acceptance before implementation.

## Capabilities

### New Capabilities

- `world-crews`: shared work, authority, definitions, attempts, records, waits,
  recovery, surface parity and the World Crew template.

### Modified Capabilities

- `world-surfaces/groups`: add Crew without Team/Pod pruning or role assumptions.
- `world-storage`: retain crew rows and protect linked results from eviction.

## Impact

This PR delivers design only for #2041, part of #2007. No tables, commands,
models, migrations, screens or automation are implemented. The proposed catalog
entries are in [design.md](design.md); the existing catalog stays unchanged until
storage implementation. No new file store or browser storage is proposed.

The [notes](../../specs/world-crews/notes.md) map CLI, palette, Town, Board, Desk,
phone, Herdr app, skills, runtime adapters, profiles, storage and tests. The
[examples](examples.md) use the same eight words for all three prerequisite crews,
including a research crew outside software. [Tasks](tasks.md) keep all building
and executable verification unfinished. Independent review and approval of the
table list precede the storage step; approval of design does not enable a crew.
