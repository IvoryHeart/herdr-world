# Design: World's unified CLI

## Context

Today `herdr-world` has 34 command words in one flat list, two of them missing
from the help. Colour has three commands (`colour set`, `colour reset`,
`board card colour`), parentage two (`stamp`, `spawned-by`), groups three
names (`group`, `pod`, `team`). `task-summary`, `stamp` and `agent-checkout`
write to the runtime directly, around World. There is no `agent` command, so
reading or messaging an agent means knowing its runtime and using `herdr` or
`hc`. `memory` and `board element read` ask for `--generation N`, which World
already knows. `board element` means a card holding a document or link, while
the World primitives use "element" for a rule that shows something.

World already has the pieces this design reuses:

- a verb registry with typed input, policy per actor, recovery class and
  stages (`server/src/verbs/`); CLI verbs are declared in
  `server/src/verbs/cli.ts`;
- one launcher for every view (`world.launch`, `server/src/rpc/world.ts`);
- caller verification for local CLI callers (world-identity, "Local CLI
  caller verification on supported platforms");
- checked, queueable, opaque answer delivery with per-attempt claims and
  acknowledgement after output (ask-answer-delivery);
- results kept in `world.sqlite` (`results`) and listed by `result ls`;
- the outbox (`outbox`, `answer_attempts`, `effect_decisions`) for durable
  effects with recovery.

Earlier work this design replaces or narrows: #1386 and #1387 (agent CLI
issues), #1389 (list and read), #1507 (send, wait, start), #1508 (Town master
guide), #1835 (`townmaster-cli-redesign`, an earlier agent CLI design) and
#1647 (`world-remote-agents`, agents on other computers).

## Goals and non-goals

Goals:

- one grammar small enough to guess, used the same way by people and agents;
- agent verbs that work on every runtime World is connected to, local and
  over SSH, without naming the runtime;
- handing work over records who is owed the answer, and the answer comes back
  by itself;
- old names leave quickly and visibly.

Non-goals:

- passing `herdr` or `hc` commands through World: panes, splits and keys stay
  in the runtimes' own tools;
- `agent stop` (ending someone else's agent is the costliest mistake here; if
  it is ever added, only for agents the caller started);
- a general `do`, `report` or `apply FILE` verb; an `admin` prefix;
- new runtime powers in step 2; it only renames and regroups.

## The grammar

1. **Everything has an address.** `ls` prints it and every command takes it.
   Agents print as #1647's agent URI (`agent://w-<world>.world.internal/a-<id>`).
   Also accepted: `me`; a name when exactly one thing has it; and the typed
   prefixes `desk:`, `room:`, `project:`, `crew:`, `rule:`, `q-…` (asks) and
   `c-…` (changes). Today's `pane:`, `tab:` and `workspace:` keep working as
   input. A name that matches several things is refused with the candidates;
   an incomplete listing never proves a name is unique.
2. **Shared verbs first, kind verbs after the kind.** `show me`, but
   `agent send`. Listing works both ways: `ls agents` is `agent ls`, and
   `ls runtimes` is `runtime ls`.
3. **A command never asks for what World knows.** World records the
   connection and generation when it accepts a call and refuses if they change
   before the effect. `--connection` stays only to disambiguate a short name.
4. **One reply shape.** The same JSON envelope and exit codes as today, plus
   exit **7: uncertain** (see below).
5. **One verb list drives everything.** Help, completion, the agent guide and
   the permission check all read the verb registry. `ask --help` prints only
   `ask`.
6. **Some grants are only the owner's**: giving the Town master seat, letting
   a rule press by itself, switching on a pack. World cannot tell the owner
   from an agent in a plain terminal, so these commands record a request in
   Needs you, and the owner confirms it there. The command returns the request
   ID and exits 0 with `pending: true`.

## The tree

Marks: `=` same, `~` changed (renamed, merged or extended), `+` new. The
number is the build step.

