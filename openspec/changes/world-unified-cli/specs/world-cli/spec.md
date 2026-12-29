## ADDED Requirements

### Requirement: One short name form for every thing

Every command that acts on a thing SHALL take its name as `kind:name[@host]`,
or `@me` for the verified caller, and `ls` SHALL print names in that form.
`name` SHALL be the published name or the permanent ID; `@host` SHALL be the
label of a connection World holds, only for things on one computer. World
SHALL accept the canonical URI as input, SHALL NOT accept another short form,
and SHALL refuse `@me` from an unverified caller.

#### Scenario: Host optional when unique

- **WHEN** exactly one agent is named `builder`, every connection is observed, and a caller runs `agent read agent:builder`
- **THEN** World SHALL resolve it exactly as `agent:builder@HOST` for that agent's host

#### Scenario: Yourself

- **WHEN** a verified agent runs `set @me doing="Testing"`
- **THEN** World SHALL act on the caller's own agent, and the same command from an unverified caller SHALL exit 3 without acting

#### Scenario: World-wide thing with a host

- **WHEN** a caller names `crew:reviewers@mac`
- **THEN** World SHALL exit 2 saying crews are not on one host

### Requirement: Canonical names and the mapping

World SHALL store canonical names only. An agent's SHALL be its agent URI,
`agent://w-<world>.world.internal/a-<id>`, holding only its home World and
permanent ID. Short to canonical SHALL resolve the name on the labelled
connection (or all of them); canonical to short SHALL print the current name,
adding `@host` only when needed, else the ID. A host label SHALL never carry
a hostname, address, SSH alias or user name.

#### Scenario: Short to canonical and back

- **WHEN** a caller runs `show agent:builder@mac --json` and one agent named `builder` runs on the connection labelled `mac`
- **THEN** the reply SHALL carry that agent's `agent://w-<world>.world.internal/a-<id>` URI, and printing that URI back SHALL give `agent:builder` when the name is unique in this World and `agent:builder@mac` otherwise

#### Scenario: Records survive a rename

- **WHEN** an assignment was recorded for `agent:builder@mac` and the agent is then renamed `fixer`
- **THEN** the assignment SHALL still name the same agent URI and SHALL print as `agent:fixer`

### Requirement: Ambiguous and missing names are refused, never guessed

A short name that matches several things SHALL exit 3 and list every match in
its shortest unique form with its canonical URI. A name that matches one
thing while a connection that could hold another is unobserved SHALL be
refused as incomplete. A name that matches nothing SHALL exit 3; if history
shows a thing had that name, the reason SHALL give its current name, and
World SHALL NOT act.

#### Scenario: Same name on two hosts

- **WHEN** agents named `builder` run on hosts `mac` and `linux` and a caller runs `agent send agent:builder "Hi"`
- **THEN** World SHALL exit 3, send nothing, and list `agent:builder@mac` and `agent:builder@linux` with their URIs

#### Scenario: Same name on one host

- **WHEN** two agents named `builder` run on host `mac` and a caller names `agent:builder@mac`
- **THEN** World SHALL exit 3 and list both as `agent:a-<id>` with their URIs

#### Scenario: Incomplete listing

- **WHEN** a name matches one agent but a connection that could hold another match cannot be observed
- **THEN** World SHALL refuse with an incomplete-inventory reason rather than treat the name as unique

#### Scenario: Renamed thing

- **WHEN** a caller names `agent:builder` after the only agent with that name was renamed `fixer`
- **THEN** World SHALL exit 3 with a reason naming `agent:fixer` and SHALL NOT act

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
synopsis, completion values, guide inclusion, owner-grant flag, old names and
help text. Help, shell completion, the agent guide section and the permission
check SHALL read only that list. `help VERB` and `VERB --help` SHALL print
the same text for that verb only.

#### Scenario: Unlisted command

- **WHEN** a command is reachable in the CLI but missing from the verb list, or listed but unreachable
- **THEN** the registry test SHALL fail

#### Scenario: Top-level help

- **WHEN** a caller runs `herdr-world help` or `herdr-world --help`
- **THEN** it SHALL show the four groups (Talk, Any thing, Kinds, This computer) with one line per verb and leave server options to `serve --help`

### Requirement: Help explains meaning in plain words

Each verb SHALL have a plain line saying what it does, one saying when to use
it, and one example; each flag and argument SHALL have a plain line saying
what it means and when to use it, and who may act on it when that is not the
caller. A verb's help SHALL fit on one screen. `help TOPIC` SHALL explain
names, replies, owner grants and kinds from the same list.

#### Scenario: What --owner-only means

- **WHEN** a caller runs `herdr-world help ask`
- **THEN** the output SHALL describe only `ask`, say that `--owner-only` means only the owner may answer, in Needs you, and that otherwise any other verified agent but never the asker may answer, give one example command, and fit on one screen

#### Scenario: Missing help line

- **WHEN** a verb or flag in the verb list has no plain meaning line, or a verb has no example
- **THEN** the registry test SHALL fail

#### Scenario: Help on a shared word

