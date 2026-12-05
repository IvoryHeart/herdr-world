# world-model Specification

## Purpose

World is one object: the service derives it once from the sources of record, every
view and the CLI only display it, and every change goes back through World to the
fact's source of record.

## Requirements

### Requirement: Sources of record

World SHALL derive every fact it shows from a named source of record: the runtimes
(Herdr TUI and herdr-core), git and forges, harness files, deployments, integrations
and the Vault, World's own stores, and other files World reads. Each fact SHALL have
exactly one source of record. When a fact has a World record and a runtime mirror,
the World record SHALL be the source of record and World SHALL write the mirror.

#### Scenario: A source and World disagree
- **WHEN** World's value for a runtime-owned fact differs from what the runtime holds
- **THEN** the next observation replaces World's value with the runtime's

#### Scenario: A mirror differs from its record
- **WHEN** a runtime metadata token that mirrors a World record differs from that record
- **THEN** World's record stays authoritative and World rewrites the mirror

### Requirement: One World object derived on the service

The World service SHALL derive one World object from the sources of record, with one
revision that rises whenever a derived fact changes. Views, the CLI, Ranger and
notifications SHALL read facts from that object. Rules that turn sources into facts
(names, colours, looks, grouping, status, attention, counts, relations, interest,
pins) SHALL run once, on the service.

#### Scenario: The CLI and a view show the same agent
- **WHEN** the CLI lists an agent that Town also shows
- **THEN** both show the same name, colour, group, status and pin from one revision

#### Scenario: Runtimes regroup
- **WHEN** the "Group runtimes" setting changes, or a host joins, drops or reconnects
- **THEN** one revision carries the setting with both levels: the hosts (machines) and,
  within each, Town's buildings, with their members, order and labels, and the view
  of each shared endpoint that Town shows
- **AND** Desk, Board, Spaces, the hosts control and its filter, and `herdr-world ls`
  list and count the published hosts under their labels, and Town draws the published
  buildings
- **AND** only the explicit setting change leaves a history entry, recorded before the
  setting is written

#### Scenario: A host is a machine
- **WHEN** one machine runs a Herdr TUI and a herdr-core and a second machine runs one
  runtime
- **THEN** every view and `herdr-world ls` shows 2 hosts under either setting
- **AND** Town draws 2 buildings under "One per machine" and 3 under "One per runtime"

#### Scenario: Agents, terminals and desks are named once
- **WHEN** the service reads a runtime's panes and tabs, from either runtime and for
  any harness