```
Talk
=    ask "QUESTION" [--options a,b] [--owner-only] [--wait] [--key CAUSE]
+ 6    --to AGENT                       ask another agent, in any World
=    ask answer ID "TEXT"
=    ask withdraw ID | --key CAUSE
~ 2  ask wait ID [--timeout 10m]        was: ask get ID --wait
=    result "SUMMARY" --task ID [--status done|blocked|failed] [--pr N]
+ 3    also goes back to whoever gave you the work
=    open THING [--chat|--terminal|--files] [--all] [--print]

Any thing
~ 2  ls [KIND]                          no kind: hosts, rooms, desks and agents
~ 2  show THING                         show me · show q-… · show usage --by agent
+ 3  why THING                          what caused this: which caller and task
+ 5  explain RULE|CREW|PACK             what it would do now, and what it would refuse
~ 2  set THING FACT=VALUE ...           set me doing="Checking the login fix"
~ 2  move THING --to ROOM | --onto DESK | --last
=    undo CHANGE
+ 5  press OFFER                        same as clicking its button; one press wins
+ 5  pause [THING] · resume [THING]     no thing: everything World does by itself

Kinds
+ 1  agent read AGENT [--lines N]       its visible screen, as plain text
+ 1  agent wait AGENT [--until settled|ready|idle|done|output TEXT] [--timeout 180]
+ 1  agent send AGENT "TEXT"            one message, sent once, with your name on it
+ 3    --task ID [--by 30m]             makes it an assignment: a result is owed to you
+ 4  agent wait --children              every agent you started
+ 1  agent start (--room ROOM [--cwd DIR] | --connection ID (--project P | --cwd DIR))
                 [--name NAME] [--reason WHY] (HARNESS | --profile PROFILE) "TASK"
+ 3    --task ID [--by 2h]              as for send
+ 5    --seat CREW/SEAT                 start it in a crew's seat
~ 2  card put KIND ID --title T ... · card read ID · card rm ID
~ 2  card pin THING X,Y · unpin · move --by DX,DY · group THING --with THING · ungroup
~ 2  memory search "WORDS" · read · write · rm
~ 2  crew new NAME [--from TEAM] · rm · queue CREW ITEM ...
+ 5  crew start CREW --project P · crew stop CREW
~ 2  seat give SEAT AGENT · seat free SEAT [AGENT]
+ 5  pack check DIR · try DIR · add DIR|URL · rm PACK

This computer
~ 2  serve [options]                    run the server; bare `herdr-world` still does this
~ 2  service install|uninstall|status|restart|logs
~ 2  login url|show|rotate|sign-out     was: url, auth
~ 2  config show|get|set|unset|edit|path    now also weather
~ 2  host ls|add|rm|scan|test|default   was: connections
~ 2  runtime ls|setup|status|upgrade    was: herdr (it installs herdr-core too)
~ 2  harness ls|connect|disconnect|sync was: integration, harnesses
~ 2  update [--check | --undo]          was: update, rollback
~ 2  doctor [--push]                    was: doctor, push test
=    completion bash|zsh|fish
```

Kinds for `ls`: hosts, runtimes, rooms, desks, agents, cards, asks, results,
changes, projects, memory, harnesses, profiles, crews, seats; step 3 adds
assignments; step 5 adds rules, offers and packs.

Facts for `set`: name, colour, status text, pinned, look and interest (all
already World commands, today used only by the browser), plus `doing`,
`parent`, `checkout` and `pr`, which replace `task-summary`, `stamp`,
`spawned-by` and `agent-checkout`. `set` sends a `world.command` and so takes
the same checks as a browser edit: the entity, field, the value the caller
last saw (read by World at admission when the caller did not show one) and
the new value. A runtime fact goes to its runtime on that entity's own
connection and generation; nothing in the CLI writes around World again.

`herdr-world --help` shows the four groups in about 25 lines; server options
move to `serve --help`. An agent needs 19 of the 29 words (Talk, Any thing,
Kinds); the rest are for running World on a computer.

## Reply shape and exit codes

Every command prints the existing JSON envelope with `--json` and one plain
line otherwise. Exit codes:

| Code | Meaning | Repeat? |
|---|---|---|
| 0 | done (or recorded, for a pending owner grant) | — |
| 1 | unavailable: World or the runtime could not be reached; nothing happened | yes |
| 2 | usage: unknown command, bad option, or a removed old name | fix the command |
| 3 | refused: World checked and said no, with the reason | no, unless the reason changes |
| 5 | timed out waiting (`agent wait`, `ask wait`); nothing was changed | yes |
| 6 | recorded but not delivered (today's `ask` meaning, kept) | no |
| 7 | **uncertain**: it may have happened; read before repeating | read first |

Exit 7 replaces #1507's use of 1 for "may have happened", which an agent could
not tell from a plain failure that is safe to retry. The JSON carries
`outcome: "uncertain"` and the attempt ID, so `show` on that ID tells what
World later observed.

## The verb list

Each CLI verb in `server/src/verbs/` gains: its group (Talk, Any thing, Kinds,
This computer), a one-line synopsis, short help (one screen at most), its
completion values, whether it is in the agent guide, `ownerGrant: true` for
rule 6, and `oldNames` with a removal release. Help, shell completion, the
generated agent guide section and the permission check read only this list.
A registry test fails when a command is reachable but not listed, or listed
but not reachable. Verb names already stored in history, permissions and
coverage records stay; only the typed words change.

## Step 1: agent verbs on every connected runtime

Two PRs. The first changes nothing: `ls agents` (also `agent ls`),
`runtime ls`, `agent read` and `agent wait`. The second adds `agent send` and
`agent start`. `agent` is its own feature folder with its own help, as
`memory`, `usage` and `open` are, so it does not wait for step 2's renames.

- **Who may.** Any agent World has verified (owner decision 12-14). An
  unverified caller is refused with the reason. Holding the Town master seat
  adds no power. The owner's own terminal is verified the same way.
- **Which runtimes.** Every connection World holds: the local Herdr TUI, local
  herdr-core and herdr-core or Herdr reached over SSH, as the browser's Start
  does today. An agent started on another computer runs on World's own
  connection to it; its own `ask` and `result` reach home only after step 4.
- **Binding.** World resolves the address once, records connection ID,
  generation and the agent's terminal at admission, and fences the effect on
  them. A changed generation, an offline host or a moved agent refuses; World
  never falls back to another connection. Failed-host cached rows are shown
  stale and are never actionable.
- **`ls agents`** returns the census World already publishes in
  `world.snapshot` (names, status through `publishedStatus`, room, harness),
  with the agent URI as the target. A connection that cannot be observed is
  reported as incomplete coverage.
- **`agent read`** returns the visible screen only, bounded by `--lines`,
  through the runtime's read port. It never reads scrollback or transcripts.
- **`agent wait`** waits on runtime events, never by polling the screen.
  `--until` words: `settled` (default: not working for a short settle time),
  `ready` (accepting input), `idle`, `done`, `output TEXT` (literal new
  output). Default timeout 180 s; a timeout exits 5. Waits are released when
  they end or the agent retires.
- **`agent send`** sends one message once, with the sender's name and address
  in a fixed plain-text prefix (as answer delivery does, so text cannot become
  a command). It is refused for a blocked agent (one waiting on a permission
  prompt or question), for the caller's own terminal, and for a foreground
  program that answer delivery refuses (a shell, editor, pager and so on).
  History is written before the effect. A lost reply is exit 7 and is never
  repeated by World.
- **`agent start`** goes through `world.launch` with the task in the harness's
  start arguments, the same launcher and admission as the browser. It returns
  the child's URI once launch is confirmed, without waiting for it to be
  ready. World records the verified caller as the child's parent (the fact
  `stamp` and `spawned-by` set today). A lost launch reply is exit 7; World
  does not relaunch.
- **Harnesses.** `agent read`, `wait`, `send` and `start` work for every
  supported harness in `server/src/agent/chat-harnesses.ts`. A harness whose
  status World cannot read gets `settled` and `output` only, with `ready`,
  `idle` and `done` refused as "not supported for this harness"; the guide
  says which.