- **WHEN** a caller runs `herdr-world help names`
- **THEN** it SHALL explain `kind:name@host`, `@me` and the canonical URIs with one example each

### Requirement: Owner grants become Needs you requests

A command whose verb is marked as an owner grant (giving the Town master seat,
letting a rule press by itself, switching on a pack or crew type) SHALL NOT
take effect from the CLI. World SHALL record a request in Needs you, return
its ID with `pending: true` and exit 0; the grant SHALL take effect only when
the owner confirms it there.

#### Scenario: Agent asks for the Town master seat

- **WHEN** an agent runs `seat give seat:town-master @me`
- **THEN** World SHALL record a Needs you request, return its name with `pending: true` and exit 0, and SHALL NOT change the seat until the owner confirms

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

- **WHEN** an agent runs `set @me doing="Checking the login fix"`
- **THEN** World SHALL record the command, send it on that agent's own connection and generation, and every view and the CLI SHALL show the new value from the next World revision

### Requirement: Short phase-out of old names

Every old name, typed or called by a program, SHALL work only in the release
that ships the new names, with one stderr line naming the new command and its
removal release, and stdout unchanged. In the next release it SHALL exit 2
without acting and print the new command; in the one after, it SHALL be an
unknown word. No old name SHALL stay hidden beyond this, and there SHALL be no other
aliases. The updater and install scripts SHALL call only new names on a
program that has them.

#### Scenario: Old name in its phase-out release

- **WHEN** a caller runs `herdr-world task-summary "Testing"` during the phase-out release
- **THEN** it SHALL act as `set @me doing="Testing"`, print one stderr line naming the new command and removal release, and keep stdout unchanged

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

### Requirement: Old address forms leave with the old names

Old address forms (`pane:`, `tab:`, `workspace:`, `terminal:`,
`CONNECTION/ADDRESS`, bare names and IDs, the old Pod `agent://` form typed as
input, and plain `me`) SHALL follow the same window as old command names.
Stored old Pod addresses SHALL be migrated as data, not accepted as a typed
form after the window.

#### Scenario: Old address form after the phase-out release

- **WHEN** a caller names `pane:3` or plain `me` in the release after the phase-out release
- **THEN** the CLI SHALL exit 2 without acting and print the `kind:name@host` or `@me` form to use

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
- **THEN** World SHALL deliver one wake naming three results and SHALL NOT deliver three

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
`ls results --owed @me` printing it, or a blocking wait writing it to stdout.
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
rule an agent must remember. `crew start crew:NAME --project project:P`
SHALL launch each seat of a switched-on crew type through `world.launch`,
record each child as its seat's holder and the caller as parent, and return
the names.
`agent start --seat seat:NAME/SEAT` SHALL fill one free seat with the seat's
harness or profile, room and project. `seat:NAME/SEAT` SHALL resolve to the
seat's live holder.

#### Scenario: Lead hands work to a crew seat

- **WHEN** a verified lead runs `agent start --seat seat:review/fixer "Fix the login test" --task T-12` on a free seat of a running crew
- **THEN** World SHALL launch one agent with the seat's harness, room and project, record it as the seat's holder and the taker of T-12, and wake the lead when its result arrives

### Requirement: Crew launch refusals

World SHALL refuse with exit 3, before any effect: `crew start` for a crew
type not switched on or beyond owner-set limits (crews at once, agents per
crew, projects); `agent start --seat` for an unknown crew or seat, a held
seat, another harness or profile than the seat's, or `seat:town-master`.
Owner grants (`seat give seat:town-master`, switching a crew type on) SHALL
NOT be refusals: they become Needs you requests.

#### Scenario: Crew type not switched on

- **WHEN** an agent runs `crew start` for a crew type the owner has not switched on
- **THEN** World SHALL refuse with exit 3, launch nothing, and name the owner grant that would allow it

#### Scenario: Launch into the Town master seat

- **WHEN** an agent runs `agent start --seat seat:town-master claude "Run the Town"`
- **THEN** World SHALL refuse with exit 3, launch nothing, and name `seat give seat:town-master AGENT`, the owner grant that records a Needs you request

#### Scenario: Seat already held

- **WHEN** a caller runs `agent start --seat` for a seat whose holder is live
- **THEN** World SHALL refuse with exit 3 and name the holder, and SHALL NOT launch a second agent

### Requirement: Crew coordination runs in World's tick

The crew queue, who is owed what, retries, pacing and the wake rule SHALL run
in World's one tick in the service, driven by the injected scheduler, never
in a harness, adapter or crew type. The tick SHALL act when a fact it depends
on changes or a recorded due time passes. Each action SHALL be an outbox
effect with its own attempt ID. A refused effect SHALL be retried only after
the fact that stopped it changes; an uncertain one SHALL NOT be retried.

#### Scenario: Queue within the limits

- **WHEN** a crew limited to two agents has three queued items and two free seats
- **THEN** the tick SHALL hand two items to the seats as assignments and keep the third queued until a seat is free

#### Scenario: Host offline

