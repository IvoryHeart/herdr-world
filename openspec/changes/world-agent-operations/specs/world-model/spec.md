## ADDED Requirements

### Requirement: World CLI is the agent operation surface

World SHALL expose runtime-neutral agent operations through `herdr-world` for
every user's agents on every supported harness. Agents SHALL discover targets
on World's snapshot. Mutations SHALL pass through `world.command` with history
and the same authority, ownership and observation rules as browser commands.

#### Scenario: Discover and inspect an agent

- **WHEN** an agent runs `herdr-world agent ls` or `agent show TARGET`
- **THEN** the list uses World's published names, status, placement and runtime
  support, and inspection selects the published entity's facts through World
- **AND** the reply identifies its source and, where runtime-backed, connection
  ID and runtime generation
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

- **WHEN** an authorized agent uses `agent start`, `agent move` or `agent set TARGET name NAME`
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
- **AND** any verified agent may remove any agent, including itself or one with
  an open question, without owner approval, a special role or a force override
- **AND** questions and residents remain recoverable; batch targets produce
  Done / Not done per target without bypassing qualification checks

### Requirement: World facts share one query path

World SHALL expose one query path over every published collection, entity and
fact within authority and bounds. Kind-first `ls`, `show` and property `get`
SHALL use that path.
Queries SHALL NOT derive facts in the CLI or require a new command per fact.

#### Scenario: Query collections and entities

- **WHEN** a caller uses `agent ls`, `agent show builder`, `room ls`,
  `question ls` or another published kind selection
- **THEN** World returns the selected facts with their revision and qualified
  identities from the same object the browser views display
- **AND** `agent get builder questions` selects the same question references
  as that agent's inspection, without another reader
- **AND** an ambiguous name is refused with qualified candidates, never guessed

#### Scenario: Read a newly published fact

- **WHEN** World publishes another fact on an entity
- **THEN** the existing query path can read it without adding a fact-specific
  command or a second source of truth in the CLI

#### Scenario: Inspect output and offline facts

- **WHEN** a caller requests a pane's live output through `pane get PANE output`
- **THEN** World uses that selected pane's typed, qualified runtime read port
- **AND** a stale, offline or unsupported live read is explicitly refused
- **AND** published cached facts remain queryable with their freshness and
  authority; reading them does not make them actionable

### Requirement: Each World thing has its own actions

World SHALL group actions by the thing they act on, use `ls`, `show`, `rm` and
`restore`, property `get` and property `set` consistently where applicable,
and offer further verbs only where that thing affords them. `agent rm` SHALL soft-remove an agent to the Bin and
`agent restore` SHALL restore it; separate bin/unbin vocabulary SHALL NOT be
required. `room rm` SHALL remove only an empty room, never an agent.

#### Scenario: Choose the thing and its action

- **WHEN** a caller sends to an agent or answers a question
- **THEN** it uses `agent send` or `question answer` respectively
- **AND** these actions use World commands with the existing authority checks
- **AND** unrelated things do not acquire those verbs merely for symmetry

#### Scenario: Remove means soft removal of the selected thing

- **WHEN** a caller uses `agent rm TARGET` and later `agent restore TARGET`
- **THEN** the agent follows World's Bin and restoration lifecycle with history
- **AND** it keeps its resident identity and Town's published bus transition
- **AND** `room rm` refuses a nonempty room with its occupants and no effects;
  callers must move occupants explicitly before removing the room
- **AND** `agent close` remains an explicit lifecycle action rather than an
  alternative spelling for soft removal

### Requirement: Agent operations retain snapshot target identity

Every runtime-backed operation SHALL retain immutable connection ID, observed
generation and entity ID through resolution, admission and dispatch. Agents
without panes SHALL retain their real source binding, not an invented runtime.
World SHALL refuse unknown, ambiguous, stale, offline or unsupported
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

- **WHEN** `herdr-world agent set TARGET name NAME` succeeds and World observes the new name
- **THEN** Town, Board, Desk and the CLI display the same published name from
  one snapshot revision and history identifies the accepted rename and caller
- **AND** a read started before the acknowledgement cannot restore the old name

#### Scenario: Bin through the CLI

- **WHEN** `herdr-world agent rm` retires an agent through the World Bin command
- **THEN** the published Bin and Apartments membership, agent identity and
  placement agree in Town, Board, Desk and the CLI from one snapshot