From #1389: refuse an ambiguous name and list the candidates; an incomplete
listing never proves a name is unique; read the visible screen only; its
stale-connection tests. Dropped: printing `CONNECTION/ADDRESS` (still accepted
as input). Main already has the list and read ports.

From #1507: one attempt, never repeated; history before the effect; refuse
blocked agents and yourself; event-based waits. Dropped: its own start path
(use `world.launch`) and its CI repairs.

*Passes when* a coordinating agent works a day without typing `herdr agent …`
or `hc …`, on both runtimes and two computers.

## Step 2: one verb list, new names, short help

One PR, no new powers. The old-to-new map:

| Today | Becomes |
|---|---|
| `ask`, `ask answer`, `ask withdraw`, `result`, `open`, `undo`, `ls` | same |
| `ask get ID` · with `--wait` | `show ID` · `ask wait ID` |
| `ask ls`, `result ls` | `ls asks`, `ls results` |
| `whoami` | `show me` |
| `history --actor A` | `ls changes --by A` |
| `harnesses` | `ls harnesses` |
| `usage --group-by agent` | `show usage --by agent` |
| `shipyard list` · `show REPO` | `ls projects` · `show project:REPO` |
| `weather` · `location` · `on`/`off` | `show weather` · `config set weather.place=…` · `weather.on=yes` |
| `task-summary "TEXT"` | `set me doing="TEXT"` |
| `spawned-by P` · `stamp C P` | `set me parent=P` · `set C parent=P` |
| `agent-checkout PATH --pr URL` | `set me checkout=PATH pr=URL` |
| `colour set T teal` · `colour reset` · `board card colour` | `set T colour=teal` · `colour=default` |
| `town desk move T --onto D --herdr` | `move T --onto D` |
| `board card pin`, `unpin`, `move`, `group`, `ungroup` | `card …` |
| `board element put`, `read`, `delete`, `list`, `types` | `card put`, `read`, `rm` · `ls cards` · `ls card-kinds` |
| `memory list`, `create`, `update`, `delete` | `memory ls`, `write`, `rm` (`search`, `read` stay) |
| `group`/`pod`/`team` `create`, `list`, `show`, `delete` | `crew new` · `ls crews` · `show crew:X` · `crew rm` |
| … `add`, `lead`, `reviewers` · `remove` | `seat give` · `seat free` |
| … `now` · `promote` | `crew queue` · `crew new --from TEAM` |
| … `add` to a room or desk | `move AGENT --to ROOM` |
| `connections list`, `add`, `discover`, `test`, `remove`, `set-default` | `host ls`, `add`, `scan`, `test`, `rm`, `default` |
| `herdr setup`, `status`, `upgrade` | `runtime setup`, `status`, `upgrade` |
| `integration install`, `uninstall`, `status`, `sync` | `harness connect`, `disconnect`, `ls`, `sync` |
| `url` · `auth show`, `rotate`, `revoke-sessions` | `login url` · `login show`, `rotate`, `sign-out` |
| `rollback` · `push test` | `update --undo` · `doctor --push` |
| `service reload` | `service restart` (always re-reads the definition) |
| `config`, `doctor`, `update`, `completion`, other `service` verbs | same |

Disappears: `group import` (a one-time move from an old table); `--herdr` on
desk moves (every change now goes to its source; closing a room with its last
desk still needs `--allow-close-room`); `shipyard demo`, `memory demo` and
`usage --fixture` leave the public help (test tools); `agent report-parent`
from #1835, before it is built (`result` does its job, open question 2).

### Phase-out of old names

The owner asked for no old-name support, or at most a short phase-out that
prints "use X instead" and a removal date. Every old name, typed or called by
another program, gets the same bounded window. Call R the release that ships
the new names:

- **R: notice.** Old names act as their new command, with one stderr line:
  `herdr-world: "task-summary" is now "set me doing=…"; the old name stops
  working in R+1.` Stdout and its JSON do not change.
- **R+1: refusal.** Old names exit 2 without acting and print the new command,
  so an old prompt or script gets corrected rather than failing silently.
