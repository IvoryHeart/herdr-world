## ADDED Requirements

### Requirement: Addresses for every thing

Every CLI command that acts on a thing SHALL take its address, and `ls` SHALL
print it. Agents SHALL print as their agent URI. Input SHALL also accept `me`,
a name that exactly one thing has, and typed prefixes (`desk:`, `room:`,
`project:`, `crew:`, `q-`, `c-`, `pane:`, `tab:`, `workspace:`). World SHALL
refuse a name that several things share and list the candidates.

#### Scenario: Ambiguous name

- **WHEN** a caller names an agent by a name two agents share, on the same or different connections
- **THEN** World SHALL refuse with exit 3 and list each candidate's address, without choosing one

#### Scenario: Incomplete listing

- **WHEN** a name matches one agent but a connection that could hold another match cannot be observed
- **THEN** World SHALL refuse with an incomplete-inventory reason rather than treat the name as unique

### Requirement: One reply shape with an uncertain exit

Every command SHALL use the shared JSON envelope with `--json` and the shared
exit codes: 0 done, 1 unavailable with nothing done, 2 usage, 3 refused,
5 timed out, 6 recorded but not delivered, and 7 uncertain. Exit 7 SHALL mean
the effect may have happened; the reply SHALL carry `outcome: "uncertain"` and
the attempt ID, and World SHALL NOT repeat the effect by itself.

#### Scenario: Send reply lost

- **WHEN** an `agent send` may have reached the runtime but its acknowledgement is lost
- **THEN** the CLI SHALL exit 7 with the attempt ID, and `show` on that ID SHALL report what World later observed

#### Scenario: Nothing happened

- **WHEN** World cannot reach the runtime before any effect starts
- **THEN** the CLI SHALL exit 1, which a caller may repeat safely

### Requirement: One verb list drives help, completion, guide and permissions

Each CLI command SHALL be declared once in the verb registry with its group,
synopsis, short help, completion values, guide inclusion, owner-grant flag
and old names. Help, shell completion, the agent guide section and the
permission check SHALL read only that list. `COMMAND --help` SHALL print only
that command.

#### Scenario: Short help

- **WHEN** a caller runs `herdr-world ask --help`
- **THEN** the output SHALL describe only `ask` and its subcommands and fit on one screen

#### Scenario: Unlisted command

- **WHEN** a command is reachable in the CLI but missing from the verb list, or listed but unreachable
- **THEN** the registry test SHALL fail

#### Scenario: Top-level help

- **WHEN** a caller runs `herdr-world --help`
- **THEN** it SHALL show the four groups (Talk, Any thing, Kinds, This computer) and leave server options to `serve --help`

### Requirement: Owner grants become Needs you requests

A command whose verb is marked as an owner grant (giving the Town master seat,
letting a rule press by itself, switching on a pack or crew type) SHALL NOT
take effect from the CLI. World SHALL record a request in Needs you, return
its ID with `pending: true` and exit 0; the grant SHALL take effect only when
the owner confirms it there.

#### Scenario: Agent asks for the Town master seat

- **WHEN** an agent runs `seat give town-master me`
- **THEN** World SHALL record a Needs you request and SHALL NOT change the seat until the owner confirms

### Requirement: Agent discovery and screen reads on every connected runtime

`ls agents` (also `agent ls`) SHALL list the agents World publishes across
every connection it holds, local or over SSH, with their published name,
status and agent URI, and report unobservable connections as incomplete.
`agent read` SHALL return only the visible screen, bounded by `--lines`, for
a verified caller. Cached rows of a failed host SHALL be stale and not actionable.

#### Scenario: Read over SSH

- **WHEN** a verified agent reads an agent on a herdr-core reached over SSH
- **THEN** World SHALL read its visible screen on that connection and generation and SHALL NOT read scrollback or transcripts

#### Scenario: Unverified caller

- **WHEN** a caller World has not verified runs `agent read`, `wait`, `send` or `start`
- **THEN** World SHALL refuse with exit 3 and the verification reason

### Requirement: Calls bound to one connection and generation

World SHALL resolve an agent address once at admission, record the connection
ID, generation and terminal, and fence every effect and wait on them. A
changed generation, an offline host or a moved agent SHALL refuse the call;
World SHALL NOT fall back to another connection. Holding the Town master seat
SHALL add no power.

