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
prints "use X instead" and a removal date. So:

- **Typed names** (people and agents) work for one minor release after the new
  names ship, with one stderr line: `herdr-world: "task-summary" is now "set me
  doing=…"; the old name stops working in 0.N.` Stdout and its JSON do not
  change. From that release they exit 2 and still print the new command, so an
  old prompt gets corrected rather than failing silently. Then the line is
  removed too.
- **Names other programs call** stay hidden from help, without the stderr
  line: `herdr setup|status|upgrade`, `integration sync` and starting with no
  command. An older World updating itself runs `herdr upgrade` and
  `integration sync` on the *new* program (`server/src/cli/update-finish.ts`),
  and the install script calls `herdr status` and `integration sync`. They are
  removed only when no supported release still calls them; a test collects
  them from the installers and the updater.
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
- States: `open` → `answered` (a result arrived) → `delivered` (the giver
  acknowledged it) — or `withdrawn` (the giver or owner closes it) — or
  `uncertain` (the handover itself was uncertain; shown, never a wake).
- A send or start that was refused records no assignment. One that is
  uncertain records it as `uncertain`; a later matching `result` still
  answers it.
- A giver may hold at most 64 open assignments; the next `--task` is refused
  with the count. Assignments are never trimmed automatically; the owner
  clears closed ones from History like other ledger records.

`why THING` (first version) answers for a result or agent: who handed it over,
with which task, and when.

### The result

`result "SUMMARY" --task ID` is unchanged for the reporter. When the reporter
holds an open assignment for that task, World links the result to it and the
assignment becomes `answered`. The result is keyed by (task, reporter): a
repeat with the same status returns the recorded result and is not news; a
changed status (for example `blocked` then `done`) is a new occurrence and is
news. A result for a task nobody assigned is kept as today and wakes nobody.

### The wake

When an assignment becomes `answered`, World commits one **wake intent** for
the giver's seat in the outbox, referencing the result occurrence (not copying
its text). Dispatch uses the same checked delivery owner answers use:

- **Checked.** Before typing, World rechecks the giver's qualified terminal,
  connection, generation and session evidence, and the current foreground
  program (shells, editors and the other refused programs get nothing). The
  message is a fixed plain-text line, for example `World: result for task
  T-12 from reviewer-2 (done). Read it: herdr-world show r-…`, so result text
  never becomes a command and the giver reads the full result through World.
- **Kept until acted on.** The wake stays pending until the giver acts on it:
  `show` on the result, `ls results --owed me`, or a blocking
  `agent wait`/`ask wait` that writes it to stdout and then acknowledges it,
  as `ask --wait` acknowledges an answer. Reading it before dispatch settles
  the intent with no typing. An offline host keeps it pending; an outage is
  not a refusal.
- **Capped.** At most one wake is pending per giver seat. Results that arrive
  while one is pending join it, and the line says how many (`3 results for
  you`). Each wake is attempted once; a possible send is never repeated.
- **No news, no wake.** Only a new result occurrence is news. A repeated
  result, an overdue `--by`, a status poll or an empty interval wakes nobody;
  an overdue assignment is shown as late in `ls assignments` and on the
  giver's desk.
- **Duplicate-safe.** Every dispatch attempt has its own ID, stored before
  the send. A claim precedes the checks; a crash after the claim alone may be
  reclaimed; any doubt after dispatching becomes `uncertain` and waits for an
  authorized decision. A click on a "Deliver" button and an automatic press
  race on the same claim, so the wake is sent once.
- **No live seat: Needs you.** If the giver's seat has no live holder (the
  terminal ended, the generation changed or the session differs), nothing is
  typed anywhere else: the result waits in Needs you for the owner. When the
  owner, or a seat command, gives that seat to a new holder, what waited is
  released to the new holder as one wake. A live seat never sends its results
  to Needs you.

First the wake is pressed by a **Deliver** button on the result in Needs you
and on the giver's desk; once that is used, World's own tick presses it under
the same claim. This is build step 1 of the World primitives research
(returns), with its pass test: a coordinating agent gets three results while
idle; a service restart loses nothing; a click and the tick racing send once;
a new holder of the seat gets what the old one missed.

### What World publishes

Assignments and pending wakes join the World object: derived on the service,
published in `world.snapshot`, shown the same in Town, Desk, Board, Needs you
and the CLI (`ls assignments`, `show me`), and covered by a case in
`server/src/world/world-cross-view.test.ts`. No view keeps its own copy.

## Later steps (listed only)

4. **Agents on computers without World**: #1647's line, so their `ask` and
   `result` come home; then `agent wait --children` and the Town master guide
   (reusing #1508's install and never-overwrite rules).
5. **Rules, crews and packs**: `explain`, `press`, `pause`, `resume`,
   `crew start`, `agent start --seat`, `pack`.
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
  `--help` for the rest; the Town master guide comes in step 4.

## Verification plan

This change is design only. When built:

- Step 1 adds no new ordering: each verb is one fenced attempt under existing
  connection, generation and occupant fences; covered by unit tests with fake
  runtime ports, and the existing `quint/binding-resolution.qnt` and
  `quint/runtime-control.qnt` for binding and fencing.
- Step 3 adds ordering and recovery (assignment before effect, claim before
  checks, one pending wake per seat, seat hand-over releasing waited wakes,
  click/tick race). It extends `quint/effect-recovery.qnt` with the wake
  intent and seat hand-over, with an adapter case per scenario in the spec.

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
   types the owner has switched on, within owner-set limits (how many at once,
   which projects); switching a crew type on is an owner grant (rule 6). An
   agent may start agents one at a time without this, as in step 1.
6. **How long is the phase-out?** *Recommendation:* one minor release with the
   "use X instead" line, then exit 2 with the new name for one more, then
   gone; program-called names stay hidden until no supported release calls
   them.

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
