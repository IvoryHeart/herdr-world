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

A typed old name SHALL keep working for one minor release with one stderr line
naming the new command and the release that removes it; stdout SHALL be
unchanged. After that it SHALL exit 2 and print the new command. Names that
installers or the updater call SHALL stay hidden from help until no supported
release calls them. There SHALL be no other aliases.

#### Scenario: Old name in its phase-out release

- **WHEN** a caller runs `herdr-world task-summary "Testing"` during the phase-out release
- **THEN** it SHALL act as `set me doing="Testing"`, print one stderr line naming the new command and removal release, and keep stdout unchanged

#### Scenario: Old name after removal

- **WHEN** a caller runs a removed old name
- **THEN** the CLI SHALL exit 2 and print the new command, without acting

#### Scenario: Updater calls an old name

- **WHEN** an older World updating itself runs `herdr upgrade` or `integration sync` on the new program
- **THEN** the command SHALL work without a stderr notice

### Requirement: Assignments recorded at handover

`--task ID` on `agent send` or `agent start` SHALL record an assignment (task,
giver's seat binding, taker, optional `--by`) in the same transaction as the
history entry, before the effect. A refused handover SHALL record none; an
uncertain one SHALL be marked uncertain. A giver SHALL hold at most 64 open
assignments. Assignments SHALL be published in `world.snapshot`.

#### Scenario: Handover with a task

- **WHEN** a verified agent runs `agent start --room room:review claude "Review PR 12" --task T-12`
- **THEN** World SHALL record an open assignment owed to the giver's seat, and `ls assignments` and the giver's desk in every view SHALL show it

#### Scenario: Too many open assignments

- **WHEN** a giver with 64 open assignments hands over another task
- **THEN** World SHALL refuse with exit 3 and the count, before any effect

### Requirement: Results wake the giver through checked delivery

When a `result` answers an open assignment, World SHALL commit one wake intent
for the giver's seat referencing the result. Dispatch SHALL use answer
delivery's checks (qualified terminal, generation, session, foreground
program, plain-text prefix, claim before checks, attempt ID before send). At
most one wake SHALL be pending per seat; later results SHALL join it.

#### Scenario: Several results while idle

- **WHEN** three results for one giver arrive while a wake is pending
- **THEN** World SHALL type one line naming three results and SHALL NOT type three lines

#### Scenario: Click and tick race

- **WHEN** the owner presses Deliver while World's tick dispatches the same wake
- **THEN** only one claim SHALL win and the line SHALL be typed once

#### Scenario: Restart before dispatch

- **WHEN** the service restarts after a result is recorded but before the wake is sent
- **THEN** the wake SHALL still be pending after the restart and SHALL be sent once

### Requirement: Wakes are kept until acted on, and only for news

A wake SHALL stay pending until the giver acts on it: `show` on the result,
`ls results --owed me`, or a blocking wait that writes it to stdout and then
acknowledges it. Acting before dispatch SHALL settle it without typing. Only a
new result occurrence SHALL be news; a repeat, an overdue `--by` or time
passing SHALL wake nobody. A possible send SHALL NOT be repeated.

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
result in Needs you. Giving that seat to a new holder SHALL release what
waited as one wake. A result owed to a live seat SHALL NOT go to Needs you.

#### Scenario: Giver ended

- **WHEN** a result arrives after the giver's terminal has ended
- **THEN** the result SHALL appear in Needs you with its task and taker, and no input SHALL be sent

#### Scenario: New holder of the seat

- **WHEN** a seat whose results waited in Needs you is given to a new holder
- **THEN** World SHALL send the new holder one wake for what waited