- **WHEN** the tick cannot start a queued item because the seat's host is offline
- **THEN** the item SHALL stay queued and SHALL be tried again when the host comes back, not on a timer

#### Scenario: Restart during a hand-off

- **WHEN** the service restarts after the tick recorded a hand-off but before its launch was sent
- **THEN** the hand-off SHALL be sent once after the restart, and a launch that may have happened SHALL wait as uncertain, never be repeated

### Requirement: Crew types carry rules and seats only

A crew type (pack) SHALL carry seats (harness or profile, room, project,
standing mandate) and rules as data the tick evaluates. It SHALL NOT carry a
loop, timer, schedule or script; `pack check` and `pack add` SHALL refuse a
pack that does, with exit 3, naming the file.

#### Scenario: Pack with its own timer

- **WHEN** an agent runs `pack check` on a pack folder that contains a script run every ten minutes
- **THEN** World SHALL refuse with exit 3 and name that file

### Requirement: Harness adapters installed through harness integration

World SHALL ship a small adapter per supported harness beside the World skill,
with three parts: wake in, report out and launch guard. `harness connect` and
`harness sync` SHALL install it on each host where the harness runs, chained
with the user's hooks; `harness disconnect` SHALL remove only World's. An
adapter SHALL hold no rules, state or loop: it SHALL ask World and follow the
answer.

#### Scenario: Adapter beside the user's hooks

- **WHEN** `harness sync` installs an adapter part where the user already has their own hook for the same event
- **THEN** both hooks SHALL run, and `harness disconnect` SHALL remove only World's

### Requirement: Adapter support declared per harness and part

The harness registry SHALL declare each adapter part's support per harness:
`supported` only after the part is checked with that harness in isolation,
otherwise planned or not supported with the reason. `harness ls` and the
guide SHALL show the three states per harness. Every harness in
`server/src/agent/chat-harnesses.ts` SHALL have a declared state for each
part.

#### Scenario: Harness without a pre-tool hook

- **WHEN** the operator runs `harness ls` and a supported harness has no known pre-tool hook
- **THEN** its launch guard SHALL show not supported with the reason, and its wake in and report out SHALL show their fallbacks

### Requirement: Wake in through the harness adapter

Where the giver's harness has a supported wake-in part, World SHALL deliver a
wake through it, without typing into the session's input, under the same
claim and attempt ID as a typed wake. Otherwise World SHALL type the wake line
with answer delivery's checks, including the occupant check.

#### Scenario: Harness with a supported wake in

- **WHEN** a result wakes a giver whose harness's wake-in part is supported
- **THEN** World SHALL deliver the wake through the adapter once and SHALL NOT also type it

#### Scenario: Harness without one

- **WHEN** a result wakes a giver whose harness has no supported wake-in part
- **THEN** World SHALL type the plain-text wake line after the occupant check

### Requirement: Report out from the harness

Where the taker's harness has a supported stop hook, the adapter SHALL ask
World at each stop. If the taker holds an open assignment and reported nothing
since the hand-over, World SHALL answer "report first" and, where the hook
can keep the agent going, the agent SHALL be asked once to run `result`. A
second stop without a result SHALL record one `blocked` occurrence, "stopped
without a result". Otherwise the agent SHALL report with `result`.

#### Scenario: Taker stops without reporting

- **WHEN** a taker with an open assignment stops twice without running `result`, on a harness whose stop hook can keep the agent going
- **THEN** the first stop SHALL ask it to report, and the second SHALL record one `blocked` occurrence that wakes the giver

#### Scenario: Taker reported

- **WHEN** a taker that ran `result --status done` for its task stops
- **THEN** the adapter SHALL let it stop and World SHALL record nothing more

### Requirement: Launch guard decisions

The launch guard SHALL refuse a launch made around World (a runtime's own
launch command or the harness's subagent tool) by a crew seat's holder,
naming the World command to use instead. It SHALL allow launches through
World's verbs and launches by agents outside a crew. When World cannot be
reached, it SHALL refuse launches from a crew seat and allow the rest.

#### Scenario: Crew agent launches around World

- **WHEN** an agent holding a crew seat runs `herdr agent start` or its harness's subagent tool
- **THEN** the guard SHALL refuse the tool call with a message naming the `herdr-world agent start --seat` command to use

#### Scenario: World unreachable

- **WHEN** World cannot be reached and an agent holding a crew seat tries to launch an agent
- **THEN** the guard SHALL refuse the launch, and the same tool call from an agent outside a crew SHALL be allowed

### Requirement: Crew seats need a launch guard

`crew start` and `agent start --seat` SHALL refuse, with exit 3 before any
effect, a seat whose harness has no current launch guard on that host (not
supported, not connected or outdated), naming `harness connect` or the
reason. A missing wake-in or report-out part SHALL NOT block a seat.

#### Scenario: Seat on a harness without a guard

- **WHEN** a lead runs `crew start` for a crew type with a seat on a harness whose launch guard is not supported
- **THEN** World SHALL refuse with exit 3, launch nothing, and name the reason