- **R+2: gone.** The line is removed; an old name is an unknown word.

Names other programs call follow the same window; no name stays hidden:

- `herdr setup|status|upgrade` and `integration sync` are called by the
  updater (`server/src/cli/update-finish.ts` runs them on the *new* program),
  the install script (`scripts/install-herdr-world.sh`) and the Homebrew
  bootstrap and launcher (`scripts/homebrew-herdr-bootstrap.sh`,
  `scripts/homebrew-launcher.sh`). The PR that adds the new names switches all
  of them to `runtime …` and `harness sync`. A test collects every
  `herdr-world` command these files run and fails on an old name.
- The install scripts may install an older pinned release. They talk to each
  release in its own words: for a release before R they call the old names on
  that old program, which has no new names. That is not an alias in World;
  World's own CLI accepts nothing old after R+1.
- An older World updating itself runs `herdr upgrade` and `integration sync`
  on the new program, and its updater prints what the program wrote. Updating
  from before R to R prints the R notice. Updating from before R straight to
  R+1 or later gets the refusal: the old updater shows the exit-2 line naming
  `runtime upgrade` and `harness sync`, and the update itself is already
  installed. `doctor` on the new program reports a runtime or harness
  integration older than the program and names the same two commands. So the
  window ends at R+1 for every caller, and a skipped release costs one
  printed next step, never a broken install.
- Bare `herdr-world` keeps running the server. It is the documented default
  form of `serve`, not an old name; `service install` writes `serve` into new
  service definitions.

- **No aliases for guesses.** `list` for `ls` or `get` for `show` would be a
  second name forever; instead an unknown word exits 2 and suggests the
  closest listed verb.
- The crew program and the World skill switch to the new names in the same
  PR that adds them.

*Passes when* every command in today's World skill still gives the same JSON
under its new name, and `ask --help` fits on one screen.

## Step 3: returns and the wake rule

### The assignment

`--task ID` on `agent send` or `agent start` makes the handover an
**assignment**: *this task, given to this agent, answer owed to the giver's
seat, optionally by this time (`--by`)*. World records it in the same
transaction as the send or launch history entry, before the effect. Fields:

- `id` (`as-…`), the caller's task ID, the giver (agent URI plus the seat
  binding: connection ID, generation, terminal, harness session evidence when
  known), the taker (agent URI; for `start`, filled when launch is confirmed),
  `by`, created time from the injected clock, and state.
- States describe the handover, not the reading:
  - `uncertain`: the send or launch may not have happened (exit 7). It is
    shown, counts toward the cap and is never late.
  - `open`: the handover happened and more is expected (no result yet, or
    the latest result is `blocked`).
  - `closed`: the latest result is `done` or `failed`.
  - `withdrawn`: the giver or the owner closed it; later results are kept
    as unassigned results and wake nobody.
- A send or start that was refused records no assignment. One that is
  uncertain records it as `uncertain`. For an uncertain `start` the taker is
  not known yet; the launch carries the attempt ID, so when World later
  observes the agent that attempt launched, it fills in the taker. A matching
  result also proves the handover happened and moves the assignment to `open`
  or `closed` by its status.
- A giver may hold at most 64 `open` or `uncertain` assignments; the next
  `--task` is refused with the count. Assignments are never trimmed automatically; the owner
  clears closed ones from History like other ledger records.

`why THING` (first version) answers for a result or agent: who handed it over,
with which task, and when.

### The result

`result "SUMMARY" --task ID` is unchanged for the reporter. A result
**matches** an assignment when the assignment has that task ID, is not
`withdrawn`, and the reporter is its taker (for an uncertain `start`, the
agent its launch attempt is later observed to have started). Matching does not
depend on earlier results or on whether they were read, so `blocked` then
`done` both match.

Each matching result is either a repeat or a new **occurrence**. The result is
keyed by (task, reporter): a repeat with the same status returns the recorded
result and is not news; a changed status (`blocked` then `done`, or `done`
then `failed`) is a new occurrence with its own ID (`r-…`) and is news. A new
occurrence updates the assignment's state by its status (`blocked` keeps or
makes it `open`; `done` and `failed` make it `closed`).