- **THEN** each agent is named by the name World stored for it, else, when it is its
  tab's only agent, by the name a person gave that tab (the Herdr tab label or the
  herdr-core app tab name), else by the name its runtime gave it (Herdr's agent list
  or herdr-core's terminal name), else by its harness, else "Agent"; a harness thread
  title is never its name
- **AND** a tab's default title is not a name a person gave it: blank, a bare number,
  "Tab" and a number, its agent's harness, or a title World derived for it (a
  herdr-core folder room's desk, titled after its room); a tab a person named like its
  room still names its agent
- **AND** a name stored through a World rename always wins, even one equal to the
  agent's harness
- **AND** each plain terminal is named by its runtime label, else by its pane ID
- **AND** each tab (a Town desk) is named by the name of its only agent when a person,
  World or the runtime gave it one, else by its runtime label, else by its number
- **AND** `world.snapshot` carries each name under the revision, nothing stores it, and
  Town, Desk, Board, Spaces, the Inspector, Needs you, Code, Memory and
  `herdr-world ls` show it

#### Scenario: A desk a person named names its agent
- **WHEN** a Claude agent with no name of its own sits alone in a Herdr tab a person
  named "Designer"
- **THEN** `world.snapshot` names the agent and its desk "Designer", not "claude", and
  the agent window heading, Town, Board, Spaces and `herdr-world ls` show "Designer"
- **AND** an agent alone in a tab titled only "3" or "claude" keeps the name its
  runtime gave it, else its harness

#### Scenario: Rooms, terminals and hosts are described once
- **WHEN** the service reads a host's rooms and terminals
- **THEN** `world.snapshot` carries each room's name, each terminal's title, task
  summary (only for the session that wrote it) and labels, and what World may do on
  the host: ready, reconnecting or offline, why a herdr-core host is view-only, and
  the actions each kind of node allows
- **AND** Town, Desk, Board, Spaces, the Inspector and `herdr-world ls` show those
  facts and derive none; a browser keeps only which host it focuses and whether its
  own link to a host is down
- **AND** when a host goes down, one revision shows it offline in every view and the
  CLI, keeping its last rooms and titles

### Requirement: Views display World

A view SHALL NOT keep its own copy of World state, SHALL NOT derive a World fact in its
own code, and SHALL NOT store a World fact in browser storage or the page address.
Each browser SHALL hold one replica of the World object, shared by its views, and SHALL
adopt a World object only when its revision is newer than the one it holds.
Presentation that no other view, browser or the CLI needs to agree on (camera, zoom,
selection, open windows, drafts, per-view themes) MAY stay in the browser.

#### Scenario: A late reply arrives
- **WHEN** a browser receives a World object older than the one it holds
- **THEN** it keeps the newer one and no view goes back

#### Scenario: Two views in one browser
- **WHEN** Town and Board are open in one browser
- **THEN** they read one replica and show the same value for every fact

### Requirement: Every change goes through a World command

A change made in any view, the CLI, Ranger or an agent SHALL be a World command
addressed by entity ID, carrying the value the caller saw. World SHALL check the
command, record it, and then commit it to its own store or send it to the runtime on
the entity's own connection ID and runtime generation, never another connection. A
view SHALL NOT write to a runtime or a store around World. Terminal input and output
are not facts and stay on the qualified terminal relay.

#### Scenario: A rename from Board
- **WHEN** the user renames a room in Board
- **THEN** Board sends a World rename command, World sends it to that room's runtime,
  and Town, Desk, Spaces and the CLI show the new name after World observes it

#### Scenario: The runtime generation changed
- **WHEN** a command names a runtime generation that is no longer current
- **THEN** World refuses it and sends nothing

#### Scenario: An agent launch from any view
- **WHEN** the user starts an agent from the launcher in a Herdr room or a herdr-core room
- **THEN** the view sends one World launch on that room's connection and generation,
  World runs it on that host's own runtime, and History lists the launch and its outcome

#### Scenario: A host action from any view
- **WHEN** the user closes a room or tab, splits, moves or resizes a pane, or changes a
  host's worktrees, Git, files or settings from any view
- **THEN** the view sends one World action on that host's connection and the runtime
  generation it showed, World runs it on that host's own runtime, History lists the
  action and its outcome, and every view and the CLI show what it changed
- **AND** the same runtime call sent by the browser directly is refused
- **AND** World refuses an action that names no target room, tab, pane or path, so
  the runtime never picks its own focused one

### Requirement: Observation decides World's value

For a runtime-owned fact, a command acknowledgement SHALL NOT change World's value.
World SHALL take the value from the first observation that started after the
acknowledgement. World SHALL apply an observation only if it started after the newest
observation already applied for that host and since the host's last command result,
source event or reconnection. For a World-owned fact, the store commit SHALL be the
observation.

#### Scenario: A slow read after a rename
- **WHEN** a read that started before a rename finishes after the rename was acknowledged
- **THEN** World discards that read and the old name never returns

#### Scenario: The source changes after a command
- **WHEN** someone renames the tab in the runtime after a World rename was acknowledged
- **THEN** every view ends on the runtime's newest name

### Requirement: Agent names go both ways

A rename command SHALL make an agent's name World-owned and SHALL mirror it to the
runtime's own name for its seat: the Herdr tab label when that tab seats only this
agent, or the herdr-core `where` caption. Renaming a tab that seats exactly one
agent SHALL rename that agent. A runtime name that changes after World last saw it
agree SHALL be a rename made in the runtime: the record SHALL follow it, and history
SHALL record it with the runtime as its actor.

#### Scenario: Renamed in World
- **WHEN** the user renames an agent, or the tab it alone sits in, in any view
- **THEN** World stores the name, every view and the CLI show it, and World renames
  that agent's seat on its own runtime connection

#### Scenario: Renamed in Herdr
- **WHEN** someone renames that agent's tab in Herdr afterwards
- **THEN** the agent takes Herdr's name in every view and the CLI, and history names
  Herdr as the actor

### Requirement: Only a rename command writes a runtime name

World SHALL write a runtime name only for an accepted rename command. Connecting,
reading, previews and migrations SHALL write none.

#### Scenario: Reading writes nothing
- **WHEN** World connects to a runtime, reads it, or previews or migrates its data
- **THEN** it writes no runtime name

#### Scenario: An automatic tab name is a rename command
- **WHEN** the agent tab auto-rename names a tab after its agent's title
- **THEN** World sends it as a rename command recorded in its history
- **AND** refuses it, writing nothing, when a person named that tab in World

### Requirement: One agent status

The service SHALL map each runtime's status word to one of five states once per
read and publish it on every pane. An agent on a host World can no longer read
SHALL be `unknown`. Every list SHALL order agents blocked, done, working, idle,
unknown, and a room or tab SHALL show its most urgent agent. No view SHALL map a
runtime word or rank statuses itself.

#### Scenario: Status in every view
- **WHEN** a runtime reports a status in its own word, in any case
- **THEN** Town, Desk, Board, Spaces and the CLI show the same state for that agent

#### Scenario: A host goes stale
- **WHEN** World can no longer read a host
- **THEN** its cached agents show `unknown` in every view and the CLI until it answers

### Requirement: One needs-you set

The service SHALL derive one "needs you" set per publication and publish it
with its count: every open question, oldest first, each on the pane it was
asked from while that pane's occupant and generation still match, otherwise
unplaced; then every blocked agent on a live host. Desk, Board, Town, the
Needs you list, the other-hosts list and the CLI SHALL show this set and its
count; no view SHALL decide who needs you or count it itself.

#### Scenario: A question and a blocked agent
- **WHEN** an agent asks a question and another agent is blocked
- **THEN** every view and the CLI count both and place the question on its agent

#### Scenario: The asking host goes offline or restarts
- **WHEN** the host a question was asked from goes offline or returns with a new generation
- **THEN** the question stays in the set, unplaced, and that host's blocked agents leave it until it answers

### Requirement: One reception order and one finished set

The service SHALL publish when each blocked agent started waiting and one set
of finished, unreviewed agents, oldest finish first. Where the agent's runtime
reports no activity time, the agent waits from the first service read that
showed it blocked. Town and Board SHALL rank reception by this order and show
this set, and the CLI SHALL list the same ordered queue and mark these agents;
no view SHALL keep its own waiting times or record of who finished.

#### Scenario: Two browsers and a reload
- **WHEN** two agents block one after the other and a third finishes its turn
- **THEN** every browser, a reloaded one and the CLI show the same queue order and the same finished agent

#### Scenario: Which agents are finished
- **WHEN** an agent on a live host is reported done by its runtime, or is idle after a turn World saw end
- **THEN** World publishes it finished until its current stop is marked reviewed or it works again

#### Scenario: A finish is reviewed
- **WHEN** Desk marks the finished agent's current stop reviewed
- **THEN** World republishes and every view and the CLI show the agent quiet

#### Scenario: A herdr-core finish is reviewed
- **WHEN** a herdr-core agent, which has no Desk stop, finishes and is marked reviewed by the stop World published with it
- **THEN** World accepts the mark only for that occupant at that connection generation, not busy since, while the host is ready at that generation now, and every view and the CLI show the agent quiet; a stop from an earlier finish, an offline host or a changed generation is refused, and a report shown for an earlier finish marks nothing

#### Scenario: A herdr-core agent waits
- **WHEN** a herdr-core agent blocks and a browser opens later or reloads
- **THEN** it shows the waiting time World published, not its own clock

### Requirement: One pin per tab and room

Each tab and room SHALL have one pin, published by World. A herdr-core tab's pin
SHALL be its runtime's own pin label; a Herdr TUI tab's pin and every room's pin
SHALL be World's own. Every view and the CLI SHALL show this pin and change it only
through a World command. Pins a browser kept before SHALL be sent through World
once and removed only after World accepts them. The Bin SHALL decide whether a tab
keeps its last agent from World's pin, not from the view.

#### Scenario: Pin a tab in one view
- **WHEN** a tab is pinned in Desk, Board, Town or Spaces
- **THEN** every view and `herdr-world ls --json` show it pinned from the next revision

#### Scenario: A browser's old pins
- **WHEN** a browser still holds tab or room pins from before World held them
- **THEN** World pins them once and the browser's keys are removed; a refused pin keeps its key

### Requirement: Pending, refused and uncertain commands

Between a command and its observation, the browser that sent it SHALL show the
requested value, marked pending, in every view of that browser.

#### Scenario: Pending command observation and recovery

- **WHEN** a browser sends a World command
- **THEN** A stored or observed
  outcome SHALL travel in the World revision that carries its value, and the browser
  SHALL keep the pending value until its replica has that revision, so the old value
  never shows in between. World SHALL list
  commands in progress so other clients can mark the entity as changing. A refused or
  failed command SHALL show World's value again at once, with the reason where the user
  acted. A command whose acknowledgement was lost SHALL be uncertain until the first
  observation after reconnection decides it. A change that needs several source steps
  SHALL be a durable job whose state is part of the World object, so a reload or a
  service restart loses nothing.

#### Scenario: Refusal
- **WHEN** World or the runtime refuses a command
- **THEN** the pending value disappears and every view shows World's value

#### Scenario: Observed before the browser has it
- **WHEN** World observes a rename the browser asked for, and the revision carrying it
  has not yet reached that browser
- **THEN** that browser keeps showing the requested name, marked pending, and drops
  the mark when the revision arrives; it never shows the old name in between

#### Scenario: Reload during a move
- **WHEN** the browser reloads while a multi-step move is running
- **THEN** the move's state is read from the World object and the move continues or
  reports its result

### Requirement: Offline hosts

A host that stops answering SHALL be stale: its part of the World object stays visible,
marked stale and non-actionable. Commands on its runtime-owned facts SHALL be refused
and SHALL NOT be queued. Commands on World-owned facts about its entities SHALL be
accepted, and their runtime mirrors written when the host is back. On reconnection,
World SHALL observe the host before any of its commands count as settled.

#### Scenario: Rename while offline
- **WHEN** the user renames a tab on an offline host
- **THEN** World refuses with "host offline" and nothing is sent later

#### Scenario: Colour while offline
- **WHEN** the user changes the colour of an agent on an offline host
- **THEN** World stores it and every view shows it

### Requirement: History and undo

Every accepted command SHALL be a history entry with its actor, time, entity, field,
before and after values and final state, readable by the CLI and the views alike.
Undo SHALL be a new command that restores the before value and SHALL be refused when
the fact changed since. Undo SHALL cover World-owned facts and reversible runtime
facts (name, order, placement); destructive runtime changes SHALL appear in history
without undo.

#### Scenario: Undo a Town change from the CLI
- **WHEN** the user changes an agent's colour in Town and runs `herdr-world undo` for that change
- **THEN** the colour goes back in every view and the undo is itself in history

#### Scenario: Undo after a later change
- **WHEN** the fact changed again after the change being undone
- **THEN** World refuses the undo and says to undo the later change first

### Requirement: History panel

Settings → This World → History SHALL list World's history entries with Undo
through World. History SHALL NOT be trimmed automatically; it SHALL be cleared only
when the user chooses, in this panel.

#### Scenario: Undo from the History panel
- **WHEN** the user opens Settings → This World → History and clicks Undo on a change
- **THEN** the panel lists the same entries as `herdr-world history`, the change goes
  back through World in every view, and a second Undo is refused with its reason

#### Scenario: The user clears old history
- **WHEN** the user clears history older than a week in the History panel
- **THEN** World removes only the settled entries older than a week, and no view changes

### Requirement: Cross-view consistency check

Each fact moved onto the World path SHALL be covered by a test that derives one World
object and checks that Town, Desk, Board, Spaces and the CLI show the same value for
it.

#### Scenario: A view derives a moved fact again
- **WHEN** a change makes one view compute a moved fact in its own code and disagree
- **THEN** the cross-view test fails