#### Scenario: Generation changes before the send

- **WHEN** the target's runtime restarts between admission and the send
- **THEN** World SHALL refuse with exit 3 and SHALL NOT send on the new generation

### Requirement: Event waits on one agent

`agent wait AGENT` SHALL wait on runtime events, never by polling the screen,
until `--until` matches (`settled` by default, `ready`, `idle`, `done` or
`output TEXT`), the timeout passes (180 s by default, exit 5) or the agent
retires. Wait resources SHALL be released when the wait ends. A word a
harness cannot report SHALL be refused as not supported for that harness.

#### Scenario: Agent finishes

- **WHEN** a verified caller waits with `--until done` and the agent's published status becomes done
- **THEN** the wait SHALL return 0 with the matched state

#### Scenario: Timeout

- **WHEN** no match happens before the timeout
- **THEN** the CLI SHALL exit 5 and nothing SHALL have changed

### Requirement: One message sent once

`agent send` SHALL record history before the effect and send the text once,
behind a fixed plain-text prefix naming the sender. World SHALL refuse a
blocked target, the caller's own terminal and a foreground program that
answer delivery refuses. A possible send SHALL be exit 7 and never repeated.

#### Scenario: Send to yourself

- **WHEN** a verified agent sends to its own terminal
- **THEN** World SHALL refuse before any input with exit 3

#### Scenario: Command-like text

- **WHEN** the text starts with a slash or exclamation mark
- **THEN** the delivered message SHALL be prefixed plain text and SHALL NOT invoke a harness command

### Requirement: Agent start through World's launcher

`agent start` SHALL use `world.launch`, the launcher and admission every view
uses, with the task in the harness start arguments. It SHALL accept a room
with optional `--cwd`, or `--connection` with exactly one of `--project` and
`--cwd`, plus a harness or `--profile`. It SHALL return the child's URI on
confirmed launch, record the caller as parent, and never relaunch.

#### Scenario: Start on an SSH host

- **WHEN** a verified agent starts a child on a connection World holds over SSH
- **THEN** World SHALL launch it once on World's own connection to that host and return the child's agent URI

#### Scenario: Launch reply lost

- **WHEN** World cannot confirm whether the launch took effect
- **THEN** the CLI SHALL exit 7 and World SHALL NOT start a second agent

### Requirement: CLI writes go through World

`set` and `move` SHALL change facts only through `world.command`, with the
same checks as a browser edit. `doing`, `parent`, `checkout` and `pr` SHALL
replace `task-summary`, `stamp`, `spawned-by` and `agent-checkout`, which
write to the runtime around World. No CLI command SHALL write to a runtime or
store around World.

#### Scenario: Set what you are doing

- **WHEN** an agent runs `set me doing="Checking the login fix"`
- **THEN** World SHALL record the command, send it on that agent's own connection and generation, and every view and the CLI SHALL show the new value from the next World revision

### Requirement: Short phase-out of old names

Every old name, typed or called by a program, SHALL work only in the release
that ships the new names, with one stderr line naming the new command and its
removal release, and stdout unchanged. In the next release it SHALL exit 2
without acting and print the new command; in the one after, it SHALL be an
unknown word. No old name SHALL stay hidden beyond this, and there SHALL be no
other aliases. The updater and install scripts SHALL call only new names on a
program that has them.

#### Scenario: Old name in its phase-out release

- **WHEN** a caller runs `herdr-world task-summary "Testing"` during the phase-out release
- **THEN** it SHALL act as `set me doing="Testing"`, print one stderr line naming the new command and removal release, and keep stdout unchanged

#### Scenario: Old name after removal

- **WHEN** a caller runs a removed old name
- **THEN** the CLI SHALL exit 2 and print the new command, without acting

#### Scenario: Callers switched with the rename

- **WHEN** the release that ships the new names is built
- **THEN** a test SHALL collect every `herdr-world` command the updater, the install script and the Homebrew scripts run on that release, and SHALL fail if any is an old name

#### Scenario: Older updater during the phase-out release

- **WHEN** a World from before the rename updates itself to the phase-out release and runs `herdr upgrade` and `integration sync` on it
- **THEN** both SHALL act as `runtime upgrade` and `harness sync` and print the stderr notice with the removal release

#### Scenario: Older updater skips the phase-out release