Each occurrence has its own reading state, `unread` → `acknowledged`,
separate from the assignment's state. Acknowledging one occurrence never
acknowledges another, earlier or later. A result for a task nobody assigned
is kept as today and wakes nobody.

### The wake

Every new occurrence that matches an assignment is owed to the giver's seat
and starts `unread`. World commits one **wake intent** for the giver's seat in
the outbox, covering the unread occurrences owed to that seat (by reference,
not copying their text). Dispatch uses the same checked delivery owner answers
use:

- **Checked.** Before typing, World rechecks the giver's qualified terminal,
  connection, generation and session evidence, and the current foreground
  program (shells, editors and the other refused programs get nothing). The
  message is a fixed plain-text line, for example `World: result for task
  T-12 from reviewer-2 (done). Read it: herdr-world show r-…`, so result text
  never becomes a command and the giver reads the full result through World.
- **Kept until acted on.** An occurrence stays unread until the giver acts on
  it: `show` on that result acknowledges that occurrence; `ls results --owed
  me` acknowledges each occurrence it printed; a blocking `agent wait` or
  `ask wait` acknowledges each occurrence it wrote to stdout, after writing
  it, as `ask --wait` acknowledges an answer. A wake settles when every
  occurrence it covers is acknowledged. If all of them are read before
  dispatch, it settles with no typing. An offline host keeps it pending; an
  outage is not a refusal.
- **Capped.** At most one wake is pending per giver seat. A new occurrence
  that arrives before the pending wake is dispatched joins it, and the line
  says how many (`3 results for you`). One that arrives after the wake was
  typed waits, unread; when the pending wake settles and unread occurrences
  remain, World commits the next wake for them. So the giver is told about
  every occurrence, never more than one line at a time. Each wake is
  attempted once; a possible send is never repeated.
- **No news, no wake.** Only a new occurrence is news. A repeated result, a
  result on a `withdrawn` assignment, an overdue `--by`, a status poll or an
  empty interval wakes nobody; an overdue `open` assignment is shown as late
  in `ls assignments` and on the giver's desk.
- **Duplicate-safe.** Every dispatch attempt has its own ID, stored before
  the send. A claim precedes the checks; a crash after the claim alone may be
  reclaimed; any doubt after dispatching becomes `uncertain` and waits for an
  authorized decision. A click on a "Deliver" button and an automatic press
  race on the same claim, so the wake is sent once.
- **No live seat: Needs you.** If the giver's seat has no live holder (the
  terminal ended, the generation changed or the session differs), nothing is
  typed anywhere else: the result waits in Needs you for the owner. When the
  owner, or a seat command, gives that seat to a new holder, what waited is
  released to the new holder as one wake covering every occurrence still
  unread. A live seat never sends its results to Needs you.

First the wake is pressed by a **Deliver** button on the result in Needs you
and on the giver's desk; once that is used, World's own tick presses it under
the same claim. This is build step 1 of the World primitives research
(returns), with its pass test: a coordinating agent gets three results while
idle; a `blocked` result read, then `done` for the same task, wakes it again;
a service restart loses nothing; a click and the tick racing send once;
a new holder of the seat gets what the old one missed.

### What World publishes

Assignments and pending wakes join the World object: derived on the service,
published in `world.snapshot`, shown the same in Town, Desk, Board, Needs you
and the CLI (`ls assignments`, `show me`), and covered by a case in
`server/src/world/world-cross-view.test.ts`. No view keeps its own copy.

## Crews: launched through World, not by a rule

Owner direction (12-29): a rule that asks an agent to remember how to launch
a crew is not reliable. Starting a crew, or launching an agent into a crew,
is a World mechanism: a CLI verb the World skill teaches, plus a harness hook
that checks agent launches. This is designed here so steps 1 to 3 leave room
for it; it is built in step 5 and needs step 3's `--task`.

### The verbs

