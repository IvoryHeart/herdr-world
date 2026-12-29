## ADDED Requirements

### Requirement: One short name form for every thing

Every command that acts on a thing SHALL take its name as `kind:name[@host]`,
or `@me` for the verified caller, and `ls` SHALL print names in that form.
`name` SHALL be the published name or the permanent ID; `@host` SHALL be the
label of a connection World holds, only for things on one computer. World
SHALL accept a canonical locator as input, SHALL NOT accept another short form,
and SHALL refuse `@me` from an unverified caller.

#### Scenario: Host optional when unique

- **WHEN** exactly one agent is named `builder`, every connection is observed, and a caller runs `agent read agent:builder`
- **THEN** World SHALL resolve it exactly as `agent:builder@HOST` for that agent's host

#### Scenario: Yourself

- **WHEN** a verified agent runs `set @me doing="Testing"`
- **THEN** World SHALL act on the caller's own agent, and the same command from an unverified caller SHALL exit 3 without acting

#### Scenario: World-wide thing with a host

- **WHEN** a caller names `group:reviewers@mac`
- **THEN** World SHALL exit 2 saying groups are not on one host

### Requirement: Canonical locators and the mapping

Records SHALL keep canonical locators, never short names: an agent's agent
URI, and for every other kind the locator its source of record gives it
(design.md's table), with no scheme of World's own. Short to canonical SHALL
resolve on the labelled connection or all; canonical to short SHALL print
the current name, with `@host` only when needed, else the ID. A host label
SHALL never carry a hostname, address, SSH alias or user name.

#### Scenario: Short to canonical and back

- **WHEN** a caller runs `show agent:builder@mac --json` and one agent named `builder` runs on the connection labelled `mac`
- **THEN** the reply SHALL carry that agent's `agent://w-<world>.world.internal/a-<id>` URI, and printing that URI back SHALL give `agent:builder` when the name is unique in this World and `agent:builder@mac` otherwise

#### Scenario: A pull request by its forge URL

- **WHEN** a caller runs `set @me pr=pr:herdr-world#12` and later `show @me --json`
- **THEN** World SHALL record the pull request's forge URL, print it as `pr:herdr-world#12`, and accept the forge URL itself in place of the short form

#### Scenario: Records survive a rename

- **WHEN** a history entry was recorded for `agent send agent:builder@mac` and the agent is then renamed `fixer`
- **THEN** the entry SHALL still name the same agent URI and SHALL print it as `agent:fixer`

### Requirement: Ambiguous and missing names are refused, never guessed

A short name that matches several things SHALL exit 3 and list every match in
its shortest unique form with its canonical locator. A name that matches one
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

### Requirement: Local-only locators stay local

A locator that can hold a private host, user name or path (a host's SSH
target, a file or checkout path, a remote URL, a runtime socket) SHALL be
kept in World's own stores and shown only to the local CLI caller. World
SHALL NOT publish it, write it to shared or tracked files or logs, or send
it to another service, World or forge. Short names, whose `@host` is World's
label, and agent URIs MAY be shared.

#### Scenario: Host shown locally, never sent out

- **WHEN** a caller runs `show host:mac --json` and World later writes a PR body, a shared log line or a payload to another service naming that host
- **THEN** the local reply MAY carry the host's SSH target, and everything that leaves World SHALL name it only as `host:mac`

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
synopsis, completion values, guide inclusion, old names and help text. Help, shell completion, the agent guide section and the permission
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
names, replies and kinds from the same list.

#### Scenario: What --owner-only means

- **WHEN** a caller runs `herdr-world help ask`
- **THEN** the output SHALL describe only `ask`, say that `--owner-only` means only the owner may answer, in Needs you, and that otherwise any other verified agent but never the asker may answer, give one example command, and fit on one screen

#### Scenario: Missing help line

- **WHEN** a verb or flag in the verb list has no plain meaning line, or a verb has no example
- **THEN** the registry test SHALL fail

#### Scenario: Help on a shared word

- **WHEN** a caller runs `herdr-world help names`
- **THEN** it SHALL explain `kind:name@host`, `@me` and the canonical locators with one example each, and say which locators stay local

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
World SHALL NOT fall back to another connection. Any verified agent MAY use
the agent verbs; no role SHALL add power.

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

### Requirement: Ask an agent on a connected host

`ask --to AGENT` SHALL record the ask as every ask is recorded and deliver
the question once to that agent, on any connection World holds, through the
checked delivery `agent send` uses, naming the asker, the ask ID and how to
answer. Only that agent or the owner in Needs you SHALL answer it. `--to`
with `--owner-only` SHALL exit 2. An undeliverable question SHALL exit 6 and
stay open; a lost delivery reply SHALL exit 7; neither is retried.

#### Scenario: Question to an agent over SSH

- **WHEN** a verified agent runs `ask --to agent:reviewer@mac "Is the migration safe?"` and that agent runs on a host World holds over SSH
- **THEN** World SHALL record the ask, deliver the prefixed question once on that connection and generation, and return the answer to the asker when `agent:reviewer@mac` runs `ask answer`

#### Scenario: Another agent tries to answer

- **WHEN** an agent other than the named one runs `ask answer` on that ask
- **THEN** World SHALL refuse with exit 3 and keep the ask open

#### Scenario: Target cannot take input

- **WHEN** the named agent is waiting on a permission prompt
- **THEN** the CLI SHALL exit 6 with the ask ID, deliver nothing, and the ask SHALL stay open in Needs you

#### Scenario: Agent on a World that is not connected

- **WHEN** a caller names an agent whose host this World holds no connection to
- **THEN** World SHALL refuse with exit 3 and record nothing

### Requirement: Ask and result keep today's behaviour

`ask`, `ask answer`, `ask withdraw` and `result` SHALL keep today's
behaviour, options and replies, including exit 6 for an ask recorded but not
delivered, apart from the new `--to`. This change SHALL only move `ask get` to `show ask:ID` and
`ask get --wait` to `ask wait ask:ID`, and `ask ls` and `result ls` to
`ls asks` and `ls results`, under the phase-out of old names.

#### Scenario: Result under the new names

- **WHEN** an agent runs `result "Fixed" --task T-12 --status done` and then `ls results`
- **THEN** World SHALL record and list the result exactly as `result` and `result ls` do today, and SHALL NOT type anything into another agent's terminal
