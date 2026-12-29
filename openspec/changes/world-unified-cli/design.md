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
- checked answer delivery: the occupant and foreground-program checks and
  the fixed plain-text prefix that `agent send` and `ask --to` reuse
  (ask-answer-delivery);
- `ask` and `result` with their stored rows, which this change keeps as they
  work today apart from the new `ask --to`;
- SSH connect as it is today: World holds a connection to each added host and
  reaches its runtimes over it.

Earlier work this design replaces or narrows: #1386 and #1387 (agent CLI
issues), #1389 (list and read), #1507 (send, wait, start), #1508 (Town master
guide), #1835 (`townmaster-cli-redesign`, an earlier agent CLI design) and
#1647 (`world-remote-agents`, agents on other computers).

## Goals and non-goals

Goals:

- one grammar small enough to guess, used the same way by people and agents;
- agent verbs that work on every runtime World is connected to, local and
  over SSH, without naming the runtime;
- old names leave quickly and visibly;
- leave room for the extensions that come after the CLI (returns and the
  wake rule, crews and seats, packs, harness adapters) without building any
  of them here.

Non-goals:

- passing `herdr` or `hc` commands through World: panes, splits and keys stay
  in the runtimes' own tools;
- `agent stop` (ending someone else's agent is the costliest mistake here; if
  it is ever added, only for agents the caller started);