- `crew start CREW --project P` starts a crew of a crew type the owner has
  switched on. World launches each of the type's seats through `world.launch`
  (the same launcher and admission as `agent start`), records each child as
  its seat's holder and the caller as their parent and as the crew's starter,
  and returns the crew's address and each seat's agent URI. `crew stop CREW`
  frees its seats; ending the agents stays with their runtimes (no
  `agent stop`, see Non-goals).
- `agent start --seat crew:NAME/SEAT "TASK" [--task ID]` fills one free seat.
  The seat decides the harness or profile, room and project; giving another
  harness or profile is refused. On confirmed launch the child holds the seat.
- `crew:NAME/SEAT` is an address: it resolves to the seat's live holder, so
  `agent send crew:review/lead "…" --task T-12` reaches whoever holds it.

### How a lead hands work to a crew

1. The lead (any verified agent, often the Town master) runs
   `crew start review --project P`, or `ls crews` to find a running one.
2. It hands each piece of work with `--task`: to a held seat with
   `agent send crew:review/SEAT "…" --task T-12`, to a free seat with
   `agent start --seat crew:review/SEAT "…" --task T-12`, or to the crew's
   queue with `crew queue review ITEM` for whichever seat takes it next (the
   seat that takes it is recorded as the taker).
3. Each `result` comes back to the lead's seat through step 3's wake. The lead
   never watches a screen and never needs another rule.

The World skill teaches exactly these commands, generated from the verb list
like the rest of its text.

### The launch hook

