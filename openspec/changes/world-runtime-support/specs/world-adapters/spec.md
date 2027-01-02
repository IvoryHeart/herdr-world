## ADDED Requirements

### Requirement: Runtime observation describes desks independently of terminals

A runtime adapter SHALL publish desks and occupants independently of optional
terminal, room and host-folder resources. Runtime adapters SHALL obey the shared
adapter contract whether their source is Herdr or another runtime. A source with
no terminals SHALL NOT need fabricated terminals, tabs, folders or processes to
participate in World.

#### Scenario: Thread without a terminal or folder
- **WHEN** World observes an agent server's persisted thread with a stable ID
- **THEN** the thread is a desk, its current agent binding is the occupant, and a
  run is activity at that desk, not another desk
- **AND** Read can expose conversation data without a screen, Talk can use the
  server's structured message/question APIs, and terminal-only abilities are absent
- **AND** an interrupted run with an exact open question appears in Needs you;
  an interrupt without a confirmed question remains attention with a reason

#### Scenario: Runtime has no rooms
- **WHEN** the source supplies no persisted room structure
- **THEN** World owns its room placement through the World write path, as for
  core's folder-room fallback, without claiming source-owned rooms exist
- **AND** if an external shared app document owns the structure, that document is
  authoritative and changes go through its versioned owner

### Requirement: Host resources are independent of runtime support level

Files and Git SHALL be owned by the host and use World's guarded, connection-
and generation-qualified host helpers. A runtime's support level SHALL NOT imply
host-folder access. World SHALL publish resource reach and absence once for all
views and the CLI.

#### Scenario: Agent server has no accessible working folder
- **WHEN** a desk has no verified host-folder resource
- **THEN** it has no Files tab, Git controls or worktree actions; conversation
  reading and supported messaging can still work
- **AND** World does not invent a local path, use the service's working folder or
  silently borrow another connection's Files access

### Requirement: New runtimes pass shared and ability-specific conformance

A new provider SHALL pass shared adapter conformance, qualified lifecycle and
observation consumers, one-World cross-view checks, and tests for every advertised
ability. Model-backed authority, ordering, identity and recovery changes SHALL
include real consumer mappings and full verification in PR CI. Unsupported
abilities SHALL have explicit refusal cases.

#### Scenario: Admit a Watch-only provider
- **WHEN** a provider advertises only Watch
- **THEN** conformance proves instance-qualified IDs, reset and occupant reuse,
  bounded and partial listings, event-gap or polling repair, retired-result
  rejection, no automatic server start and refusal before control dispatch
- **AND** Town, Board, Desk, connections and CLI agree on desk identity, counts,
  state, level, incompleteness and staleness from the same World publication

#### Scenario: Add an ability
- **WHEN** a provider adds screen reading, messaging, answering, interruption,
  lifecycle, typing, resizing, moving or renaming
- **THEN** it adds the applicable positive, unsupported, occupant-swap, reconnect
  and lost-reply cases, with sent and consumed receipts tested separately
- **AND** shared model exploration is paired with the actual provider consumer;
  a Herdr/core model pass alone never certifies a new provider
