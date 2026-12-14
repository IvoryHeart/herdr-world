## Why

Town masters currently combine World commands with two runtime manuals and
host-specific discovery. A short native address can identify different
terminals on different connections. World already owns connection identity,
actionability and caller verification. It should expose one typed CLI for
discovery, inspection and delegation across local and linked runtimes.

## What Changes

- Define a single `runtime ls` and `agent ls|read|send|wait|start` interface
  for local Herdr TUI, local herdr-core and capable linked herdr-core routes.
  Use the agent URI and launch-home identity specified in #1647. Design
  verified child reports through World's existing runtime reach.
- Add event-based waits for a verified caller's children after hands-on
  testing of linked single-target waits. Route `ask --to` to agents across
  paired Worlds. Release the CLI, skill and directed asks together after
  World sync and hands-on use of the integrated candidate.
- Ship a second managed guide, `town-master/SKILL.md`, with the existing
  World integration for each published harness. Teach the same interface,
  seat verification, event-based waiting and owner reporting.
- Reuse the earlier read, write and installer work from #1389, #1507 and
  #1508 in two implementation PRs. Keep #1386–#1388 held until the owner
  approves the design and releases the work.

## Capabilities

### New Capabilities

- `world-agent-cli`: public CLI, identity resolution, actionability,
  admission and outcomes for local and linked runtime targets.

### Modified Capabilities

- `world-harness-integration`: two managed guides and verified Town master
  seat discovery. #1647 owns the native herdr-core parent and line deltas.

## Impact

Design only. Implementation will update the World CLI, adapter and harness
capability notes, deployment CLI reference, harness integration and agent
development guides alongside the relevant code. This change introduces no
additional storage beyond the existing sources and the facts proposed by
#1647. World sync remains owned by #1647's sync design and is a release
dependency. #1154's inbox and durable messages, profile CRUD, runtime moves
and role assignment remain separate.
