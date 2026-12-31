## ADDED Requirements

### Requirement: World CLI is the agent operation surface

World SHALL expose runtime-neutral agent operations through `herdr-world` for
every user's agents on every supported harness. Agents SHALL discover targets
on World's snapshot. Mutations SHALL pass through `world.command` with history
and the same authority, ownership and observation rules as browser commands.

#### Scenario: Discover and inspect an agent

- **WHEN** an agent runs `herdr-world agent ls` or `agent read TARGET`
- **THEN** the list uses World's published names, status, placement and runtime
  support, and read obtains output for the selected snapshot entity through World
- **AND** the reply identifies the target's connection ID and runtime generation
- **AND** neither operation requires a runtime CLI or a browser-local state copy

#### Scenario: Steer and wait

- **WHEN** an authorized agent uses `agent send TARGET TEXT` or
  `agent wait TARGET`
- **THEN** World sends through its command path or awaits the target's declared
  status/output condition on that target's own runtime connection and generation
- **AND** a wait ends on completion, timeout or target retirement without a
  client sleep/poll loop
- **AND** an uncertain send is reported without automatically sending it again

#### Scenario: Start and arrange

- **WHEN** an authorized agent uses `agent start`, `agent move` or `agent rename`
- **THEN** World checks the selected source and destination identities from its
  snapshot and records each accepted mutation and its outcome in history
- **AND** a launch records caller-parent grouping through the existing World path
- **AND** the CLI reports unsupported operations before causing a partial effect

#### Scenario: Retire and restore

- **WHEN** an authorized agent uses `agent bin`, `agent unbin` or `agent close`
- **THEN** World invokes the corresponding World lifecycle command and records
  its outcome, without closing a native tab or terminal around World
- **AND** Bin uses the browser Bin's retirement and restoration behavior,
  retaining the resident so Town can show the bus journey to Apartments
- **AND** several Bin targets produce Done / Not done per target, and the caller's
  own agent and agents with an open question are refused unless `--force`
- **AND** `--force` does not bypass connection, generation or authority checks

### Requirement: Agent operations retain snapshot target identity

Every agent operation SHALL retain the selected entity's immutable connection
ID and observed runtime generation through resolution, admission and native
dispatch. World SHALL refuse unknown, ambiguous, stale, offline or unsupported
targets explicitly and SHALL never retry on another connection or generation.

#### Scenario: Two connections reuse a native address

- **WHEN** a short target matches agents on two connections
- **THEN** World refuses it with the qualified candidates and sends nothing
- **AND** choosing a qualified candidate acts only on that connection

#### Scenario: Generation changes while a request is in flight

- **WHEN** a selected runtime reconnects before dispatch or while a read or wait
  is pending
- **THEN** World refuses or retires that operation and does not admit its old
  result as evidence for the new generation
- **AND** it does not silently resolve the old request against a new occupant

### Requirement: CLI agent mutations agree across World views

An agent mutation through the CLI SHALL publish its resulting World facts
under the same revision used by Town, Board, Desk and the CLI. Runtime
acknowledgements SHALL NOT substitute for a qualifying observation; World-owned
facts SHALL publish from their store commit. Accepted mutations and outcomes
SHALL retain the CLI caller in World's existing history.

#### Scenario: Rename through the CLI

- **WHEN** `herdr-world agent rename` succeeds and World observes the new name
- **THEN** Town, Board, Desk and the CLI display the same published name from
  one snapshot revision and history identifies the accepted rename and caller
- **AND** a read started before the acknowledgement cannot restore the old name

#### Scenario: Bin through the CLI

- **WHEN** `herdr-world agent bin` retires an agent through the World Bin command
- **THEN** the published Bin and Apartments membership, agent identity and
  placement agree in Town, Board, Desk and the CLI from one snapshot
- **AND** Town uses that change for its usual walk, bus ride and Apartments arrival
- **AND** unbin is observed through the same World path by all four surfaces