- **AND** Town uses that change for its usual walk, bus ride and Apartments arrival
- **AND** restore is observed through the same World path by all four surfaces

### Requirement: Agents and panes are distinct World things

World SHALL distinguish a work agent's stable identity and source from its
optional pane placement. A pane SHALL represent a terminal independently of
an agent. Terminal operations SHALL target panes; work operations SHALL target
agents and use only their source's declared capabilities.

#### Scenario: Empty pane and agents without panes

- **WHEN** World publishes an empty terminal, a headless run and a foreign actor
- **THEN** the terminal is a pane without an agent, and the other two are agents
  without fabricated pane identities
- **AND** each can be queried with its real source, placement and capabilities
- **AND** an unavailable action refuses explicitly, without terminal fallback

#### Scenario: Close a pane occupied by an agent

- **WHEN** an admitted `pane close PANE` affects an agent's terminal
- **THEN** World reconciles the occupant through its agent lifecycle with history
- **AND** `agent close` means ending work, not a raw terminal close alias
- **AND** neither makes a resident disappear outside World's lifecycle

### Requirement: Published kinds share a discoverable command grammar

World SHALL expose `<kind> <verb> [target] [arguments]` with the kind stated once.
Kinds, afforded actions, properties and argument schemas SHALL come from World.
Sources SHALL be fields, not command families. Property reads and writes SHALL
use generic `get` and `set`; new published elements SHALL use this same grammar.

#### Scenario: A kind or property is added to World

- **WHEN** World publishes a new kind, property or declared action
- **THEN** the same query/property grammar, help and completion can expose it
  without a feature-specific parser, noun or property flag
- **AND** setting a read-only or invalid property refuses without effects
- **AND** renaming uses `agent set TARGET name NAME` and colour uses the same
  `set` form, rather than separate feature switches

#### Scenario: No passthrough or competing vocabulary

- **WHEN** a caller requests shell exec, arbitrary RPC, `@me`, a `memory` noun,
  a source-named command family or repeated target kind
- **THEN** grammar validation rejects it before dispatch
- **AND** files used for memory remain files and source names remain fields

### Requirement: Command authority comes from the channel

World SHALL derive and record caller identity from verified channel evidence.
A signed-in owner device SHALL authorize owner-only actions. Terminal requests
SHALL be stamped with verified pane/process evidence or marked unverified;
caller-supplied identity fields SHALL NOT confer authority.

#### Scenario: Agent claims to be the owner

- **WHEN** a terminal request supplies `from`, an owner name, role or pane locator
  without the corresponding verified channel evidence
- **THEN** World does not promote its authority; identity claims cannot authorize
  an owner-only action
- **AND** an unverifiable caller is marked unverified, including pane-less callers

#### Scenario: The terminal requests an owner-only action

- **WHEN** a verified agent requests an owner-only action from the CLI
- **THEN** World requires approval on a signed-in owner device before any effect
- **AND** approval is bound to the exact command and qualified target; a changed
  target invalidates it
- **AND** the same action from a signed-in owner palette uses that device's authority

### Requirement: One breaking command release

World SHALL keep the executable name `herdr-world` behind one command-name
constant until renamed. Redesigned grammar, names and exit codes SHALL ship in
one breaking release with help, skills and consumers migrated together, while
preserving stored entities, questions, answers and history.

#### Scenario: Replace older command shapes

- **WHEN** the redesigned commands are released
- **THEN** the release documents migrations from ask commands, root get queries,
  read/bin/unbin/rename and feature-specific property forms to kind-first commands
- **AND** competing legacy grammars are not retained as permanent interfaces
- **AND** changing the executable constant updates generated usage and skill text

#### Scenario: Consistent machine-readable outcomes

- **WHEN** the service returns a command outcome
- **THEN** CLI exit codes are 0 success, 1 internal failure, 2 invalid input,
  3 not found, 4 ambiguous/conflicting/stale target, 5 authority or pending approval,
  6 unsupported, 7 unavailable/offline, 8 deadline, 9 uncertain, 10 partial batch
- **AND** structured responses retain the specific reason and revision so the
  palette and CLI distinguish pending approval, refusal and uncertain effects