- **WHEN** a World from before the rename updates straight to a later release and runs `herdr upgrade` on it
- **THEN** the program SHALL exit 2 without acting and print `runtime upgrade`, and `doctor` SHALL report the out-of-date runtime and harness integration with the commands that update them

### Requirement: Assignments recorded at handover

`--task ID` on `agent send` or `agent start` SHALL record an assignment (task,
giver's seat, taker, optional `--by`) with the history entry, before the
effect; a refused handover records none. Its state SHALL be `uncertain`
(handover exited 7), `open` (no result, or latest `blocked`), `closed`
(latest `done` or `failed`) or `withdrawn`. A giver SHALL hold at most 64
`open` or `uncertain` ones. Assignments SHALL be in `world.snapshot`.

#### Scenario: Handover with a task

- **WHEN** a verified agent runs `agent start --room room:review claude "Review PR 12" --task T-12`
- **THEN** World SHALL record an open assignment owed to the giver's seat, and `ls assignments` and the giver's desk in every view SHALL show it

#### Scenario: Too many open assignments

- **WHEN** a giver with 64 `open` or `uncertain` assignments hands over another task
- **THEN** World SHALL refuse with exit 3 and the count, before any effect

### Requirement: Results match assignments by occurrence

A result SHALL match a non-withdrawn assignment with its task ID when the
reporter is the taker or, for an uncertain `start`, the agent World later
sees that attempt start. Matching SHALL NOT depend on earlier results or
their reading. Same task, reporter and status as a recorded result is a
repeat; any other match SHALL be a new `unread` occurrence with its own ID
that sets the state by its status. Acknowledging one occurrence SHALL NOT
acknowledge another.

#### Scenario: Blocked, read, then done

- **WHEN** a taker reports `blocked`, the giver runs `show` on that result, and the taker then reports `done` for the same task
- **THEN** the `done` result SHALL be a new unread occurrence, the assignment SHALL become `closed`, and World SHALL commit a wake for it while the `blocked` occurrence stays acknowledged

#### Scenario: Reading one occurrence leaves the other unread

- **WHEN** two occurrences for one giver are unread and the giver runs `show` on only one of them
- **THEN** only that occurrence SHALL be acknowledged and the other SHALL remain owed to the giver's seat

#### Scenario: Result answers an uncertain handover

- **WHEN** an `agent start --task T-12` exited 7 and the agent that launch attempt started later reports `done` for T-12
- **THEN** World SHALL record that agent as the taker, set the assignment to `closed`, and treat the result as a new occurrence that wakes the giver

#### Scenario: Result after withdrawal

- **WHEN** the giver withdraws an assignment and its taker then reports a result for that task
- **THEN** World SHALL keep the result as an unassigned result and SHALL NOT wake anyone

### Requirement: Results wake the giver through checked delivery

A new occurrence SHALL commit a wake intent for the giver's seat referencing
its unread occurrences. Dispatch SHALL use answer delivery's checks (qualified
terminal, generation, session, foreground program, plain-text prefix, claim
before checks, attempt ID before send). At most one wake SHALL be pending per
seat: occurrences arriving before dispatch SHALL join it; later ones SHALL get
the next wake once it settles.

#### Scenario: Several results while idle

- **WHEN** three results for one giver arrive while a wake is pending
- **THEN** World SHALL type one line naming three results and SHALL NOT type three lines

#### Scenario: Click and tick race

- **WHEN** the owner presses Deliver while World's tick dispatches the same wake
- **THEN** only one claim SHALL win and the line SHALL be typed once

#### Scenario: Result after the wake was typed

- **WHEN** a second occurrence arrives after the wake for the first was typed, and the giver then acknowledges the first
- **THEN** World SHALL type nothing more until that wake settles, then commit and send one wake for the second occurrence

#### Scenario: Restart before dispatch

- **WHEN** the service restarts after a result is recorded but before the wake is sent
- **THEN** the wake SHALL still be pending after the restart and SHALL be sent once

### Requirement: Wakes are kept until acted on, and only for news

An occurrence SHALL stay unread until the giver acts on it: `show` on it,
`ls results --owed me` printing it, or a blocking wait writing it to stdout.
A wake SHALL stay pending until every occurrence it covers is acknowledged;
if that happens before dispatch, nothing SHALL be typed. Only a new
occurrence SHALL be news; a repeat, a result on a withdrawn assignment, an
overdue `--by` or time passing SHALL wake nobody. A possible send SHALL NOT be
repeated.

