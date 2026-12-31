## ADDED Requirements

### Requirement: World CLI is the agent operation surface

World SHALL expose runtime-neutral agent operations through `herdr-world` for
every user's agents on every supported harness. Agents SHALL discover targets
on World's snapshot. Mutations SHALL pass through `world.command` with history
and the same authority, ownership and observation rules as browser commands.

#### Scenario: Discover and inspect an agent

- **WHEN** an agent runs `herdr-world get agents` or `get agent TARGET`
- **THEN** the list uses World's published names, status, placement and runtime
  support, and inspection selects the published entity's facts through World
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

- **WHEN** an authorized agent uses `agent rm`, `agent restore` or `agent close`
- **THEN** World invokes the corresponding World lifecycle command and records
  its outcome, without closing a native tab or terminal around World
- **AND** Bin uses the browser Bin's retirement and restoration behavior,
  retaining the resident so Town can show the bus journey to Apartments
- **AND** several Bin targets produce Done / Not done per target, and the caller's
  own agent and agents with an open question are refused unless `--force`
- **AND** `--force` does not bypass connection, generation or authority checks

### Requirement: World facts share one query path

World SHALL expose one `herdr-world get` read path over its published object,
including every published collection, entity and fact within existing authority
and bounds. Thing-specific `ls` and `show` conveniences SHALL use that path.
Queries SHALL NOT derive facts in the CLI or require a new command per fact.

#### Scenario: Query collections and entities

- **WHEN** a caller uses `get agents`, `get agent builder`, `get rooms`,
  `get questions` or another published collection or entity selection
- **THEN** World returns the selected facts with their revision and qualified
  identities from the same object the browser views display
- **AND** a corresponding thing's `ls` or `show` returns the same selected facts
- **AND** an ambiguous name is refused with qualified candidates, never guessed

#### Scenario: Read a newly published fact

- **WHEN** World publishes another fact on an entity
- **THEN** the existing query path can read it without adding a fact-specific
  command or a second source of truth in the CLI

#### Scenario: Inspect output and offline facts

- **WHEN** a caller requests an agent's live output through the query path
- **THEN** World uses that selected agent's typed, qualified runtime read port
- **AND** a stale, offline or unsupported live read is explicitly refused
- **AND** published cached facts remain queryable with their freshness and
  authority; reading them does not make them actionable

### Requirement: Each World thing has its own actions

World SHALL group actions by the thing they act on, use `ls`, `show`, `rm` and
`restore` consistently where applicable, and offer further verbs only where
that thing affords them. `agent rm` SHALL soft-remove an agent to the Bin and
`agent restore` SHALL restore it; separate bin/unbin vocabulary SHALL NOT be
required. `room rm` SHALL remove a room, never an agent.

#### Scenario: Choose the thing and its action

- **WHEN** a caller sends to an agent or answers a question
- **THEN** it uses `agent send` or `question answer` respectively
- **AND** these actions use World commands with the existing authority checks
- **AND** unrelated things do not acquire those verbs merely for symmetry

#### Scenario: Remove means soft removal of the selected thing

- **WHEN** a caller uses `agent rm TARGET` and later `agent restore TARGET`
- **THEN** the agent follows World's Bin and restoration lifecycle with history
- **AND** it keeps its resident identity and Town's published bus transition
- **AND** `room rm` never substitutes for retiring an agent
- **AND** `agent close` remains an explicit lifecycle action rather than an
  alternative spelling for soft removal

### Requirement: Agent operations retain snapshot target identity

Every agent operation SHALL retain the selected entity's immutable connection
ID and observed runtime generation through resolution, admission and native
dispatch. World SHALL refuse unknown, ambiguous, stale, offline or unsupported
targets for live reads and actions explicitly and SHALL never retry on another
connection or generation. Snapshot queries SHALL retain published freshness
and authority for cached entities.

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

- **WHEN** `herdr-world agent rm` retires an agent through the World Bin command
- **THEN** the published Bin and Apartments membership, agent identity and
  placement agree in Town, Board, Desk and the CLI from one snapshot
- **AND** Town uses that change for its usual walk, bus ride and Apartments arrival
- **AND** restore is observed through the same World path by all four surfaces