World's harness integration installs a **launch hook** into each harness that
can run a hook before a tool call, the same way it installs the World skill
and Claude's chained status line today: `harness connect` and `harness sync`
install it, `harness disconnect` removes it, it is chained with the user's own
hooks and never replaces them (world-harness-integration, "Coexistence with
Herdr and the user"). Each harness's entry in `shared/harnessRegistry.ts`
declares whether its harness can run such a hook; a harness that cannot is
marked not supported with the reason, and the guide says so.

The hook holds no rules of its own. It passes the tool call to World
(`herdr-world` over the caller's verified identity) and does what World
answers:

- **Allow** a launch through World's own verbs (`agent start`, `crew start`).
- **Refuse, naming the World command**, when an agent that holds a crew seat
  launches an agent another way: a runtime's own tool (`herdr agent start`,
  `hc` and the like) or the harness's hidden subagent tool. The refusal text
  is the command to use instead, for example `use: herdr-world agent start
  --seat crew:review/fixer "…"`.
- **Allow** other launches by agents outside a crew, as in step 1.

An agent World launched into a seat carries the seat in its launch
environment, so the hook knows it is in a crew without asking World. When
World cannot be reached, the hook refuses launches from a seat (fail closed)
and allows the rest.

### What World refuses

Each with exit 3 and the reason, before any effect:

- `crew start` for a crew type the owner has not switched on (switching one on
  is an owner grant, rule 6, and goes to Needs you), or beyond the owner-set
  limits: crews running at once, agents per crew, and which projects.
- `agent start --seat` for an unknown crew or seat, a seat with a live holder
  (free it first with `seat free`), or a harness or profile other than the
  seat's.
- `--seat` or `seat give` for the Town master seat: an owner grant (rule 6).
- A launch by a crew seat's holder that would exceed its crew's agent limit.
- Through the hook: a crew seat's holder launching an agent around World.
- An unverified caller, as for every agent verb.

## Later steps (listed only)

4. **Agents on computers without World**: #1647's line, so their `ask` and
   `result` come home; then `agent wait --children` and the Town master guide
   (reusing #1508's install and never-overwrite rules).
5. **Rules, crews and packs**: `explain`, `press`, `pause`, `resume`,
   `pack`, and the crew verbs and launch hook designed above.
6. **World sync**, then `ask --to` an agent in another World.

Each is its own OpenSpec change, written to this grammar.

## Surfaces

- **CLI**: every command in the tree; help, completion and errors from the
  verb list; exit codes above.
- **Browser** (Town, Desk, Board, Spaces): assignments on the giver's and
  taker's desks, late marks, the Deliver button, results waiting in Needs you,
  owner-grant requests (rule 6) in Needs you; all read from `world.snapshot`.
- **herdr-app view** (the Herdr desktop app, a peer view of each core's
  `herdr-app` document): `agent start` into a core room places the desk in
  that document as the browser's Start does, and `set name=…` and `move` on
  core rooms and desks go through the same versioned document intents. The
  app does not read World, so assignments and late marks are not shown there;
  a wake is typed into the giver's terminal and so is visible in the app too.
- **Skills**: the World skill for every supported harness teaches Talk, `ls`,
  `show`, `set` and `agent`, generated from the verb list, and points to
  `--help` for the rest; the Town master guide comes in step 4. Step 5 adds
  the crew handover commands to the skill and the launch hook to each harness
  that can run one, both installed through World's harness integration.

## Verification plan

This change is design only. When built:

- Step 1 adds no new ordering: each verb is one fenced attempt under existing
  connection, generation and occupant fences; covered by unit tests with fake
  runtime ports, and the existing `quint/binding-resolution.qnt` and
  `quint/runtime-control.qnt` for binding and fencing.
- Step 3 adds ordering and recovery (assignment before effect, claim before
  checks, one pending wake per seat, seat hand-over releasing waited wakes,
  click/tick race). It extends `quint/effect-recovery.qnt` with the wake
  intent and seat hand-over, with an adapter case per scenario in the spec,
  including a `blocked` occurrence acknowledged before a later `done`.
- Step 5's crew launches reuse `world.launch` admission; the hook's answers
  are unit tests over the decision (seat or not, World reachable or not) with
  fake harness tool calls, per supported harness.

## Open questions

1. **Release timing.** On 12-14 the rule was: the agent CLI, the Town master
   guide and `ask --to` ship together once World sync exists. Steps 1 to 5 work
   without sync. *Recommendation:* release each step once it has been used
   internally, and hold only `ask --to` another World for sync. Until the
   owner says so, the 12-14 rule stands and these builds stay internal.
2. **Does `result` replace `agent report-parent`?** *Recommendation:* yes. An
   agent reports once and World knows who is owed it; the 12-14 checks stay.
   On a computer without World it reports "not confirmed" until step 4.
3. **Do Pods and Teams become crews?** *Recommendation:* yes: a Pod is a crew
   with seats and no rules yet, and one name ends the `group`/`pod`/`team`
   split. The 12-26 crew study suggested keeping Pods separate; if the owner
   prefers that, step 2 keeps `pod` as a kind and only renames the verbs.
4. **May World store assignments in the existing `world.sqlite`?** Step 3
   needs one new record (above). *Recommendation:* yes, one `assignments`
   table in `world.sqlite` beside `results`, owned by the questions/results
   store, listed in `server/src/storage/catalog.ts`, never trimmed
   automatically; wake intents use the existing `outbox`. Step 3 is not built
   without this approval.
5. **May an agent start a crew on its own?** *Recommendation:* only crew
   types the owner has switched on, within owner-set limits (crews at once,
   agents per crew, which projects); switching a crew type on is an owner
   grant (rule 6). An agent may start agents one at a time without this, as
   in step 1. Either way the launch goes through `crew start` or
   `agent start --seat`, and the launch hook refuses other routes from a
   crew seat (see Crews).
6. **How long is the phase-out?** *Recommendation:* one minor release with the
   "use X instead" line, then exit 2 with the new name for one more, then
   gone, for every old name including those the updater and installers call;
   their callers switch to the new names in the same PR.

## Considered and left out

- **Aliases for common guesses** (`list`, `get`, `whoami`): each is a second
  name to keep; the "did you mean" line does the same job.
- **Keeping every old name forever**: the owner ruled it out.
- **An `admin` prefix**: `update`, `service` and `doctor` are where people
  look; grouped help solves the same problem.
- **`do send agent`**: `agent send` is easier to guess; `ask`, `result` and
  `set me` cover what a `report` verb would.
- **Waking on lateness**: an overdue assignment is shown, not typed into a
  terminal; a reminder that brings no news breaks "no news, no wake".