#### Scenario: Giver reads before the wake

- **WHEN** the giver runs `show` on the result before World dispatches the wake
- **THEN** the wake SHALL settle and nothing SHALL be typed

#### Scenario: Repeated result

- **WHEN** a taker reports the same task again with the same status
- **THEN** World SHALL return the recorded result and SHALL NOT create a wake

#### Scenario: Overdue assignment

- **WHEN** an assignment passes its `--by` time with no result
- **THEN** World SHALL show it as late and SHALL NOT type anything

### Requirement: Results for a seat without a live holder wait in Needs you

If the giver's seat has no live holder (terminal ended, generation or session
changed), World SHALL type nothing into any other terminal and SHALL show the
result in Needs you. Giving that seat to a new holder SHALL release every
occurrence still unread as one wake. A result owed to a live seat SHALL NOT go to Needs you.

#### Scenario: Giver ended

- **WHEN** a result arrives after the giver's terminal has ended
- **THEN** the result SHALL appear in Needs you with its task and taker, and no input SHALL be sent

#### Scenario: New holder of the seat

- **WHEN** a seat whose results waited in Needs you is given to a new holder
- **THEN** World SHALL send the new holder one wake for what waited

### Requirement: Crew launches go through World's verbs

Starting a crew or launching an agent into one SHALL be a World verb, never a
rule an agent must remember. `crew start CREW --project P` SHALL launch each
seat of a switched-on crew type through `world.launch`, record each child as
its seat's holder and the caller as parent, and return the addresses.
`agent start --seat crew:NAME/SEAT` SHALL fill one free seat with the seat's
harness or profile, room and project. `crew:NAME/SEAT` SHALL resolve to the
seat's live holder.

#### Scenario: Lead hands work to a crew seat

- **WHEN** a verified lead runs `agent start --seat crew:review/fixer "Fix the login test" --task T-12` on a free seat of a running crew
- **THEN** World SHALL launch one agent with the seat's harness, room and project, record it as the seat's holder and the taker of T-12, and wake the lead when its result arrives

### Requirement: Crew launch refusals

World SHALL refuse with exit 3, before any effect: `crew start` for a crew
type the owner has not switched on or beyond owner-set limits (crews at once,
agents per crew, projects); `agent start --seat` for an unknown crew or seat,
a seat with a live holder, or a harness or profile other than the seat's;
and the Town master seat. Switching a crew type on SHALL be an owner grant.

#### Scenario: Crew type not switched on

- **WHEN** an agent runs `crew start` for a crew type the owner has not switched on
- **THEN** World SHALL refuse with exit 3, launch nothing, and name the owner grant that would allow it

#### Scenario: Seat already held

- **WHEN** a caller runs `agent start --seat` for a seat whose holder is live
- **THEN** World SHALL refuse with exit 3 and name the holder, and SHALL NOT launch a second agent

### Requirement: Launch hook installed through harness integration

World's harness integration SHALL install a launch hook into each supported
harness that can run one before a tool call, through `harness connect` and
`harness sync`, chained with the user's hooks and removed by `harness
disconnect`; a harness that cannot SHALL be marked not supported with the
reason. The hook SHALL hold no rules: it SHALL ask World and follow the
answer.

#### Scenario: Hook beside the user's hooks

- **WHEN** `harness sync` installs the launch hook where the user already has their own hook for the same event
- **THEN** both hooks SHALL run, and `harness disconnect` SHALL remove only World's

### Requirement: Launch hook decisions

World SHALL refuse a launch made around World (a runtime's own launch command
or the harness's hidden subagent tool) by a crew seat's holder, naming the
World command to use instead. It SHALL allow launches through World's verbs
and launches by agents outside a crew. When World cannot be reached, the hook
SHALL refuse launches from a crew seat and allow the rest.

#### Scenario: Crew agent launches around World

- **WHEN** an agent holding a crew seat runs `herdr agent start` or its harness's hidden subagent tool
- **THEN** the hook SHALL refuse the tool call with a message naming the `herdr-world agent start --seat` command to use

#### Scenario: World unreachable

- **WHEN** World cannot be reached and an agent holding a crew seat tries to launch an agent
- **THEN** the hook SHALL refuse the launch, and the same tool call from an agent outside a crew SHALL be allowed
