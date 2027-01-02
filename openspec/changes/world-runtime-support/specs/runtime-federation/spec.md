## ADDED Requirements

### Requirement: Runtime admission has four tests

A runtime SHALL keep agent sessions running or resumable without a viewer,
enumerate them with stable IDs, report their state externally, and expose units
that are agent sessions a person can visit. Hosts, agent relationships and work
sources SHALL remain separate concepts.

#### Scenario: Distinguish execution from hosting and work
- **WHEN** World assesses a sandbox, crew or workflow engine
- **THEN** a sandbox is a host, a crew links agents and a workflow engine supplies
  work; none becomes a runtime by that fact alone
- **AND** an agent server qualifies only when it passes all four tests; an
  in-process graph library or a transcript directory alone does not

#### Scenario: Agent with no state signal
- **WHEN** an admitted runtime can list an agent but has no reported state for it
- **THEN** the agent remains visible with state unknown; lack of a status report
  does not make Watch support invalid

### Requirement: Watch admission supplies eight bounded facts

Every runtime admitted at Watch SHALL supply the eight observation needs below.
World SHALL retain explicit incompleteness and SHALL NOT treat absence in a
partial, failed or stale listing as evidence that a desk ended.

#### Scenario: Admit a Watch provider
- **WHEN** World connects to an existing runtime
- **THEN** its observation supplies:
  1. Runtime kind, protocol/adapter version, runtime version or explicit unknown,
     and declared individual abilities.
  2. Source instance identity and restart/reset evidence, distinct from World's
     immutable connection ID and generation.
  3. A bounded desk listing with completeness, scope, limits and continuation or
     explicit truncation; hitting a limit never claims a complete empty source.
  4. Stable native desk IDs and room membership when the source owns rooms.
  5. Occupant identity separately from desk identity, including an explicit vacant
     or unconfirmed occupant and exact conversation ID when available.
  6. Source-reported state with provenance, or unknown.
  7. Change events with gap/reconnect repair, or a declared safe polling interval,
     with bounded concurrency and backoff through the injected scheduler.
  8. A human-readable label, with an explicit service fallback for an unnamed desk.

#### Scenario: Restart reuses a desk ID
- **WHEN** a source restarts or cannot prove continuity across reconnect
- **THEN** World retires prior control captures, advances the connection's
  generation and admits a fresh read before restoring authority
- **AND** the same native desk ID does not prove occupant or conversation continuity

### Requirement: Publish support as individual abilities

World SHALL publish Watch, Read, Talk and Drive support and the individual
abilities behind it in its single World object. Watch is useful support on its
own. Effective desk abilities SHALL be the runtime's abilities narrowed by the
desk, occupant, current authority and host resources; a level SHALL NOT grant an
undeclared ability.

#### Scenario: Four support bands
- **WHEN** World publishes a runtime's support
- **THEN** Watch means visibility in Town, Board and Desk; Read adds screen,
  conversation or both; Talk groups message send, exact-question answer and
  interrupt; Drive groups agent start/stop, live typing and resize, with move and
  rename optional and separately declared
- **AND** it publishes the supported bands, the highest available band as a level,
  and present/missing abilities with reasons; a higher band never promises every
  ability in it or the lower bands
- **AND** connections, CLI, Town, Board, Desk, Chat and Needs you display the same
  level and effective abilities plainly, including watch-only and stale reasons

#### Scenario: Runtime can drive but this desk cannot
- **WHEN** a runtime supports typing but the desk has no terminal, or its current
  occupant cannot safely accept input
- **THEN** typing is unavailable for that desk with a reason, while supported
  reading or messaging remains available
- **AND** no view guesses permission from runtime kind or synthesizes a control

### Requirement: State is reported once in World's language

World SHALL publish state from authoritative structured reports. Existing native status remains authoritative;
OSC 7501 is the common terminal status language where no native state exists.
World SHALL NOT infer state from screen text, silence, titles or process activity.

#### Scenario: Existing status compatibility until the coordinated migration
- **WHEN** the tmux provider joins World before the separate seven-state migration
- **THEN** Herdr and herdr-core SHALL retain their existing five-state publication
  and error-to-blocked mapping; tmux SHALL retain its distinct reported error
  internally while using that existing publication
- **AND** the later migration SHALL publish working, needs you, done, idle, error,
  away or unknown, with its own delivered consumer changes

#### Scenario: Reported states and no signal
- **WHEN** a provider translates a current source observation
- **THEN** it uses the source mapping in this change's design state table, with
  blocked requiring attention, error remaining distinct, and unknown for an
  absent or unrecognised report
- **AND** a native status wins over a conflicting OSC report for the same occupant;
  structured harness evidence supplements missing state without overriding it
- **AND** OSC messages are display text, never instructions or question identity

#### Scenario: Unloaded differs from unreachable
- **WHEN** a reachable source explicitly reports a resumable session as unloaded
- **THEN** World can show away, with the source evidence
- **BUT** loss of the source connection makes retained state unknown and controls
  unavailable; it never proves away, done or error

#### Scenario: Terminal status is cleared
- **WHEN** OSC 7501 clears a record or its documented lifetime ends
- **THEN** that record no longer supplies state; done/error survive only for their
  protocol lifetime, and absence of another authoritative signal becomes unknown
- **AND** a child status record is not a new desk or a conversation identifier

### Requirement: One conversation has one owning desk

World SHALL coalesce sources only on an exact conversation ID in its owning
source identity namespace. The terminal runtime holding the agent process SHALL
own the desk; other sources add facts without becoming alternate control routes.
Folder, title, PID, model and text similarity SHALL NOT establish conversation
equality.

#### Scenario: Terminal and harness server report one conversation
- **WHEN** both report the same exact, namespace-qualified conversation ID
- **THEN** World publishes one desk owned by the terminal runtime, with supplemental
  harness facts and their provenance, and one entry in counts and Needs you