- a general `do`, `report` or `apply FILE` verb; an `admin` prefix;
- new runtime powers in step 2; it only renames and regroups;
- returns and the wake rule, crews, seats, packs and per-harness adapters:
  see [Later: extensions](#later-extensions). `ask` and `result` work as
  they do today, plus `ask --to` an agent on a connected host;
- World sync: deferred (owner 12-29). Only Worlds this World is not
  connected to wait for it.

## The grammar

**In one sentence:** you type a verb, then the thing it acts on, then any
facts: `herdr-world VERB THING [FACT=VALUE | --flag value ...]`, for example
`herdr-world agent send agent:builder@mac "Rebase on main"` or
`herdr-world set @me doing="Checking the login fix"`.

The six rules, plainly:

1. **Everything has a name you can type.** It is always `kind:name`, with
   `@host` added when the name alone could mean things on two computers
   (`agent:builder@mac`), and `@me` for yourself. `ls` prints these names and
   every command takes them. See [Names](#names-one-form-for-every-thing).
2. **Verbs every kind has come first; verbs one kind has come after the
   kind.** `show @me`, `set room:Ops colour=teal`, but `agent send` and
   `memory search`. Listing works both ways: `ls agents` is `agent ls`, and
   `ls runtimes` is `runtime ls`.
3. **You never type what World already knows.** No connection IDs,
   generations or terminal numbers: World looks them up when it accepts the
   call and refuses if they change before it acts. `--connection` stays only
   to pick between things with the same name.
4. **Every command answers the same way.** One plain line, or the same JSON
   envelope with `--json`, and one exit code from a short table; exit
   **7 means "uncertain: it may have happened, read before repeating"**
   (see below).
5. **One list of verbs explains everything.** Help, shell completion, the
   agent guide and the permission check all read the verb registry, and help
   says in plain words what each verb and flag does, when to use it, and gives
   an example. `help ask` (or `ask --help`) prints only `ask`.
6. **Some things only the owner may grant.** World cannot tell the owner
   from an agent in a plain terminal, so a grant only the owner may give
   becomes a request in Needs you that the owner confirms there. No verb in
   steps 1 and 2 is such a grant; the first ones come with the extensions
   (see [Later: extensions](#later-extensions)), and the reply shape leaves
   room for them.

## Names: one form for every thing

Owner decisions (12-29): every thing uses one short form, `kind:name@host`,
with `@host` optional when the name is unique; yourself is `@me`; there is no
separate `@name` shorthand and no older prefix; the short form mirrors the
canonical `agent://` URI so the two read the same way; and every other kind's
canonical form is the locator its source already gives it (no `world://`).

### The short form people type

```
kind:name[@host]          agent:builder@mac   room:Ops@linux   project:herdr-world   group:reviewers
@me                       the verified caller itself
```

- **kind** is one of the kinds `ls` lists: `agent`, `desk`, `room`, `host`,
  `runtime`, `project`, `group`, `ask`, `result`, `change`, `card`,
  `memory`, `harness`, `profile`, plus `pr`, `release`, `issue` and `file`,
  which the [locator table](#the-canonical-form-the-sources-own-locator)
  also maps. Extensions add their own kinds to the same
  form (see [Later: extensions](#later-extensions)). The kind is always written, also after a kind verb
  (`agent read agent:builder`): one form everywhere is easier to guess than a
  rule about when it may be dropped, and completion fills it in.
- **name** is the thing's current name as World publishes it
  (`shared/worldNames.ts`), or its permanent ID. Things that only have an ID
  use it as their name: `ask:q-7f3a`, `result:r-12`, `change:c-91`. A name
  may hold one `/` for a part of a thing (reserved for later kinds such as a
  seat in a crew); no kind in steps 1 and 2 uses it. A name with spaces or other
  characters is quoted for the shell: `room:"Release prep"`.
- **@host** is World's host label: the label of a connection World holds, as
  `ls hosts` prints it (`local`, `mac`, `linux`), chosen by the owner when the
  host is added. It is never a hostname, address, SSH alias or user name; the
  SSH target is the host's canonical locator, which stays local (see
  [Privacy of locators](#privacy-of-locators)). `@host` is only for things that live on one
  computer (agents, desks, rooms, runtimes and a project's checkout there);
  World-wide things (groups, asks, results, changes, cards, memory) refuse
  it.
- **@me** is the verified caller: its agent, or its desk when no agent is
  running there. An unverified caller is refused, never guessed from the
  current directory or terminal.

World prints every thing in this form, in plain output and in `--json`
beside its canonical locator (shown only to the local caller, see
[Privacy of locators](#privacy-of-locators)), so anything printed can be
copied into the next command.

### The canonical form: the source's own locator

Owner decision (12-29): there is no new `world://` scheme. A thing's
canonical form is the locator its source of record already gives it, since
almost everything already has one (a pull request URL, a remote URL, an SSH
target, a path). `agent://` stays for agents, the one kind no source names.
Records (history, results, groups) keep the canonical locator, never the
short name, because names change and a host label means something only
inside one World.

| Kind | Short form | Canonical locator (its source of record) |
|---|---|---|
| agent | `agent:builder@mac` | its agent URI, `agent://w-<world>.world.internal/a-<id>` (#1647, draft-narvaneni-agent-uri-04): home World and permanent agent ID, never a name, host, connection or terminal |
| room | `room:Ops@mac` | the runtime's own identity: World's connection ID plus the Herdr workspace ID, or the herdr-core `herdr-app` space ID |
| desk | `desk:review@mac` | the runtime's own identity: connection ID plus the Herdr tab or pane ID, or the herdr-core terminal ID |
| runtime | `runtime:herdr@mac` | World's connection ID for that runtime (the generation is recorded beside it at admission, as a fence, not as part of the name) |
| host | `host:mac` | its SSH target from the connection profile (an OpenSSH alias or `user@host`); `local` for this computer |
| project | `project:herdr-world` | its repository's remote URL; a checkout on one host (`project:herdr-world@mac`) adds its path there |
| pr | `pr:herdr-world#12` | its forge URL |
| release | `release:herdr-world#v1.2.0` | its forge URL |
| issue | `issue:ABC-12` | its Jira URL |
| file | `file:docs/notes.md@mac` | its path on that host |
| memory | `memory:review-notes@mac` | the harness memory file's path on its host |
| harness | `harness:claude` | its ID in the harness registry (`server/src/agent/chat-harnesses.ts`) |
| group, ask, result, change, card, profile | `group:reviewers`, `ask:q-7f3a` | World's existing ID for the thing it owns (`world.sqlite`, the Board document, `settings.json`) |

A `file:` name is a path and may hold any number of `/`; for every other
kind the one-`/` rule above applies. `pr`, `release`, `issue` and `file`
are values in steps 1 and 2 (`set @me pr=…`, `--cwd`, `open`), so the table
fixes their form now; their own verbs come with later changes.

Mapping, both ways:

- **Short to canonical.** `agent:builder@mac`: World takes the connection
  labelled `mac`, finds every agent published there whose name is `builder`,
  and if exactly one matches (and every connection that could hold one is
  observed), returns `agent://w-k3m9p2xa.world.internal/a-7q2c`.
  `agent:builder` without `@mac` does the same across every host.
  `agent:a-7q2c` names the ID directly and survives renames. Every other kind
  resolves the same way to its locator in the table, from the thing World
  publishes.
- **A locator is accepted as it is.** A full agent URI, a pull request or
  release URL, a remote URL, a Jira URL or a path may be typed where a name
  is expected, and World resolves it to the thing it publishes; one it does
  not know exits 3.
- **Canonical to short.** World looks up the thing by its locator, takes its
  current published name and host label, and prints `agent:builder` if that
  name is unique in this World, otherwise `agent:builder@mac`, otherwise the
  ID form (`agent:a-7q2c`).
- An agent from another World (after World sync, a later step) prints with
  that World's label as well; its form is part of that change.

### Privacy of locators

Some locators hold private hosts, user names or paths: a host's SSH target,
a file or checkout path, a private repository's remote URL, a runtime's
socket. They stay local. World keeps them in its own stores and prints them
only to the local CLI caller (`--json`, `show`); it never publishes them,
never writes them to shared or tracked files, logs or Herdr metadata that
leaves the computer, and never sends them to another service, another World
or a forge (PR bodies, comments). The short form is the shareable name: its
`@host` is World's label, never the SSH target, so `agent:builder@mac` can be
pasted anywhere. The agent URI is shareable by design: its authority and
path hold only opaque IDs.

### Ambiguous, renamed and missing names

- **Ambiguous: refuse and list, never guess.** A name that matches more than
  one thing exits 3 and lists every match in its shortest unique form with
  its canonical locator, for example `agent:builder@mac` and `agent:builder@linux`, or
  `agent:a-7q2c` and `agent:a-9x1d` for two `builder`s on the same host. A
  connection that cannot be observed makes the answer incomplete, and an
  incomplete listing never proves a name is unique.
- **Renamed.** The short form is looked up when World accepts the call and
  recorded as the canonical form, so a rename afterwards changes nothing
  already done. A name that matches nothing now exits 3; if history shows one
  thing had that name, the reason says what it is called now, and World still
  does not act.
- **Typos.** An unknown kind exits 2 and suggests the closest kind.

### Old address forms

`pane:`, `tab:`, `workspace:`, `terminal:`, `CONNECTION/ADDRESS`, bare names
and bare IDs (`q-7f3a`), the old Pod form `agent://<connection>/<name>` and
plain `me` follow the same phase-out as old command names (below): one
release that acts and names the new form, one that exits 2 naming it, then
gone. Old Pod addresses already stored are rewritten by #1647's lossless
migration; that is data, not a typed form.

## The tree

Marks: `=` same, `~` changed (renamed, merged or extended), `+` new. The
number is the build step.

```
Talk
=    ask "QUESTION" [--options a,b] [--owner-only] [--wait] [--key CAUSE]
+ 1  ask --to AGENT "QUESTION" [--options a,b] [--wait] [--key CAUSE]
=    ask answer ASK "TEXT"
=    ask withdraw ASK | --key CAUSE
~ 2  ask wait ASK [--timeout 10m]       was: ask get ID --wait
=    result "SUMMARY" --task ID [--status done|blocked|failed] [--pr N]
=    open THING [--chat|--terminal|--files] [--all] [--print]

Any thing
~ 2  ls [KIND]                          no kind: hosts, rooms, desks and agents
~ 2  show THING                         show @me · show ask:q-7f3a · show usage --by agent
~ 2  set THING FACT=VALUE ...           set @me doing="Checking the login fix"
~ 2  move THING --to ROOM | --onto DESK | --last
=    undo CHANGE
~ 2  help [VERB | TOPIC]                what a verb, flag or word means; same as VERB --help

Kinds
+ 1  agent read AGENT [--lines N]       its visible screen, as plain text
+ 1  agent wait AGENT [--until settled|ready|idle|done|output TEXT] [--timeout 180]
+ 1  agent send AGENT "TEXT"            one message, sent once, with your name on it
+ 1  agent start (--room ROOM [--cwd DIR] | --connection ID (--project P | --cwd DIR))
                 [--name NAME] [--reason WHY] (HARNESS | --profile PROFILE) "TASK"
~ 2  card put KIND ID --title T ... · card read ID · card rm ID
~ 2  card pin THING X,Y · unpin · move --by DX,DY · group THING --with THING · ungroup
~ 2  memory search "WORDS" · read · write · rm
~ 2  group new NAME · rm · add AGENT [--role lead|reviewer] · remove AGENT · now · promote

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
changes, projects, memory, harnesses, profiles and groups.

Facts for `set`: name, colour, status text, pinned, look and interest (all
already World commands, today used only by the browser), plus `doing`,
`parent`, `checkout` and `pr`, which replace `task-summary`, `stamp`,
`spawned-by` and `agent-checkout`. `set` sends a `world.command` and so takes
the same checks as a browser edit: the entity, field, the value the caller
last saw (read by World at admission when the caller did not show one) and
the new value. A runtime fact goes to its runtime on that entity's own
connection and generation; nothing in the CLI writes around World again.

`herdr-world --help` shows the four groups in about 25 lines; server options
move to `serve --help`. An agent needs 13 of the 23 words (Talk, Any thing,
Kinds); the rest are for running World on a computer. The extensions add
their words to these groups later; none is reserved in the tree now.

## Reply shape and exit codes

Every command prints the existing JSON envelope with `--json` and one plain
line otherwise. Exit codes:

| Code | Meaning | Repeat? |
|---|---|---|
| 0 | done | — |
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

The envelope stays open for named fields that later verbs add (for example a
task ID or `pending: true`); a caller ignores fields it does not know, and
no exit code is added for them.

## The verb list

Each CLI verb in `server/src/verbs/` gains: its group (Talk, Any thing, Kinds,
This computer), a one-line synopsis, its completion values, whether it is in
the agent guide, `oldNames` with a removal
release, and its **help text**, written for someone who has never seen World:

- `does`: one plain line saying what the verb does;
- `when`: one plain line saying when to use it (and, if it matters, when not);
- `example`: one real command with synthetic values;
- for each flag and argument: one plain line saying what it means and when to
  use it, and who can act on it when that is not the caller (for example who
  may answer an `--owner-only` ask);
- `replies`: the exit codes the verb can return, from the shared table.

Help, shell completion, the generated agent guide section and the permission
check read only this list. A registry test fails when a command is reachable
but not listed, or listed but not reachable, and when a verb or flag has no
`does` line or a verb has no example. Verb names already stored in history,
permissions and coverage records stay; only the typed words change.

### Help that explains meaning

`help VERB` and `VERB --help` print the same text: that verb only, on one
screen. `help` alone prints the four groups with each verb's `does` line.
`help TOPIC` explains the shared words that are not verbs, from the same list:
`help names` (the `kind:name@host` form, `@me`, the canonical locators and
which of them stay local),
`help replies` (the exit codes) and `help kinds` (each kind with
one line). An unknown word suggests the closest verb or topic.

Proposed `herdr-world help ask`:

```
ask: put a question to the owner, or to another agent, and get the answer back.
Use it when you need a decision you cannot make inside your task.
Do not use it to report progress; use `set @me doing=…` or `result`.

  herdr-world ask "QUESTION" [--to AGENT] [--options a,b] [--owner-only] [--wait] [--key CAUSE]
  herdr-world ask answer ask:ID "TEXT"
  herdr-world ask withdraw ask:ID | --key CAUSE
  herdr-world ask wait ask:ID [--timeout 10m]

  "QUESTION"      What you need decided, in one or two plain sentences.
  --to AGENT      Put the question to that agent (agent:name[@host]) instead
                  of the owner, on any computer World is connected to. Use it
                  when another agent knows the answer. Only that agent, or
                  the owner in Needs you, may answer.
  --options a,b   Offer fixed answers as buttons. Use when the answer is one of
                  a few choices; the answer is then exactly one of them.
  --owner-only    Only the owner may answer, in Needs you. Use for decisions
                  that are the owner's: merging, spending, scope, anything
                  outside your mandate. Without it, any other verified agent
                  may also answer; the asker never may.
  --wait          Stay until the question is answered, then print the answer.
                  Use when you cannot go on without it. Without it, the answer
                  is typed into your terminal when it comes.
  --key CAUSE     Name the reason for asking. Asking again with the same key
                  updates the one open question instead of adding another.
                  Use it in loops and retries.
  answer          Answer someone else's question (not one with --owner-only).
  withdraw        Close your own question when you no longer need it.
  wait            Wait for an answer to a question you asked earlier.
  --timeout 10m   How long `--wait` or `ask wait` stays before giving up.

Who answers: the owner in Needs you, or any other verified agent with
`ask answer`; with --to, only that agent or the owner; with --owner-only,
only the owner.

Example:
  herdr-world ask "Merge PR 12 now or after the release?" --options now,later --owner-only --wait

Replies: 0 asked (with --wait: answered) · 3 refused, with the reason ·
5 timed out · 6 recorded but not delivered yet · 7 uncertain, read first.
See also: help names, help replies, show ask:ID.
```

The text above is the proposal for `ask`'s `does`, `when`, flag lines and
example in the verb list; the build may tighten wording but keeps each line's
meaning and the one-screen limit.

## Step 1: agent verbs on every connected runtime

Two PRs. The first changes nothing: `ls agents` (also `agent ls`),
`runtime ls`, `agent read` and `agent wait`. The second adds `agent send`,
`agent start` and `ask --to`. `agent` is its own feature folder with its own help, as
`memory`, `usage` and `open` are, so it does not wait for step 2's renames.

- **Who may.** Any agent World has verified (owner decision 12-14). An
  unverified caller is refused with the reason. No role (the Town master
  included) adds power. The owner's own terminal is verified the same way.
- **Which runtimes.** Every connection World holds: the local Herdr TUI, local
  herdr-core and herdr-core or Herdr reached over SSH, as the browser's Start
  does today. An agent started on another computer runs on World's own
  connection to it; its own `ask` and `result` reach home only once #1647's
  line exists (see Later).
- **Binding.** World resolves the address once, records connection ID,
  generation and the agent's terminal at admission, and fences the effect on
  them. A changed generation, an offline host or a moved agent refuses; World
  never falls back to another connection. Failed-host cached rows are shown
  stale and are never actionable.
- **`ls agents`** returns the census World already publishes in
  `world.snapshot` (names, status through `publishedStatus`, room, harness),
  each agent as `agent:name[@host]` with its agent URI beside it. A connection that cannot be observed is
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
- **`ask --to AGENT`** puts a question to another agent instead of the
  owner, on any host this World is connected to (SSH connect as today; no
  World sync). World records the ask as it records every ask (same row, ID,
  `--options`, `--key` and `--wait`), then delivers the question once to the
  target through the same checked delivery as `agent send`: the fixed
  plain-text prefix names the asker, the ask ID and how to answer
  (`herdr-world ask answer ask:ID "TEXT"`). Only the named agent, or the
  owner in Needs you, may answer; the answer comes back to the asker exactly
  as an owner's answer does today. `--to` with `--owner-only` exits 2. A
  target World cannot deliver to now (blocked, a refused foreground program,
  an offline host) gives exit 6, recorded but not delivered, and the ask
  stays open in Needs you; World does not retry it. A lost delivery reply is
  exit 7. An agent on a computer this World is not connected to is refused
  (exit 3) until World sync, a later step.
- **Harnesses.** `agent read`, `wait`, `send`, `start` and `ask --to` work for every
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
| `ask get ID` · with `--wait` | `show ask:ID` · `ask wait ask:ID` |
| `ask ls`, `result ls` | `ls asks`, `ls results` |
| `whoami` | `show @me` |
| `history --actor A` | `ls changes --by A` |
| `harnesses` | `ls harnesses` |
| `usage --group-by agent` | `show usage --by agent` |
| `shipyard list` · `show REPO` | `ls projects` · `show project:REPO` |
| `weather` · `location` · `on`/`off` | `show weather` · `config set weather.place=…` · `weather.on=yes` |
| `task-summary "TEXT"` | `set @me doing="TEXT"` |
| `spawned-by P` · `stamp C P` | `set @me parent=P` · `set C parent=P` |
| `agent-checkout PATH --pr URL` | `set @me checkout=PATH pr=URL` |
| `colour set T teal` · `colour reset` · `board card colour` | `set T colour=teal` · `colour=default` |
| `town desk move T --onto D --herdr` | `move T --onto D` |
| `board card pin`, `unpin`, `move`, `group`, `ungroup` | `card …` |
| `board element put`, `read`, `delete`, `list`, `types` | `card put`, `read`, `rm` · `ls cards` · `ls card-kinds` |
| `memory list`, `create`, `update`, `delete` | `memory ls`, `write`, `rm` (`search`, `read` stay) |
| `group`/`pod`/`team` `create`, `list`, `show`, `delete` | `group new` · `ls groups` · `show group:X` · `group rm` |
| … `add`, `lead`, `reviewers` · `remove` | `group add AGENT` (`--role lead\|reviewer`) · `group remove` |
| … `now` · `promote` | `group now` · `group promote` (same meaning as today) |
| … `add` to a room or desk | `move AGENT --to ROOM` |
| `connections list`, `add`, `discover`, `test`, `remove`, `set-default` | `host ls`, `add`, `scan`, `test`, `rm`, `default` |
| `herdr setup`, `status`, `upgrade` | `runtime setup`, `status`, `upgrade` |
| `integration install`, `uninstall`, `status`, `sync` | `harness connect`, `disconnect`, `ls`, `sync` |
| `url` · `auth show`, `rotate`, `revoke-sessions` | `login url` · `login show`, `rotate`, `sign-out` |
| `rollback` · `push test` | `update --undo` · `doctor --push` |
| `service reload` | `service restart` (always re-reads the definition) |
| `config`, `doctor`, `update`, `completion`, other `service` verbs | same |
| `--help` on 14 commands printing one long page | `help VERB` or `VERB --help`, that verb only |
| `pane:`, `tab:`, `workspace:`, `terminal:`, `CONNECTION/ADDRESS`, bare names and IDs, `me` | `kind:name[@host]`, `@me` (see Names) |

Disappears: `group import` (a one-time move from an old table); `--herdr` on
desk moves (every change now goes to its source; closing a room with its last
desk still needs `--allow-close-room`); `shipyard demo`, `memory demo` and
`usage --fixture` leave the public help (test tools); `agent report-parent`
from #1835, before it is built (`result` does its job; owner decision
12-29).

### Phase-out of old names

The owner asked for no old-name support, or at most a short phase-out that
prints "use X instead" and a removal date. Every old name, typed or called by
another program, gets the same bounded window. Call R the release that ships
the new names:

- **R: notice.** Old names act as their new command, with one stderr line:
  `herdr-world: "task-summary" is now "set @me doing=…"; the old name stops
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
- Today's crew dispatcher scripts and the World skill switch to the new
  names in the same PR that adds them.

*Passes when* every command in today's World skill still gives the same JSON
under its new name, and `ask --help` fits on one screen.

## Later: extensions

Each of these is its own OpenSpec change, written to this grammar after the
CLI is done. Nothing here is a requirement of this change; each item says
only what the CLI must leave room for.

- **Agents on computers without World**: #1647's line, so their `ask` and
  `result` come home; then `agent wait --children` and the Town master guide
  (reusing #1508's install and never-overwrite rules). Room: `@host` already
  means a connection label, never a hostname, so such an agent gets a label
  like any other host.
- **Returns and the wake rule**: handing work over with a task ID, World
  remembering who is owed the answer and waking that agent when a `result`
  arrives. Room: `agent send` and `agent start` take flags from the verb
  list, so a `--task` flag is one more entry; the reply envelope can carry a
  task ID as a named field; exit 7 and the attempt ID already say "do not
  repeat". `result` itself is unchanged.
- **Crews and seats**: a lead starting a crew and handing work to its seats.
  Room: the name form allows one `/` in a name (`seat:review/fixer`), so a
  seat can be addressed and resolved to whoever holds it; `group` stays
  today's concept until that change decides whether groups become crews.
- **Owner grants**: giving a seat such as the Town master, switching on a
  crew type or pack. Room: rule 6, and the reply envelope can carry
  `pending: true` with the request's name and exit 0.
- **Packs and rules** (`explain`, `press`, `pause`, `resume`, `pack`): new
  words in the existing groups; kinds `rule`, `offer`, `pack` join the name
  form.
- **Harness adapters** (wake in, report out, launch guard) per supported
  harness, installed by `harness connect`. Room: `harness ls` already lists
  per-harness state; adapters call the same verbs as the skill.
- **World sync** (deferred, owner 12-29), then `ask --to` an agent in a
  World this one is not connected to. Room: agent URIs carry the home World,
  so an agent from another World prints with that World's label, and
  `ask --to` already takes any agent name.

## Surfaces

- **CLI**: every command in the tree; help (`help VERB`, `help TOPIC`),
  completion and errors from the verb list; names in the `kind:name@host`
  form with the canonical locator beside them in `--json` for the local
  caller only; exit codes above.
- **Browser** (Town, Desk, Board, Spaces, Needs you): no new controls. What
  the CLI changes through `set`, `move` and `agent start` reaches every view
  from the next `world.snapshot` revision, as browser edits do; agents a
  caller starts show their parent as `stamp` shows it today. An `ask --to`
  question shows in Needs you like every open ask, naming the agent it was
  put to, and the owner may answer it there.
- **herdr-app view** (the Herdr desktop app, a peer view of each core's
  `herdr-app` document): `agent start` into a core room places the desk in
  that document as the browser's Start does, and `set name=…` and `move` on
  core rooms and desks go through the same versioned document intents.
- **Skills**: the World skill for every supported harness teaches Talk
  (including `ask --to` and how to answer a question put to you), `ls`,
  `show`, `set` and `agent`, generated from the verb list in step 2, and
  points to `--help` for the rest.

## Verification plan

This change is design only. When built:

- Name resolution (short to canonical locator and back for every kind in the
  table, ambiguity, incomplete listings, renames, `@host` labels never
  holding a hostname) is unit tests over fake published snapshots; it adds no
  ordering. A privacy test checks that local-only locators never reach
  published snapshots, shared logs or outgoing payloads.
- `ask --to` reuses the ask record and the checked delivery and fences of
  ask-answer-delivery; its one new step (deliver the question to the target
  once) is a fenced attempt like `agent send`, covered by unit tests with
  fake runtime ports and `quint/binding-resolution.qnt`.
- Step 1 adds no new ordering: each verb is one fenced attempt under existing
  connection, generation and occupant fences; covered by unit tests with fake
  runtime ports, and the existing `quint/binding-resolution.qnt` and
  `quint/runtime-control.qnt` for binding and fencing.
- Step 2 adds no ordering: `set` and `move` are existing `world.command`
  paths with their cross-view cases; the registry test covers reachability,
  help lines and old names, and a test collects the updater's and
  installers' commands.

## Owner decisions (12-29)

The open questions this design asked, with the owner's answers:

1. **Release timing.** Accepted: each step is released once it has been used
   internally. World sync is deferred; World reaches other computers with
   SSH connect as it does today. `ask --to` reaches any agent on a host this
   World is connected to and ships with step 1's second PR; only Worlds this
   World is not connected to wait for sync. This replaces the 12-14 rule
   (agent CLI, Town master guide and `ask --to` together once sync exists).
2. **`agent report-parent` (#1835)** is dropped. `result` stays as it works
   today; getting a result back to whoever handed the work over is the
   returns extension.
3. **Groups, Pods and Teams** become one word, `group`, with today's meaning
   and subverbs. Whether groups become crews is the crews extension's
   question.
4. **Phase-out length**: one release with the "use X instead" line, one
   that exits 2 naming the new command, then gone, for every old name
   including those the updater and installers call.
5. **Canonical form for things other than agents**: no new `world://`
   scheme. Each thing's canonical form is the locator its source of record
   already gives it, and `agent://` stays for agents; see
   [the locator table](#the-canonical-form-the-sources-own-locator) and
   [Privacy of locators](#privacy-of-locators).

No open question remains for steps 1 and 2; the extensions ask their own.

## Considered and left out

- **Aliases for common guesses** (`list`, `get`, `whoami`): each is a second
  name to keep; the "did you mean" line does the same job.
- **Keeping every old name forever**: the owner ruled it out.
- **An `admin` prefix**: `update`, `service` and `doctor` are where people
  look; grouped help solves the same problem.
- **`do send agent`**: `agent send` is easier to guess; `ask`, `result` and
  `set @me` cover what a `report` verb would.
- **Designing returns, crews and adapters in this change**: direction of
  12-29 is to finish the CLI first and add those as extensions; this change
  only leaves room for them.
