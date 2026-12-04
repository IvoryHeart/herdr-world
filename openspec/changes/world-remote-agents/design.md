## Context

The goal: from any World and its CLI, start, steer and hear back from agents on
any connected host. Example: the Linux World starts a Claude agent on the Mac's
herdr-core in the Mac's copy of a project, and the agent's asks and results reach
Needs you on Linux.

This design uses hc, herdr-core's CLI and API, for transport. It names agents and
Worlds with `agent://` URIs from the `agent` URI draft
([-04](https://datatracker.ietf.org/doc/html/draft-narvaneni-agent-uri-04)).
World is meant to implement that draft. Where World needs more than the draft
gives, section 11 lists it. Turning that list into draft text waits until World
has implemented this design (Q14).

It builds on:
- the active `world-agent-cli` change: `runtime ls`, `agent ls`, `agent read`
  (#1389), `agent send`, `agent wait`, `agent start` (#1507) and the Town master
  skill (#1508), all parked;
- `world-agent-identity`: World agents (`a-…`) with seat bindings, in the
  `entities`/`facts` store;
- `ask-answer-delivery`: one home World per ask, state-conditioned delivery,
  no replay after an uncertain send;
- `herdr-core-runtime` and `runtime-federation`: qualified connections and
  generations, occupant-bound sends, no fallback to another connection;
- `world-one-object`: sources of record, the write path and history.

### Data principles

1. **One owner, all his data on every machine.** Friction (pairing, permissions)
   happens only when a connection or World is set up, never while working.
2. **The parent World is the World whose interface launched the agent.** The
   agent reports to it. Opening the Linux World from the Mac's browser by its
   address makes the Linux World the parent.
3. **Full sync between Worlds is the target.** Every World has all the owner's
   data. It comes in two steps:
   - **Step 1 (this change):** no new persisted data on the remote computer.
     Remote agents' asks and results go straight into the launching World's
     store over the hc line. At most a transient, in-memory hold waits until that
     World acknowledges.
   - **Step 2 (a later change):** full sync between paired Worlds. Section 9
     designs it. Step 1 is built so that step 2 adds no user-visible change.

### What hc gives (checked on 0.1.21 and 0.1.23)

These were checked with two isolated cores on one computer. Core B was added to
core A as machine `mac` with `hc machine add --via 'env HC_SESSION=… sh -c'`
(section 13 has the recipe). The owner's sessions were not touched.

- `hc run --on mac` from a terminal on A starts `mac/t1` with `parent: t2` on A.
  On B the parent reads `<A's core id>/t2`.
- A remote run's parent can only be the calling terminal. `--parent t2` (or any
  other form) with `--on` gives `not_found`. So World needs a terminal of its own
  on A to be a parent. Through the API, `caller` names it.
- **Reverse reach (0.1.23).** B can reach only those terminals on A that started
  a terminal on B: "mac may only reach the terminals here that started its own".
  For those, `terminal.send`, `get` and `read` from B work, even from a plain API
  client on B with no caller. Reach stays after that child has been removed. Any
  other terminal on A is `denied`. 0.1.21 let a child reach any terminal on A,
  and this design no longer relies on that.
- B cannot run `machine.exec` or `doc.*` on A (`machine_unknown`). Only the core
  that added the machine can run things on the other one.
- A plain program gets sent text with **no sender stamp**. It is typed into its
  terminal, about 0.2 s after the send when the program is quiet. The receiver
  can't tell who sent it.
- `machine.exec` with `on: mac` runs one program on B without a terminal. It
  returns the exit code and exactly what the program wrote, and takes stdin
  bytes. Everything it started ends at its exit or timeout (at most 600 s).
- `events.subscribe` with `children_of: t2` on A includes the remote child
  `mac/t1` and its events (`finished`, `status`, …).
- `terminal.put` writes a file beside a live terminal on its machine. The file is
  removed with the terminal. Since 0.1.23, files sent between cores are split
  into chunks (`terminal.put_*`).
- **0.1.23:** a kept terminal whose program reports a resume command (OSC 7577)
  starts that program again after a reboot, crash or core stop. Explicit API
  `env` still applies to kept replacements.
- `hello` reports protocol `generation` (1 for every release so far), `version`,
  `methods`, `features` and the core's permanent `id`. `machine.list` reports
  each linked machine's permanent `id` and `version`.

hc has no stamped sender on messages to plain programs, and no event when a
machine line changes state. Section 12 lists both as upstream asks.

## Goals / Non-Goals

**Goals**
- One set of verbs (`start`, `send`, `read`, `wait`, `ls`) for agents on this
  computer or another, through World, with the same refusal words.
- Asks and results from remote agents reach the World that launched them and are
  stored only there in step 1. Answers go back with the existing ownership and
  no-replay rules.
- Addresses that follow the `agent` URI draft and survive moves and sync.
- Projects that are the same project on every computer.
- A sync model that step 1 grows into without user-visible change.

**Non-Goals**
- Building full sync in this change. Section 9 designs it for a follow-up
  change.
- Installing World or hc on another computer. World never installs anything
  remotely.
- A new network listener, relay or LAN exposure. hc's machine line is the only
  transport.
- Herdr TUI targets on other computers. They keep today's verbs. Remote launch
  with a parent needs hc.
- The CLI redesign. Section 14 lists the CLI-shape questions instead.

## Decisions

### The flow: start → ask → answer → result across two hosts

```mermaid
sequenceDiagram
    actor Owner
    participant W as World (Linux)
    participant L as hc core (Linux)<br/>line terminal hwline-…
    participant M as hc core (Mac)
    participant A as Agent on Mac<br/>agent://w-lin….world.internal/a-…

    Owner->>W: Start agent: Mac, project herdr-world, Claude, task
    W->>W: resolve project → Mac folder, route = Linux core → machine "mac" (id = Mac core)
    W->>W: history: pending start (who, where, why)
    W->>L: terminal.run on=mac caller=line cwd env labels outlive_parent keep
    L->>M: start over the machine line (parent = line terminal)
    M->>A: run claude "task"
    L-->>W: mac/t7 → bind agent a-…, finish history

    A->>A: herdr-world ask "Yes or no?" → signed entry, held in memory
    A->>L: doorbell: terminal.send Linux-core/hwline-… "collect l-…"
    L-->>W: line program forwards the launch ID
    W->>L: machine.exec on=mac: herdr-world line collect
    L->>M: run collect on the Mac
    M-->>W: entry bytes + holder's process ancestry
    W->>W: verify route, launch, MAC, seq, process → record ask (home = this World)
    W->>L: machine.exec on=mac: herdr-world line ack l-…:1:q-…
    M-->>A: ack → prints ask q-…, keeps waiting (--wait)
    W-->>Owner: Needs you: "Yes or no?" (on Mac)
    Owner->>W: answer "yes"
    W->>L: machine.exec on=mac: herdr-world line deliver (signed answer)
    M-->>A: waiting command prints "yes"; exit 0 = delivered

    A->>L: result "done" → doorbell, collect, verify, record, ack
    W-->>Owner: result shown; history complete
```

### 1. Names: World is an `agent` URI implementation

World follows draft -04's grammar, normalization and equivalence (section 4).

- **World node.** Each World gets a node ID `w-` plus eight symbols. It comes from
  the existing World ID allocator and is stored once. Its authority is
  `w-<id>.world.internal`. The World itself is the authority's root agent:
  `agent://w-<id>.world.internal`. The draft maps an empty path to the reserved
  `_` segment.
- **Agent.** `agent://w-<id>.world.internal/a-<id>`, using the agent's World ID
  from `world-agent-identity`. The authority is the agent's **home** World: the
  World that launched or first adopted it. The path never contains a name, a
  connection, a host or a terminal.
- **Why not `agent://<connection-id>/<name>`.** It was the preferred form if
  connection IDs were unique. They aren't: a connection ID is a label the owner
  picks (`mac`, `local`), unique only inside one World. Two synced Worlds would
  each have a `local` meaning a different computer. Names change, and the draft
  allows only lowercase letters, digits and hyphens in path segments, while
  World names can also contain `_` and capitals. The node form is unique across
  all the owner's Worlds, so it is also the key records keep when they sync
  (section 9).
- **Why `.internal`.** The draft needs a DNS name with two or more labels.
  `.internal` is reserved for private use, so these names never resolve on the
  public internet. World resolves them from its own store and never fetches
  `/.well-known/agent/…` for them. The draft (§13.4) lets administrators make
  exceptions for private deployments, and this is one.
- **No query and no fragment.** The draft forbids a query, and a fragment names
  only a key. World never puts a connection, terminal or message ID in a URI.
- **Equivalence** is by canonical octets, as in the draft. World stores only
  canonical forms.
- **Old Pod addresses.** `agent://<connection-id>/<agent-name>` (percent-encoded)
  does not follow the draft. World still reads it. When a Pod is saved, World
  rewrites each member it can resolve uniquely to the new form. A member it can't
  resolve stays as it is and shows as away. This is the same rule as
  `world-agent-identity`'s lossless migration.
- **Display.** Views show "reviewer · Mac · home: Linux World", never the URI.
  The CLI prints the URI in `--json` and accepts it, the agent ID, or a unique
  name anywhere a target is accepted, as well as `CONNECTION/ADDRESS` from #1389.

### 2. Start: one launch path, through hc, with a parent

`herdr-world agent start --connection <C> (--project <P> | --cwd <path>)
<harness|--profile NAME> "<task>"` and the browser's Start agent call the same
World command, `world.agent.start`. #1507 already has the room form
(`--room`). This adds `--connection` plus a project or folder. The rules:

1. **Resolve.** C must be a herdr-core connection World has, actionable, with
   its immutable ID and generation. The project resolves to one folder on C
   (section 6). The harness must accept its task at launch. #1507 supports Claude
   and Codex. Other harnesses are refused before anything starts, with
   "not supported yet" and the reason, as the harness rule requires.
2. **Pick the relay.** The relay is a core connection R where World can run a
   terminal and whose `machine.list` has an entry whose `id` equals C's core ID.
   World prefers the core on its own computer. If C is that core, R is C and no
   machine line is used. The route is bound at launch: (R's connection ID and
   generation, the machine's name, C's core ID). Every later write for this
   agent uses that route and never another, even when World also has a direct
   connection to C.
3. **Linking hosts is part of adding a connection.** When the owner adds a
   herdr-core connection to another computer, World also runs `machine.add` on
   its own computer's core, with the connection's SSH target and name, unless
   that core already lists a machine with C's core ID. World records this in
   history, and if it fails the connection is still added. Remote verbs on C then
   show "not linked: <hc's reason>" with **Link again**. World passes only the
   target the owner entered (an OpenSSH alias or `user@host`). It adds no SSH
   options and stores no credentials. When the owner removes the connection,
   World runs `machine.rm` only for a machine it added itself. If launched agents
   are still bound to that machine, it asks first. A start with no linked relay
   is refused with the same "not linked" reason.
4. **Parent.**
   - Owner starts (browser, or the owner's CLI): the parent is World's **line
     terminal** on R. It is a small kept program, `herdr-world line`, that World
     starts once per relay core with the name `hwline-<node suffix>`. The name is
     unique per World, so two Worlds on one core don't clash. It also carries
     the label `herdr-world.line=<node>`. It holds no data. Owner-started agents
     use `outlive_parent: true` and `keep: true`, so World restarts and a lost
     line terminal never end them.
   - Agent starts (a verified agent calls `agent start`): World runs the start
     *as* that agent's terminal (`caller` is its address on R), so the native
     parent is the calling agent. The calling agent can `hc wait --children` and
     gets hc's notes when its child blocks, fails or exits. By default the child
     ends with its parent, which is hc's default (Q5). If the calling agent is
     not on a core that links to C, World refuses. It does not fall back to the
     line terminal, because that would change who hears the child.
   - **Opening the line.** The remote agent rings the line terminal (section
     4), and hc lets C reach it only after it has started a terminal on C. So
     before the first start on C in each line terminal's life, World runs
     `herdr-world line open` on C as the line terminal, with `rm`. It exits at
     once. An owner start already opens the line, because the line terminal is
     its parent.
5. **Run.** One `terminal.run` on R with `on: <machine>`, `cwd`, the harness argv
   with its task, `name`, World's placement labels from the existing core launch,
   and:
   - `labels`: `herdr-world.agent=<agent URI>`, `herdr-world.launch=<launch ID>`,
     `herdr-world.spawned-by` as today. Labels are display and lookup only, never
     authority.
   - `env`: `HERDR_WORLD_AGENT` (agent URI), `HERDR_WORLD_HOME` (World's root
     URI), `HERDR_WORLD_LAUNCH` (launch ID), `HERDR_WORLD_LINE` (the line
     terminal's reverse address, `<R's core id>/hwline-…`) and
     `HERDR_WORLD_LINE_KEY` (the launch key, section 4) and
     `HERDR_WORLD_LINE_HOLD` (the hold time in seconds, section 4). This is
     the only way the key leaves World. It is never in labels, argv, history or
     a screen.
6. **Record.** Before the run, World writes the launch to history (`ledger_changes`)
   as pending, with: who (owner, or the verified agent's URI), where (connection,
   folder, project), why (the task and an optional `--reason`), harness or
   profile, and the route. The agent record gets facts `home`, `launch` and
   `route`. After the run, the same history entry gets the outcome and the native
   address (`mac/t7`, stored as C's core ID plus `t7`).
7. **Uncertain launch.** If the reply is lost, the start is `uncertain`, exit 1.
   World never runs it again. On its next observation of C it looks for a
   terminal labelled `herdr-world.launch=<launch ID>`. If it finds exactly one,
   it binds it and finishes the history entry. Otherwise the launch stays
   uncertain and the owner decides.

### 3. Steering: send, read, wait and ls on another computer

These keep #1389/#1507's rules and refusal words. Only the route changes.

- **ls** lists agents on C with their URI, home, project and status. It reads
  C's own connection when World has one, or else the relay's view of
  `<machine>/…`. A failed listing is never proof that a name is unique.
- **read** is screen-only, as today.
- **send** uses `terminal.send` on the bound route after the existing occupant
  and foreground check. Blocked or own-terminal targets are refused. A lost reply
  is `uncertain` and is never replayed.
- **wait** uses the relay's ordered subscription (`terminal: <machine>/tN`), never
  polling. A relay generation change ends the wait as `not actionable`.
- **Agent-to-agent talk** stays plain hc. A child started by an agent reports to
  its parent with `hc send <parent>`, as hc's skill teaches. World doesn't
  interpret those messages. They are not asks.

### 4. The line: doorbell and collect

Nothing new is stored on the agent's computer. A remote agent's
`herdr-world ask` and `herdr-world result` keep a signed entry in the memory of
the running command and ring World's line terminal. World then collects the
entry with its own call over the bound route, records it, and acknowledges it.

**Why this shape.** hc lets the remote side do only one thing toward the
launching computer: send text to a terminal there that started one of its own
terminals. Sent text has no sender stamp and passes through a terminal. So the
remote side sends only a **doorbell** with no content: `collect <launch ID>`.
Everything that matters travels on calls World makes itself (`machine.exec` on
the bound route), with exact bytes and an exit code.

**Entry** (made by the agent's `herdr-world` CLI):

```json
{"v":1,"seq":3,"kind":"ask","from":"agent://w-….world.internal/a-…",
 "to":"agent://w-….world.internal","launch":"l-…",
 "body":{"question":"…","wait":true},"mac":"<base64url HMAC-SHA256>"}
```

`kind` is `ask`, `result` or `cancel`. `mac` covers the canonical JSON of every
other field. `seq` goes up by one per launch. The CLI takes the next `seq` from
the acknowledged `seq` World returns with each acknowledgement, plus the entries
it holds. A new launch starts at 1.

**Holding.** The command keeps the entry in memory and listens on a Unix socket
in the user's runtime folder (`$XDG_RUNTIME_DIR/herdr-world/line/` on Linux,
`$TMPDIR/herdr-world-line/` on macOS). The folder is mode 0700, and the socket
exists only while the command runs. No file holds the entry.

**Doorbell.** The command runs `hc send $HERDR_WORLD_LINE "collect <launch>"`.
The line program reads its input without echo, so nothing shows on its screen.
It passes the launch ID to the World service on its own computer. World treats
the doorbell only as a hint:
- it ignores unknown launches and launches of another World;
- it runs at most one collect per machine at a time, and doorbells that arrive
  meanwhile join the next one;
- a forged doorbell costs one collect and nothing else.

**Collect.** World runs `machine.exec` on the bound route (R, `on: <machine>`,
timeout 30 s):

```sh
herdr-world line collect --launch l-… [--launch l-… …]   # open launches on that machine, at most 64
```

Collect connects to each holding socket for those launches. For each, it
returns the entries the socket holds and the holder's real process ancestry,
which it reads from the socket's peer credentials (`SO_PEERCRED` on Linux,
`LOCAL_PEERPID` on macOS). The output is one JSON line per entry.

**Verifying an entry.** World accepts an entry only when all of these hold:
1. **Route.** World collected it with its own call on the launch's bound route:
   relay R in its current generation, `on` the machine whose `id` is C's core
   ID.
2. **Launch.** `launch`, `from` and `to` match the launch record.
3. **Signature.** `mac` verifies with that launch's key.
4. **Sequence.** `seq` is greater than the acknowledged `seq`. A repeat is
   acknowledged again and has no other effect.
5. **Process.** The holder descends from the program World currently binds to
   that agent's terminal. If the program was replaced (a 0.1.23 resume, a kept
   shell, a new occupant), World holds the entry and shows it as "from this
   launch, program changed". `world-agent-identity`'s same-agent rules then
   decide. Nothing is delivered to a replaced program automatically. A resumed
   program keeps the run's `env`, so it still has the launch key. This check is
   what separates it from the original.

**The launch key.** World keeps one random line secret in the Vault
(`source-secrets`, entry `world-line`). The launch key is
`HMAC-SHA256(line secret, "herdr-world line v1/" + launch ID)`. World stores no
per-launch key: it derives it again when needed.

**Record and acknowledge.** An accepted entry maps to the agent record. It is
stored as an ask or result, with this World as home, in the same transaction
that raises the launch's acknowledged `seq` (a fact on the launch). World then
runs `herdr-world line ack l-…:<seq>:<record ID>` on the same route. The
holding command prints the ask ID or "recorded" and:
- `result`, or `ask` without `--wait`: exits 0;
- `ask --wait`: keeps waiting for the answer on the same socket.

If the acknowledgement is lost, the command keeps holding. The next collect
returns the same entry, and check 4 acknowledges it again. Transport is at least
once, and the record is made once.

**When nobody collects.** `result` and `ask` without `--wait` wait up to 5 s for
the acknowledgement. Then they detach: the same process goes on holding the
entry in memory, and the command returns "held on this computer until World
collects it (up to <hold>; lost if this computer restarts)". `ask --wait` holds
while it waits. When the hold ends unacknowledged, the process exits and nothing
is left behind. The agent's screen still shows what it reported.

**Hold time** (Q20: one hour for now, configurable). The setting **Hold
unacknowledged reports for** in Settings → Connections defaults to 1 hour and
accepts 5 minutes to 24 hours. It is a shared setting in `settings.json`
(`line.holdSeconds`, with a catalog entry), published in `world.snapshot` and
changed through `world.command` like other shared settings, so it reaches every
node under sync.
World passes it to each launch as `HERDR_WORLD_LINE_HOLD`, because the remote
command cannot ask World anything. A change applies to agents started after it.
A missing or out-of-range value means 1 hour.

**Answers.** World uses the existing `world.ask.deliver-answer` intent and
exactly one path per attempt:
- **To the waiting command.** If the ask was `--wait` and no `cancel` arrived,
  World runs `herdr-world line deliver --launch l-… --seq N` on the bound route,
  with the answer, signed with the launch key, on stdin. Deliver checks the
  holder's process like collect does. The outcomes:
  - exit 0: the waiting command took the answer and printed it. This is
    delivered.
  - exit 3: nobody is waiting. This is a definite "not delivered", so World
    types it instead.
  - timeout or lost reply: `uncertain`, never repeated. The owner sees "read the
    agent first".
- **Typed.** Otherwise World types the answer with `terminal.send` on the bound
  route after the existing occupant and foreground check, exactly as for a local
  core asker.
- **Attachments** (Q11: included). World first puts each file next to the
  agent's terminal with `terminal.put` on the bound route: 8 MB each at most,
  sent in chunks between cores. Then it sends the answer naming those paths. hc
  removes the files with the terminal. These files are what the owner chose to
  send, not World data. A refused put means nothing is typed and the answer stays
  pending with the reason. An uncertain put sends nothing more, and the owner
  decides.

**Blocked, error and exit** come from hc's own events on the relay
(`children_of` the line terminal, or the exact `<machine>/tN`). They are not
messages. Needs you shows "blocked on Mac" the way it does for local agents.

**Threat model.** World is trusted and single-user. On a computer, any process
running as the owner can read another process's environment, so it could read a
launch key. Today's local rule (the caller is a descendant of the terminal's
program) has the same limit. The key and the process check stop what matters
here: an agent, or text injected into one, claiming to be another agent, and
typed text faking a sender. A leaked key affects only that one launch, and only
for asks and results. It grants no start, send or kill.

### 5. When the line is down or the launcher isn't World

| Situation | What happens |
| --- | --- |
| Start while the relay or machine is not connected | Refused before running: "Mac is not connected through Linux's hc (needs_login)". |
| Agent asks while the line is down | The doorbell fails. The command holds the entry in memory (section 4). World collects it when it notices the line is back. Nothing is written on the Mac. |
| World is down, hc line up | The line program keeps the doorbells it gets, launch IDs only and at most 64, in memory. When World starts, it collects from every machine with open launches. |
| Answer while the line is down | hc refuses before typing anything: a definite "not sent". The intent stays pending and runs once the route is connected again. This is state-conditioned, not timed. |
| Answer, deliver or put times out, or its reply is lost | `uncertain`. It is never repeated. The owner sees "read the agent first" and can **Send again** by hand, which already exists. |
| Hold ends unacknowledged | The command exits. Nothing was stored. If World collects later, there is nothing left to collect. |
| Relay changes generation | Bound writes stop as `not actionable`. World rebinds the route only through a fresh observation: same relay connection ID, machine `id` and agent label, with the program still the same occupant. The new line terminal opens the line again. |

**Noticing that the line is back.** hc has no line event (upstream ask U2). World
collects from a machine's open launches when:
- a doorbell arrives;
- its relay subscription delivers any event from that machine again, or a
  `missed` with a fresh snapshot;
- its own connection to C reconnects;
- World starts;
- the owner opens that agent.

It never collects on a timer.

**Launchers that aren't this World:**
- **hc only.** Something ran `hc run --on mac claude …` without World. The agent
  has no `HERDR_WORLD_*` env. Its `herdr-world ask` goes to a World on its own
  computer, if one runs there, under today's local rules. Otherwise it refuses:
  "no World for this terminal: report to your parent with `hc send`". World shows
  such terminals with their hc parent and owns nothing about them.
- **Another World.** The Mac World launched it, so the Mac World is its home.
  The Linux World sees `herdr-world.agent=agent://w-<mac>…` and shows "home: Mac
  World". It doesn't record its asks. In step 2 the Mac World's records reach
  the Linux World by sync, and an answer given on Linux goes to the Mac World as
  an intent (section 9).
- **A verified agent through World.** Covered in section 2: the native parent is
  the agent, and the home is still this World.

### 6. Projects with locations

A project is one thing on every computer.

- **Identity.**
  - With a git remote: the normalized remote URL. Lowercase the host, drop the
    scheme, user info, credentials and the port when it is the default, turn
    `git@host:owner/repo` into `host/owner/repo`, and drop a trailing `.git` and
    `/`. Use the remote named `origin`. If there's no origin and exactly one
    remote, use that one. If there are several and none is named origin, ask
    (Q9).
  - Without a remote, or without git: (connection ID, absolute folder). This is
    a project with exactly one location.
- **Locations.** Pairs of (connection, folder). A worktree is another location
  of the same project. Example: herdr-world at
  `/home/<user>/Forge/ai-palace/herdr-world` on Linux and
  `/Users/<user>/Forge/playground/system/herdr-world` on the Mac.
- **Discovery.** When World starts or observes an agent in a folder, it runs its
  existing guarded host helper on that host: `git -C <folder> rev-parse
  --show-toplevel` and `git remote get-url`. The top level becomes a location of
  the project whose identity matches, creating the project if it is new. Git is
  the source of record for the remote. World owns only the project, its name and
  its locations.
- **Storage.** Entity kind `prj` (`prj-…`) in `entities`, with these facts:
  - `name`: a label, by default the repository's folder name;
  - `identity`: `git:<normalized remote>` or `folder:<connection>:<path>`,
    derived and checked again on read;
  - `location`: one item per `<connection-id>` + folder, with the time last
    seen.
  No table is added. The catalog lists each fact with owner, identity and limit:
  500 projects and 32 locations per project, never trimmed automatically. The
  owner removes locations.
- **Resolution** for `--project P --connection C`. P can be a name, a remote or a
  `prj-` ID.
  - No such project: `unknown project P`.
  - No location on C: `P has no folder on Mac: pass --cwd <path>`. The folder is
    then remembered once git confirms it.
  - Several locations on C: `ambiguous` with every folder listed. Choose with
    `--cwd`.
  - `--cwd` always works, with or without `--project`. It must be absolute. If
    it doesn't exist there, hc's run error is shown as it is.
  - If the git identity at `--cwd` differs from `--project`: refused with both
    named.
- **Under sync** (step 2) a project with a git identity is the same record on
  every World. Two Worlds that find it separately merge by identity (section
  9.4).

### 7. Permissions

| Who | Where | Default |
| --- | --- | --- |
| Owner (browser, or an unverified local shell with World's CLI token) | Any actionable connection | Allowed |
| Verified agent | Its own computer, through World | Allowed (as #1507) |
| Verified agent | Another computer | Refused unless that connection has **Agents may start agents here** turned on (a per-connection setting in `connections.json`, off by default). Q7 |
| Remote agent (launched by this World) | `agent start` from the remote computer | Refused in v1 with "start from your parent". Q7 |
| Anyone | send / read / wait | As #1507: any verified agent. The owner always |

**What never leaves a host:** secrets, the line secret, SSH keys, environment
(except the six `HERDR_WORLD_*` values World sets), transcripts and screens.
Only these travel:
- downward: the task text, folder path, harness argv, answers and the files the
  owner attaches to an answer;
- upward: the agent's own asks and results, and hc's own status events.

Reads of a remote screen travel only when someone asks for them, as today.

### 8. hc versions: detect by capability, record a range

Both computers run hc 0.1.23, the latest release (protocol generation 1). The
design is checked against 0.1.23's schema; this computer's installed `hc schema`
is identical to the release's. Changes since 0.1.21:
- `events.subscribe` takes `docs` (0.1.22);
- chunked `terminal.put_*` (0.1.23);
- `keep` resumes OSC 7577 programs (0.1.23);
- reverse reach is limited to terminals that started one on the reaching machine
  (seen on 0.1.23; section 4 depends on it).

- **Detect.** For every core connection and generation, World records `hello`'s
  `generation`, `version`, `methods` and `features`. Once per generation it also
  fetches `rpc.discover` and checks the parameters this feature uses:
  - `terminal.run`: `on`, `env`, `labels`, `outlive_parent`, `caller`, `rm`;
  - `terminal.send`, `terminal.put`: `terminal` with machine addresses;
  - `machine.exec`: `on`, `input`, `timeout`;
  - `machine.add`, `machine.list` (`id`, `version`), `machine.rm`.
  For each linked machine it records `machine.list`'s `version`. If World has a
  direct connection to that core, it also records its `hello`.
- **Gate.** Remote verbs on a route need generation 1 on both cores and every
  capability above on the relay. If one is missing, the route is `not
  actionable` with the reason, for example "Linux's hc can't run programs on
  linked machines; update hc". Local verbs are unaffected.
- **Range.** World declares a tested range per runtime kind in its adapter
  descriptor: herdr-core `>=0.1.23 <0.2`, matching `UPSTREAM.md`'s "compatible
  with". `runtime ls` and Settings show each connection's and machine's version
  against it. A version outside the range that still passes the capability check
  works, with "not tested with hc X". This keeps the existing rule that every
  core release gets full support without certification gating. Only a missing
  capability or another protocol generation turns remote verbs off.
- **A newer hc on the Mac.** If it is still generation 1, hc's own core-to-core
  handshake covers the line and World's capability check covers the API. If it
  is a new generation, World marks that route not actionable until World
  supports it. Plain observation through World's own connection follows the
  existing rules. The daily release smoke adds a two-core linked case (section
  13) and flags drift, including the reverse-reach rule.

### 9. Full sync between Worlds (step 2) and World nodes (#187)

The owner's Worlds are **nodes** of one World. Every node holds all of the
owner's World data. Each node keeps its own `w-` authority, so every record
already says which node made it. This is the World nodes north star (#187),
designed for the owner's own computers first.

#### 9.1 What replicates

| Data | Replicates? | Why |
| --- | --- | --- |
| World-owned records in `world.sqlite`: agents, places, projects, nodes (`entities`/`facts`), asks, results, history, Board, colours, pins, groups, profiles, chimes, apartments | Yes | They are World's own data and the owner's. `world-one-object` §6 lists them |
| Shared settings in `settings.json` | Yes, except per-computer paths and ports | One owner, one set of choices |
| Connection profiles (`connections.json`) | Yes, as read-only records of the node that owns them (Q18) | A profile's SSH alias means something only on its own computer. Other nodes show it and act on it through the owning node or their own link |
| Runtime facts (terminals, tabs, status) | No | The runtime is their source. Each node derives them from the runtimes it reaches, directly or through an hc link |
| Git, forge, harness files, integrations | No | Their sources own them. Each node reads them where it can |
| Vault secrets | No (Q16) | Secrets stay on the computer that holds them. Each World asks for its own. Copying a secret is not part of this design |
| Outbox, effects, answer attempts, replay window | No | A delivery is carried out by exactly one node, the record's home. Only its outcome replicates |
| Browser presentation | No | Not World facts |

#### 9.2 Origin and writers

Every replicated record has an **origin**: the node that created it, which is
the authority in its URI or ID. Records fall into four kinds:

1. **Append-only:** history entries, results, a new ask, Board element creation.
   They are merged as a union by ID. They never conflict.
2. **Owner-editable facts:** names, colours, pins, Board layout, project names,
   group members, settings. Any node may write them. Conflicts follow section
   9.4.
3. **Home-only facts:** an ask's state and answer delivery, a launch, its route
   and acknowledged `seq`, seat bindings. Only the record's home node writes
   them. Another node sends an **intent** instead, for example "answer q-… with
   yes" made on the Mac for a Linux ask. The intent is an append-only record. It
   replicates to the home, which applies it under the existing rules and
   delivers over its own route. The outcome replicates back. This is
   `ask-answer-delivery`'s one-home rule, unchanged.
4. **Node-local:** a node's live connection state, caches, outbox. These are not
   replicated.

#### 9.3 The ledger as the sync log

Yes (Q15), with these conditions. `ledger_changes` already holds history entries in
the "who, when, entity, field, before, after" shape `world-one-object` §7 sets.
In step 2:
- **Every replicated write is a ledger entry**, not only commands. An entry made
  by a command also keeps its human part (who, why, outcome).
- Each entry gets an **origin node**, an **origin sequence** (gap-free per node),
  a **hybrid logical clock** (HLC: wall time plus a counter, so causality holds
  even when computer clocks disagree) and the origin node's **signature**. These
  are new fields in the existing JSON `body`, plus one index on (origin,
  sequence). No new table is needed. The catalog entry changes.
- Each node keeps a **cursor per origin**: the highest origin sequence it has
  applied. A set of cursors is a version vector. Catching up means "send me
  every entry after these cursors".
- **Retention:** entries are never trimmed automatically. That matches
  `world-one-object`'s decision to drop the 2000-entry trim. The owner may
  compact history only below every paired node's cursor.
- Applying a remote entry is a normal World write through the single writer. It
  publishes a new revision, so every view on that node updates.

#### 9.4 Conflict rules

- **Same fact, two nodes, concurrently (Q19):** the later HLC wins, with the node ID as
  the tie-break. The losing value is not lost: history shows "replaced by a
  change on Mac World at 14:02", with **Restore**, which is the existing undo.
  The local "changed since you looked" refusal still applies inside each node.
- **Items in sets** (group members, project locations, Board elements): each item
  is added or removed separately. A removal leaves a tombstone with its HLC, so
  a late add older than the removal doesn't bring the item back.
- **Edit vs. end:** ending a record (`ended_at`) is a fact like any other. An
  edit with a later HLC on an ended record is kept in history and does not
  reopen it.
- **Same thing found twice:** two nodes that each create a project for the same
  git identity, or adopt the same core terminal, merge. The record with the
  earlier HLC stays. The other becomes an alias that points to it (lesson 5), and
  references to it resolve to the survivor.
- **ID collision:** IDs are random (40 bits), so two nodes could mint the same
  `a-…`. The sync key is the full URI, origin included, so both records are kept.
  A short ID then becomes ambiguous and the CLI asks for the URI.
- **Answered on two nodes:** both answers are intents to the home. The home
  applies the first to arrive. The second shows "already answered on Linux
  World". No answer is delivered twice.

#### 9.5 Transport

Sync travels over the same hc machine lines as step 1, with the same pattern:
the node that added the machine (the **linker**) makes the calls, and the other
node only rings.
- **Exchange.** The linker runs `machine.exec` on the peer:
  `herdr-world sync exchange`. The linker's version vector and the entries the
  peer lacks go in on stdin. The entries the linker lacks come back on stdout.
  Each exchange is bounded (1 MiB each way), and a large backlog takes several.
  The peer's CLI applies entries through its local World service.
- **When.** After a local commit (batched while an exchange is running), on a
  doorbell from the peer, on reconnect, and when World starts. Never on a timer.
- **Doorbell from the peer.** The peer rings the linker's line terminal with
  `sync <node>`. The line terminal can be reached because opening the line
  (section 2) started a terminal there.
- **One link is enough.** Only one computer needs SSH to the other. With three or
  more nodes, entries carry their origin's signature, so a node can pass on
  entries it got from another node.

#### 9.6 Pairing and trust at setup

- **When (Q17).** Adding a connection to a computer where a World runs: World asks
  that computer's CLI (through `machine.exec`, `herdr-world node info`), and the
  Add connection dialog offers **Pair with Mac World**. It also appears in
  Settings → Worlds. This is the one confirmation. Nothing asks again while
  working.
- **What happens.** Over the line, which the owner's SSH already authenticates:
  - each node makes an Ed25519 key pair and keeps the private key in its Vault;
  - the nodes exchange node ID, name and public key, and each stores the other as
    a `w-` node entity with `name`, `public_key`, `paired_at` and `link` facts;
  - they run the first exchange.
- **Trust.** Paired nodes belong to the same owner and are fully trusted for
  replicated data. Each node checks every entry's signature against its origin's
  public key. A node rejects entries for home-only facts that don't come from
  that record's home.
- **Unpairing**, from either side, removes the other node's key. Data already
  copied stays, because it is the owner's and is never trimmed automatically. It
  is marked "from <World>, no longer paired".

#### 9.7 From step 1 to step 2 without user-visible change

Step 1 already:
- names everything with the node URI form, so records keep their keys when they
  replicate;
- stamps every new history entry and record with this World's node ID;
- keeps asks and results only in the launching World, its home, which stays the
  only writer of their state under sync;
- uses the line terminal, opening the line, the doorbell and `machine.exec` on
  linked machines, which sync reuses;
- auto-links machines when a connection is added, which pairing extends.

Step 2 then adds HLC, signatures and cursors to the ledger, pairing, exchange
and intent forwarding. Records made in step 1 get their origin node and an HLC
taken from `updated_at` when they are first exchanged. Users see the same
verbs, Needs you and names. The only difference is that the other World now shows
them too.

#### 9.8 Later

- **Taking over a home.** If a home World is gone for good, its asks wait. Moving
  a home to another node is a later, explicit owner action. It is a move between
  authorities (lesson 5).
- **Other people's Worlds** need consent and narrower trust than one owner's
  nodes. That is out of scope here.
- **Public names.** A node with a real DNS name can publish its root agent's AID
  at `/.well-known/agent/_`, following the draft. `.internal` nodes share keys by
  pairing.

### 10. What step 1 builds

- Names: node ID, URI parser and Pod migration (section 1).
- Auto-linking machines when a connection is added or removed (section 2.3).
- Start through the bound route, the line terminal, opening the line, and
  history (section 2).
- Steering on bound routes (section 3).
- The doorbell and collect line, holding, acknowledgements, answers and
  attachments (section 4), and recovery (section 5).
- Projects (section 6), permissions (section 7) and the capability gate (section
  8).
- An origin node on every new history entry and record (section 9.7).

New persisted data, all in existing stores:
- `prj-` and `w-` entities with their facts;
- launch facts on the agent (`home`, `launch`, `route`, acknowledged `seq`);
- the Vault entry `world-line`;
- the `Agents may start agents here` setting in `connections.json`;
- the hold time `line.holdSeconds` in `settings.json` (Q20).

Each gets a catalog entry. Nothing is stored on the remote computer except what
hc itself keeps: the terminal and its labels, and attached files, which go when
the terminal does.

### 11. Lessons for the draft

These are things World needed that draft -04 doesn't cover. They stay a list for
now. Draft text comes after World implements this design, because
implementation may change them (Q14).

1. **Private authorities.** Single-user and on-premises deployments need names
   that are never resolved publicly. -04 allows only exceptions an administrator
   configures (§13.4). Suggestion: a private-use profile under `.internal` (and
   perhaps `.local`) where resolution is local and MUST NOT use public DNS or
   Web PKI. Equivalence and grammar stay the same.
2. **Transport-neutral signed messages.** -04 signs HTTP requests (RFC 9421) and
   resources (statements). Agents also talk over terminal runtimes, command
   pipes and relays. Suggestion: a signed message object (JWS over canonical
   JSON with `iss`, `aud`, `seq` or `jti`, and `iat`) that any transport can
   carry, with replay rules per sender–recipient pair instead of per HTTP
   request.
3. **Launch-scoped instance credentials.** -04's instance proof is a WIMSE WIT
   with an expiry of at most one hour. A launched agent can run for days and be
   resumed after a reboot. Suggestion: an instance credential bound to a launch
   that the issuing authority can revoke, with a symmetric option for
   single-authority deployments, and a note that a resumed process may hold a
   copy of the credential.
4. **Opaque paths and display names.** Lowercase LDH paths can't hold common
   agent names (`_`, capitals, spaces), and names change. Suggestion: recommend
   opaque stable path segments and a separate display name in the AID, with
   guidance that UIs show the name, not the path.
5. **Moving between authorities and merging.** An agent that moves home, or two
   records found to be the same agent, need old URIs to keep working.
   Suggestion: `alsoKnownAs` (or `movedTo`) in the AID, checked in both
   directions like the DID binding.
6. **The root agent as router.** World uses the authority's root agent (`_`) as
   the node that receives and forwards messages for its agents. Worth naming in
   the draft as a role, not just a reserved path.
7. **Relayed and pulled delivery.** World's line is pull-based: the sender can
   only ring, and the recipient collects. Messages relayed through
   intermediaries (an hc line, another node) need `via` or hop semantics and a
   rule that intermediaries can't change `from`. The draft could describe
   delivery as "the recipient's authority fetches", not only "the sender posts".
8. **Ports.** -04 forbids WITs for port-bearing URIs. Local development often
   runs on ports. State whether that is intended, or allow it for private-use
   authorities.
9. **One principal, several authorities.** One owner's nodes are separate
   authorities that trust each other fully and replicate. Suggestion: a way for
   an AID to name its controller and sibling authorities (`controller`,
   `sameControllerAs`), so a recipient can accept a message from a sibling
   without separate pairing.

### 12. Upstream asks for hc

- **U1. Stamped sender for plain programs.** Deliver a send to a program that
  subscribes as a structured `message` event, with a sender the core stamps.
  World's doorbell could then name the sending machine.
- **U2. Machine line events.** Emit `machine` state changes (`connected`,
  `needs_login`, `unreachable`) on `events.subscribe`. World could then drop its
  collect triggers that stand in for them.
- **U3. Name a remote parent.** Accept `parent: <terminal>` with `on`, so World
  could parent agents on its line terminal without running the start *as* it.
- **U4. Document the reverse-reach rule.** Section 4 depends on two behaviours:
  a machine can reach a terminal here that started one of its own, and reach
  stays after that child is removed. Document both as stable, or offer an
  explicit grant such as `terminal.reach --machine`.

These go to herdr-core's tracker (Q12: yes). Nothing here waits for them.

### 13. Tests and try plan

All tests use isolated runtimes, never the owner's sessions.

**Two linked cores on one computer** (used for this design):

```sh
export PATH=<scratch>/hc-0.1.23/bin:$PATH   # the release under test
A="env HC_SESSION=hwta XDG_RUNTIME_DIR=/tmp/<short>/a XDG_CONFIG_HOME=<scratch>/a/cfg XDG_STATE_HOME=<scratch>/a/state XDG_DATA_HOME=<scratch>/a/data"
B="env PATH=$PATH HC_SESSION=hwtb XDG_RUNTIME_DIR=/tmp/<short>/b XDG_CONFIG_HOME=<scratch>/b/cfg XDG_STATE_HOME=<scratch>/b/state XDG_DATA_HOME=<scratch>/b/data"
$A hc server status            # starts core A
$A hc machine add --via "$B sh -c" --name mac
```

Keep `XDG_RUNTIME_DIR` short, because Unix sockets allow at most 107 bytes. Stop
both cores with `hc server stop` under their own `HC_SESSION`.

**Units** (fake ports, injected clock):
- URI grammar, normalization and equivalence against -04's examples, and old Pod
  address migration (unique, ambiguous, away).
- Route selection: relay links to C, no link, wrong machine `id`, a generation
  change at every await. Auto-link on add, existing machine reused, failure
  kept visible, removal only of machines World added.
- Entry verification: each of the five checks failing alone, repeated `seq`,
  forged `from`, a valid MAC from another launch, a replaced program, a holder
  outside the program's process tree.
- Doorbells: unknown launch, another World's launch, a flood coalesced to one
  collect per machine.
- Holding: acknowledgement within 5 s, detach, hold expiry, lost
  acknowledgement followed by a repeat collect (one record).
- Answer path choice: deliver exit 0, exit 3 then typed, uncertain deliver,
  attachments refused or uncertain. Assert no replay.
- Permissions matrix: actor × place × setting.
- Project identity normalization (scp, https, credentials, ports) and resolution
  errors.
- Capability gate from recorded `hello`/`rpc.discover` fixtures for 0.1.21,
  0.1.22 and 0.1.23.

**Native** (the two linked cores above, synthetic programs, no harness login):
1. Start on `mac` from the line terminal. Assert the parent, labels, env present
   and `outlive_parent`.
2. Open the line, then remove the opener. A plain API client on B can ring the
   line terminal, and any other terminal on A is `denied`.
3. A stand-in agent runs the real `herdr-world ask` on B. World A collects and
   records it once, and nothing is written under B's data folders.
4. Stop B's link, ask again (held), restore it. World collects it once.
5. Answer while B is down: not sent, then delivered once after reconnect.
6. A forged doorbell and a forged entry (bad MAC, wrong launch, foreign holder)
   record nothing.

**Step 2** (its own change): property tests that any order of exchanges
converges to the same state on every node; a Quint model of (origin sequences ×
cursors × home-only intents) for convergence and "delivered at most once by the
home".

**Verification.** Starts and answers are opaque external effects with a new
route binding. Map the new consumers in `verification/coverage/`. Assess whether
the existing effect and lease models cover the route, or whether a small Quint
model of (route generation × entry `seq` × delivery attempt) is needed. Run the
full gate in PR CI.

**Try plan for the owner** (after implementation, on a preview with its own data
folder; Linux and Mac both on the latest hc):
1. In the Linux preview, add the Mac connection. hc on Linux now lists the Mac
   (`hc machine ls`).
2. Start agent → Mac → herdr-world → Claude → "Say hello, then ask me a yes/no
   question with herdr-world ask --wait". The agent appears under Mac, in the
   Mac folder.
3. Its question shows in Needs you on Linux, saying "on Mac". Answer it, with a
   picture attached. The agent gets both once.
4. Open the Linux preview from the Mac's browser and start another agent there.
   Its asks reach the Linux World.
5. Turn the Mac's network off, let the agent ask, and turn it back on within the
   hour. The question arrives once.
6. `herdr-world agent ls --connection <mac>` and `agent read` show it. History
   shows who started it, where and why.

### 14. Open CLI-shape questions (for the CLI redesign)

These are not decided here.
- `--connection` or `--host`/`--on`? Is a host name enough when a host has one
  core?
- Should targets be URIs, agent IDs, names or `CONNECTION/ADDRESS`, and which one
  does output print by default?
- Should `start` wait for the agent's first turn like `hc run`, or return at once
  like `hc run --bg`?
- `--project` and `--cwd`: two flags, or one positional "where" that accepts
  either?
- Does `ask` need `--to` (another agent, or another World node) once sync exists?
- `agent wait --children`, the same as hc, for agents that started agents
  through World?
- Should `herdr-world line …` and `herdr-world sync …` be visible commands, or
  stay internal?

### What changes in #1389, #1507 and #1508

- **#1389 (reads).** Targets also accept agent URIs and IDs. `agent ls` adds
  `uri`, `home` and `project`. Linked-machine terminals list through the relay
  with their machine `id`.
- **#1507 (send/wait/start).** Its typed admission refuses `on`, slash addresses
  and `machine.*`. That stays for callers. World's own route may use `on`,
  `machine.list`, `machine.add`, `machine.rm` and `machine.exec` (only
  `herdr-world line …` and later `herdr-world sync …`) through the bound route,
  never from caller input. "No native parent" changes: remote starts set a native
  parent (section 2). `start` gains `--connection`, `--project` and `--reason`.
- **#1508 (Town master skill).** The skill teaches `--connection`/`--project`
  starts and says that a child started through World reports with `hc send` to
  its parent, while asks go to World.

## Risks / Trade-offs

- A launch key in the agent's environment can be read by other processes of the
  same user. It is accepted under the trusted-single-user model and limited to
  one launch's asks and results. The process check adds a second factor.
- Step 1 holds unacknowledged entries only in memory. A remote reboot, or the
  line staying down longer than the hold time (1 hour by default), loses the
  report. That is the
  price of storing nothing remotely. The agent's screen keeps it, and the hold
  time is a setting up to 24 hours (Q20).
- The line depends on hc's reverse-reach rule, seen on 0.1.23 but not documented
  (U4). The two-core smoke checks it daily.
- Relay-only writes mean the Mac agent becomes unsteerable when Linux's core is
  down, even if World has a direct connection to the Mac. The route stays the
  same anyway, to keep "never fall back".
- No line event yet, so a returning line is noticed late when nothing else
  happens on that machine. A doorbell, World starting, or the owner opening the
  agent always triggers a collect.
- Full sync makes the ledger grow without automatic trimming. Compaction is the
  owner's choice, and only below every node's cursor.