- **AND** mismatched IDs, unknown IDs or ambiguous multiple process owners stay
  unmerged or explicitly unresolved and grant no new control authority

#### Scenario: tmux inside Herdr
- **WHEN** a Herdr terminal runs a tmux client and an inner tmux pane holds the
  agent process with verified exact conversation evidence
- **THEN** tmux owns that agent's desk; the outer Herdr terminal remains a plain
  terminal linking to it, without duplicate agent counts or questions
- **AND** the outer terminal retains Herdr's own plain-terminal controls, Files
  and Changes; opening it stays on that Herdr terminal
- **AND** an open question asked through Herdr stays on its original qualified
  Herdr seat and remains answerable there, even if tmux becomes unavailable;
  its placement suppresses duplicate blocked attention on the linked inner pane
- **AND** without exact conversation evidence World does not guess a merge; nesting
  does not authorize relaying agent controls through the outer terminal

### Requirement: Every runtime control is qualified and settles conservatively

Every control SHALL capture connection ID, runtime generation, desk and expected
occupant, and revalidate them immediately before sending. It SHALL end as done,
refused or uncertain. World SHALL NOT repeat an uncertain control. Runtime
acknowledgement, observed effect and agent consumption SHALL remain distinct facts.

#### Scenario: Occupant changes while a command waits
- **WHEN** any captured connection, generation, desk or occupant is no longer current
  after admission or an asynchronous preparation step
- **THEN** dispatch refuses without sending, even if another connection or desk is
  available; each live-input batch receives the same final check

#### Scenario: Start a new agent
- **WHEN** the control creates a desk rather than targeting an occupied one
- **THEN** it names an explicit creation target in that connection/generation and
  parent room, with expected vacant occupant; a successful observation binds the
  returned native desk and occupant, never a focused or default terminal

#### Scenario: Lost reply after dispatch
- **WHEN** World cannot determine whether the runtime accepted or applied a control
- **THEN** the outcome is uncertain, never an automatic retry or failover
- **AND** read-only reconciliation can establish the outcome; a new deliberate
  user action is a separate intent and repeats all authority checks

#### Scenario: Done or refused
- **WHEN** the runtime positively refuses before effect or authoritative evidence
  establishes the operation's declared completion condition
- **THEN** World records refused with its reason or done with its evidence;
  a transport write alone proves neither completion nor that an agent read it
- **AND** runtime writes publish only from the next admitted observation satisfying
  the existing acknowledgement/epoch fence; World-owned commits observe themselves

#### Scenario: Answer exactly one question
- **WHEN** a person answers an open question
- **THEN** World also captures and rechecks that question's exact identity and
  open revision; a replaced or closed question refuses without sending
- **AND** a message can be sent without evidence it was read; World reports agent
  consumption only if the source supplies separate exact-message evidence

### Requirement: Connection never manages runtime lifetime

Discovery, connection, reconnection and disconnection SHALL observe or connect
only, without installing, starting or stopping a runtime. Missing or stale hosts
SHALL stay unavailable. Explicit agent lifecycle controls SHALL remain distinct
from runtime server lifecycle and use only the exact captured owner.

#### Scenario: Discovery finds a stopped runtime
- **WHEN** an endpoint is absent or a vendor client would autostart its server
- **THEN** World reports unavailable or refuses that connection path; it does not
  invoke the autostarting path, install a runtime or choose a sibling
- **AND** any separately authorized installer remains outside discovery and retry

#### Scenario: Disconnect a runtime with running agents
- **WHEN** a person disconnects its World profile
- **THEN** World releases its own transports and observations only, and the runtime
  and its agents keep their source-owned lifetime

### Requirement: Harness identity is registry data

Runtime adapters SHALL obtain harness identity and abilities from World's harness
registry. The runtime contract SHALL require no particular harness. Unknown
harnesses SHALL remain visible with unconfirmed abilities; source examples SHALL
NOT become shared-code name checks.

#### Scenario: Runtime reports an unfamiliar harness
- **WHEN** an otherwise valid desk has a harness missing from the registry
- **THEN** World shows its reported identity and state, declaring unsupported
  conversation or launch abilities explicitly rather than hiding the desk


### Requirement: tmux is opt-in and read-only

World SHALL discover only existing tmux servers, locally and through the saved
host's OpenSSH route. A newly found tmux connection SHALL remain disabled until
the person switches it on. The enabled flag SHALL use the existing saved
connection file without migrating Herdr or herdr-core profiles.

#### Scenario: Discover and enable
- **WHEN** discovery finds a running tmux server
- **THEN** Connections says tmux found, reads no pane screens and offers Switch on
- **AND** enabling publishes sessions as rooms, panes as desks and registry-recognised programs as agents; shells remain terminals
- **AND** disabling or disconnecting releases only World's readers, leaving the server and programs running

#### Scenario: Watch without changing another viewer
- **WHEN** a person reads a tmux desk while another viewer is attached at another size
- **THEN** World's control observer uses read-only, ignore-size and no-output flags where supported, with two-second scheduled repair or fallback
- **AND** bounded capture-pane output uses no viewer attachment and cannot claim a size, type, rename, resize, move, start or stop
- **AND** the desk says Watching only; unsupported controls, Chat and host Files are absent

#### Scenario: Reused pane or changed foreground
- **WHEN** the server restarts, or the foreground process at a stable pane changes
- **THEN** the server incarnation retires the old generation, or the captured occupant refuses the read
- **AND** screen reads verify the instance and foreground group leader before and after capture; unverified foregrounds have no screen ability
- **AND** absent or unsupported OSC 7501 state remains unknown with its source reason; the screen never supplies agent state
