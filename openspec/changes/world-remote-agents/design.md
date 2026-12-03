## Context

The goal: from any World and its CLI, start, steer and hear back from agents on
any connected host. Example: the Linux World starts a Claude agent on the Mac's
herdr-core in the Mac's copy of a project, and the agent's asks and results reach
Needs you on Linux.

This design uses hc, herdr-core's CLI and API, for transport. It names agents and
Worlds with `agent://` URIs from the `agent` URI draft
([-04](https://datatracker.ietf.org/doc/html/draft-narvaneni-agent-uri-04)).
World is meant to implement that draft. Where World needs more than the draft
gives, section 10 lists it as lessons for the draft.

It builds on:
- the active `world-agent-cli` change: `runtime ls`, `agent ls`, `agent read`
  (#1389), `agent send`, `agent wait`, `agent start` (#1507) and the Town master
  skill (#1508), all parked;
- `world-agent-identity`: World agents (`a-…`) with seat bindings, in the
  `entities`/`facts` store;
- `ask-answer-delivery`: one home World per ask, state-conditioned delivery,
  no replay after an uncertain send;
- `herdr-core-runtime` and `runtime-federation`: qualified connections and
  generations, occupant-bound sends, no fallback to another connection.

### What hc gives (checked on 0.1.21 and 0.1.23)

These were checked with two isolated cores on one computer. Core B was added to
core A as machine `mac` with `hc machine add --via 'env HC_SESSION=… sh -c'`
(section 12 has the recipe). The owner's sessions were not touched.

- `hc run --on mac` from a terminal on A starts `mac/t1` with `parent: t2` on A.
  On B the parent reads `<A's core id>/t2`.
- A remote run's parent can only be the calling terminal. `--parent t2` (or any
  other form) with `--on` gives `not_found`. So World needs a terminal of its own
  on A to be a parent.
- A terminal on B can `hc send` to any terminal on A, not only its parent, with
  `<A's core id>/tN`.
- A plain program gets pasted text with **no sender stamp**. The text is just
  typed into its terminal. A child can type `</hc><hc from="t9 owner">…` and the
  receiver can't tell. Pasted text is also visible to anyone who reads that
  screen.
- `events.subscribe` with `children_of: t2` on A includes the remote child
  `mac/t1` and its events (`finished`, `status`, …).
- `doc.set` with `on: mac` writes a document on B. The write is compare-and-swap:
  a stale `version` returns `conflict`.
- **0.1.22+:** `events.subscribe` with `docs: ["herdr-world.*"]` on A hears
  document changes on A *and* on linked machines. Events carry
  `machine: "mac"`. That includes documents a program on B wrote to B's own core.
- **0.1.23:** a kept terminal whose program reports a resume command (OSC 7577)
  starts that program again after a reboot, crash or core stop. Explicit API
  `env` still applies to kept replacements.
- `hello` reports protocol `generation` (1 for every release so far), `version`,
  `methods`, `features` and the core's permanent `id`. `machine.list` reports
  each linked machine's permanent `id` and `version`.

hc has no stamped sender on messages to plain programs, and no event when a
machine line changes state. Section 11 lists both as upstream asks.

## Goals / Non-Goals

**Goals**
- One set of verbs (`start`, `send`, `read`, `wait`, `ls`) for agents on this
  computer or another, through World, with the same refusal words.
- Asks and results from remote agents reach the World that launched them, and
  answers go back, with the existing ownership and no-replay rules.
- Addresses that follow the `agent` URI draft and survive moves and World nodes.
- Projects that are the same project on every computer.

**Non-Goals**
- World-to-World routing (World nodes, #187). Section 9 shows the path only.
- Installing World or hc on another computer. World never installs anything
  remotely.
- A new network listener, relay or LAN exposure. hc's own machine line is the
  only transport.
- Herdr TUI targets on other computers. They keep today's verbs. Remote launch
  with a parent needs hc.
- The CLI redesign. Section 13 lists the CLI-shape questions instead.

## Decisions

### The flow: start → ask → answer → result across two hosts

```mermaid
sequenceDiagram
    actor Owner
    participant W as World (Linux)
    participant L as hc core (Linux)<br/>line terminal t2
    participant M as hc core (Mac)
    participant A as Agent on Mac<br/>agent://w-lin….world.internal/a-…

    Owner->>W: Start agent: Mac, project herdr-world, Claude, task
    W->>W: resolve project → Mac folder, route = Linux core → machine "mac" (id = Mac core)
    W->>W: history: pending start (who, where, why)
    W->>L: terminal.run on=mac caller=t2 cwd env labels outlive_parent keep
    L->>M: start over the machine line (parent = Linux t2)
    M->>A: run claude "task"
    L-->>W: mac/t7 → bind agent a-…, finish history
    W->>L: events.subscribe children_of=t2, docs=herdr-world.<node>.*

    A->>M: herdr-world ask "Yes or no?" → doc.set out.<launch> (seq 1, HMAC)
    M-->>L: doc event (machine "mac")
    L-->>W: doc event
    W->>L: doc.get on=mac out.<launch>
    W->>W: verify route, launch, HMAC, seq, pid → record ask (home = this World)
    W->>L: doc.set on=mac in.<launch> (acked 1, ask q-…)
    W-->>Owner: Needs you: "Yes or no?" (on Mac)
    Owner->>W: answer "yes"
    W->>L: terminal.send mac/t7 "yes" (after occupant check)
    L->>M: send over the line
    M->>A: typed answer

    A->>M: herdr-world result "done" → doc.set out.<launch> (seq 2)
    M-->>L: doc event
    L-->>W: doc event → verify → record result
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
  connection, a host or a terminal. Names are labels and can change. The draft
  allows only lowercase letters, digits and hyphens in path segments, and World
  names can also contain `_`.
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
   agent uses that route and never another. If no relay links to C, the start is
   refused with "Linux's hc is not linked to the Mac's core: run
   `hc machine add <ssh alias>` there." World does not add machines itself in v1
   (Q6).
3. **Parent.**
   - Owner starts (browser, or the owner's CLI): the parent is World's **line
     terminal** on R. It is a small kept program, `herdr-world line`, that World
     starts once per relay core and labels `herdr-world.line=<node>`. It holds no
     data. It exists because hc lets only a calling terminal be a remote parent.
     Owner-started agents use `outlive_parent: true` and `keep: true`, so World
     restarts and a lost line terminal never end them.
   - Agent starts (a verified agent calls `agent start`): World runs the start
     *as* that agent's terminal (`caller` is its address on R), so the native
     parent is the calling agent. The calling agent can `hc wait --children` and
     gets hc's notes when its child blocks, fails or exits. By default the child
     ends with its parent, which is hc's default (Q5). If the calling agent is
     not on a core that links to C, World refuses. It does not fall back to the
     line terminal, because that would change who hears the child.
4. **Run.** One `terminal.run` on R with `on: <machine>`, `cwd`, the harness argv
   with its task, `name`, World's placement labels from the existing core launch,
   and:
   - `labels`: `herdr-world.agent=<agent URI>`, `herdr-world.launch=<launch ID>`,
     `herdr-world.spawned-by` as today. Labels are display and lookup only, never
     authority.
   - `env`: `HERDR_WORLD_AGENT` (agent URI), `HERDR_WORLD_HOME` (World's root
     URI), `HERDR_WORLD_LAUNCH` (launch ID) and `HERDR_WORLD_LINE_KEY` (the
     launch key, section 4). This is the only way the key leaves World. It is
     never in labels, argv, history or a screen.
5. **Record.** Before the run, World writes the launch to history (`ledger_changes`)
   as pending, with: who (owner, or the verified agent's URI), where (connection,
   folder, project), why (the task and an optional `--reason`), harness or
   profile, and the route. The agent record gets facts `home`, `launch` and
   `route`. After the run, the same history entry gets the outcome and the native
   address (`mac/t7`, stored as C's core ID plus `t7`).
6. **Uncertain launch.** If the reply is lost, the start is `uncertain`, exit 1.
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

### 4. The line: asks and results from remote agents

World doesn't parse pasted text. A remote agent's `herdr-world ask` and
`herdr-world result` write a signed entry to an hc **document** on the agent's
own computer. World hears the document change through its relay core and reads
it.

**Documents** (on C's core, prefix `herdr-world.<node>.`):

| Document | Written by | Holds | Limit |
| --- | --- | --- | --- |
| `herdr-world.<node>.out.<launch>` | the agent's `herdr-world` CLI only | unacknowledged entries | 32 entries, 64 KiB |
| `herdr-world.<node>.in.<launch>` | the home World only | highest acknowledged `seq`, ask IDs by `seq`, answers waiting for `ask --wait` | 32 answers, 64 KiB |

Each document has one writer, and every write is compare-and-swap on hc's
version. World deletes both documents when the launch closes, that is when the
agent's record ends or the owner forgets it.

**Entry:**

```json
{"v":1,"seq":3,"kind":"ask","from":"agent://w-….world.internal/a-…",
 "to":"agent://w-….world.internal","launch":"l-…","pid":4242,
 "body":{"question":"…","wait":true},"mac":"<base64url HMAC-SHA256>"}
```

`kind` is `ask`, `result` or `cancel`. `mac` covers the canonical JSON of every
other field. `seq` goes up by one per launch.

**The launch key.** World keeps one random line secret in the Vault
(`source-secrets`, entry `world-line`). The launch key is
`HMAC-SHA256(line secret, "herdr-world line v1/" + launch ID)`. World stores no
per-launch key: it derives it again when needed.

**Verifying an entry.** World accepts an entry only when all of these hold:
1. The document event came from the route bound to that launch: relay R in its
   current generation, and the machine whose `id` is C's core ID.
2. The document name, `launch`, `from` and `to` match the launch record.
3. `mac` verifies with that launch's key.
4. `seq` is greater than the acknowledged `seq`. A repeat is acknowledged again
   and has no other effect.
5. `pid` is the program World currently binds to that agent's terminal. If the
   program was replaced, for example a 0.1.23 resume, a kept shell or a new
   occupant, the entry is held and shown as "from this launch, program changed".
   `world-agent-identity`'s same-agent rules then decide. Nothing is delivered to
   a replaced program automatically. On 0.1.23 a resumed program keeps the
   run's explicit `env`, so it still holds the launch key; the `pid` check, not
   the key, is what separates it from the original.

Then the entry maps to `agent://…` and to the agent record, and is stored as an
ask or result through the existing ledger with this World as home. World writes
the `in` document with the new acknowledged `seq` and the ask ID. The CLI on the
remote computer waits for that acknowledgement locally, through a doc
subscription on its own core, before it prints the ask ID. If no acknowledgement
comes, it prints "queued: World hasn't received it yet" and exits 0. The entry
stays in `out` and World picks it up when the line returns.

**Answers.** World uses the existing `world.ask.deliver-answer` intent and picks
exactly one path:
- The ask was `--wait` and that command still waits (its entry said `wait` and no
  `cancel` came): World writes the answer to the `in` document. The waiting
  command prints it and writes a `cancel` entry naming that ask, which tells
  World the answer was read. Nothing is typed into the agent.
- Otherwise World types the answer with `terminal.send` on the bound route after
  the existing occupant and foreground check, exactly as for a local core asker.

Attachments to remote askers are refused in v1 (Q11). The owner sees why.

**Blocked, error and exit** come from hc's own events on the relay
(`children_of` the line terminal, or the exact `<machine>/tN`). They are not
messages. Needs you shows "blocked on Mac" the way it does for local agents.

**Why not reverse sends for asks?** A plain-program parent gets unstamped,
forgeable, visible text. Documents are durable on the agent's computer, have one
writer each, and their events already cross the machine line. Reverse sends stay
hc's agent-to-agent channel.

**Threat model.** World is trusted and single-user. On a computer, any process
running as the owner can read another process's environment, so it could read a
launch key. Today's local rule (the caller is a descendant of the terminal's
program) has the same limit. The key stops what matters here: an agent, or text
injected into one, claiming to be another agent, and pasted text faking a
sender. A leaked key affects only that one launch, and only for asks and results.
It grants no start, send or kill.

### 5. When the line is down or the launcher isn't World

| Situation | What happens |
| --- | --- |
| Start while the relay or machine is not connected | Refused before running: "Mac is not connected through Linux's hc (needs_login)". |
| Agent asks while the line is down | The entry is written to `out` on its own computer, which works offline. The CLI says "queued". World reads `out` when the line returns. |
| World is down | Same as above. Entries wait in `out`. The line terminal and agents keep running. |
| Answer while the line is down | hc refuses before typing anything: a definite "not sent". The intent stays pending and runs once the route is connected again. This is state-conditioned, not timed. |
| Answer send times out or its reply is lost | `uncertain`. It is never repeated. The owner sees "read the agent first" and can **Send again** by hand, which already exists. |
| `out` full (32 entries or 64 KiB) | The CLI refuses: "World hasn't collected this agent's messages since <time>". Nothing is dropped. |
| Relay changes generation | Bound writes stop as `not actionable`. World rebinds the route only through a fresh observation: same relay connection ID, machine `id` and agent label, with the program still the same occupant. |

**Noticing that the line is back.** hc has no line event (upstream ask U2). World
re-reads `out` for that machine's open launches, at most 64, when:
- its relay subscription delivers any event from that machine again, or a
  `missed` with a fresh snapshot;
- its own connection to C reconnects;
- the owner opens that agent.

It never polls on a timer.

**Launchers that aren't this World:**
- **hc only.** Something ran `hc run --on mac claude …` without World. The agent
  has no `HERDR_WORLD_*` env. Its `herdr-world ask` goes to a World on its own
  computer, if one runs there, under today's local rules. Otherwise it refuses:
  "no World for this terminal: report to your parent with `hc send`". World shows
  such terminals with their hc parent and owns nothing about them.
- **Another World.** The Mac World launched it, so the Mac World is its home.
  The Linux World sees `herdr-world.agent=agent://w-<mac>…` and shows "home: Mac
  World". It doesn't record its asks. Answering it from Linux waits for World
  nodes (section 9). Today the Linux World shows an "asked in Mac World" entry
  only when the existing same-computer registry shares it.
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

### 7. Permissions

| Who | Where | Default |
| --- | --- | --- |
| Owner (browser, or an unverified local shell with World's CLI token) | Any actionable connection | Allowed |
| Verified agent | Its own computer, through World | Allowed (as #1507) |
| Verified agent | Another computer | Refused unless that connection has **Agents may start agents here** turned on (a per-connection setting in `connections.json`, off by default). Q7 |
| Remote agent (launched by this World) | `agent start` from the remote computer | Treated as a verified agent of its home World. Starts go back up the line as a `start` entry only when that is enabled later. v1 refuses with "start from your parent". Q7 |
| Anyone | send / read / wait | As #1507: any verified agent. The owner always |

**What never leaves a host:** secrets, the line secret, SSH keys, environment
(except the four `HERDR_WORLD_*` values World sets), files, transcripts and
screens. Only these travel:
- downward: the task text, folder path, harness argv and answers;
- upward: the agent's own asks and results, and hc's own status events.

Reads of a remote screen travel only when someone asks for them, as today.

### 8. hc versions: detect by capability, record a range

Both computers run hc 0.1.23, the latest release (protocol generation 1). The
design is checked against 0.1.23's schema; this computer's installed `hc schema`
is identical to the release's. Changes since 0.1.21:
- `events.subscribe` takes `docs` (0.1.22);
- chunked `terminal.put_*` (0.1.23);
- `keep` resumes OSC 7577 programs (0.1.23).

- **Detect.** For every core connection and generation, World records `hello`'s
  `generation`, `version`, `methods` and `features`. Once per generation it also
  fetches `rpc.discover` and checks the parameters this feature uses:
  - `terminal.run`: `on`, `env`, `labels`, `outlive_parent`, `caller`;
  - `events.subscribe`: `docs`, `children_of`, `terminal`;
  - `doc.get` and `doc.set`: `on`;
  - `machine.list`: `id`, `version`.
  For each linked machine it records `machine.list`'s `version`. If World has a
  direct connection to that core, it also records its `hello`.
- **Gate.** Remote verbs on a route need generation 1 on both cores and every
  parameter above on the relay. The target needs `doc.*` and `docs` support,
  which means 0.1.22 or later. If either is missing, the route is `not
  actionable` with the reason, for example "Mac's hc 0.1.21 can't send document
  events; update hc there". Local verbs are unaffected.
- **Range.** World declares a tested range per runtime kind in its adapter
  descriptor: herdr-core `>=0.1.22 <0.2`, matching `UPSTREAM.md`'s "compatible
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
  12) and flags drift.

### 9. Toward World nodes (#187)

Today an entry travels: agent → its own core's document → hc machine line → the
home World's relay subscription. Later, World nodes route World to World:

- **Same names.** `agent://w-<mac>.world.internal/a-…` already names the home.
  A World receiving an entry `to` another authority forwards it to that node
  rather than refusing it. Users see the same Needs you, verbs and URIs.
- **Same entry.** The JSON entry is already transport-neutral. Only the carrier
  changes, from an hc document to a World-to-World channel. That channel could be
  each World's line documents over hc, or a relay.
- **Stronger proof.** Between nodes, a per-launch HMAC isn't enough, because
  nodes don't share secrets. Each node gets a key pair and signs entries it
  forwards. An entry can keep its launch MAC for its home and gain a node
  signature, as JWS. This follows the draft's statements (§7). A node with a
  real DNS name can publish its root agent's AID at `/.well-known/agent/_`. A
  `.internal` node shares keys by pairing.
- **Same ownership.** The home stays the only authority for its asks, as
  `ask-answer-delivery` already says across instances. Forwarded answers are
  applied by the home and delivered over its own route.

Nothing in v1 blocks this. Entries carry `from` and `to` as URIs, the home is
explicit, and the transport is behind the route.

### 10. Lessons for the draft

These are things World needed that draft -04 doesn't cover. They are written for
its author to take back to the IETF.

1. **Private authorities.** Single-user and on-premises deployments need names
   that are never resolved publicly. -04 allows only exceptions an administrator
   configures (§13.4). Suggestion: a private-use profile under `.internal` (and
   perhaps `.local`) where resolution is local and MUST NOT use public DNS or
   Web PKI. Equivalence and grammar stay the same.
2. **Transport-neutral signed messages.** -04 signs HTTP requests (RFC 9421) and
   resources (statements). Agents also talk over terminal runtimes, documents and
   relays. Suggestion: a signed message object (JWS over canonical JSON with
   `iss`, `aud`, `seq` or `jti`, and `iat`) that any transport can carry, with
   replay rules per sender–recipient pair instead of per HTTP request.
3. **Launch-scoped instance credentials.** -04's instance proof is a WIMSE WIT
   with an expiry of at most one hour. A launched agent can run for days and be
   resumed after a reboot. Suggestion: an instance credential bound to a launch
   that the issuing authority can revoke, with a symmetric option for
   single-authority deployments.
4. **Opaque paths and display names.** Lowercase LDH paths can't hold common
   agent names (`_`, capitals, spaces), and names change. Suggestion: recommend
   opaque stable path segments and a separate display name in the AID, with
   guidance that UIs show the name, not the path.
5. **Moving between authorities.** An agent that moves home, for example from one
   World node to another, changes its URI. Suggestion: an `alsoKnownAs` (or
   `movedTo`) in the AID, checked in both directions like the DID binding, so old
   URIs keep resolving.
6. **The root agent as router.** World uses the authority's root agent (`_`) as
   the node that receives and forwards messages for its agents. Worth naming in
   the draft as a role, not just a reserved path.
7. **Relayed delivery.** A message relayed through intermediaries (an hc line, a
   World node) needs `via` or hop semantics and a rule that intermediaries can't
   change `from`.
8. **Ports.** -04 forbids WITs for port-bearing URIs. Local development often
   runs on ports. State whether that is intended, or allow it for private-use
   authorities.

### 11. Upstream asks for hc

- **U1. Stamped sender for plain programs.** Deliver a send to a parent that
  subscribes as a structured `message` event, with a sender the core stamps.
  World could then use reverse sends for hc-native reports without a key.
- **U2. Machine line events.** Emit `machine` state changes (`connected`,
  `needs_login`, `unreachable`) on `events.subscribe`. World could then drop its
  re-read triggers.
- **U3. Name a remote parent.** Accept `parent: <terminal>` with `on`, so World
  could parent agents on its line terminal without running the start *as* it.

These go to herdr-core's tracker after the owner agrees (Q12). Nothing here waits
for them.

### 12. Tests and try plan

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
  change at every await.
- Entry verification: each of the five checks failing alone, repeated `seq`,
  forged `from`, a valid MAC from another launch, a replaced program.
- Answer path choice: `--wait` with and without `cancel`, typed send, definite
  refusal then reconnect, uncertain reply. Assert no replay.
- Permissions matrix: actor × place × setting.
- Project identity normalization (scp, https, credentials, ports) and resolution
  errors.
- Capability gate from recorded `hello`/`rpc.discover` fixtures for 0.1.21,
  0.1.22 and 0.1.23.

**Native** (the two linked cores above, synthetic programs, no harness login):
1. Start on `mac` from the line terminal. Assert the parent, labels, env present
   and `outlive_parent`.
2. A stand-in agent runs the real `herdr-world ask` on B. World A records it
   once and writes `in`.
3. Stop B's core, ask again (queued), start B again. World picks it up once.
4. Answer while B is down: not sent, then delivered once after reconnect.
5. A forged entry (bad MAC, wrong launch, pasted text into the line terminal) is
   ignored.

**Verification.** Starts and answers are opaque external effects with a new
route binding. Map the new consumers in `verification/coverage/`. Assess whether
the existing effect and lease models cover the route, or whether a small Quint
model of (route generation × entry `seq` × delivery attempt) is needed. Run the
full gate in PR CI.

**Try plan for the owner** (after implementation, on a preview with its own data
folder; Linux and Mac both on the latest hc and linked with `hc machine add`):
1. In the Linux preview, Start agent → Mac → herdr-world → Claude → "Say hello,
   then ask me a yes/no question with herdr-world ask". The agent appears under
   Mac, in the Mac folder.
2. Its question shows in Needs you on Linux, saying "on Mac". Answer it. The
   agent gets the answer once.
3. Turn the Mac's network off, let the agent ask, and turn it back on. The
   question arrives once.
4. `herdr-world agent ls --connection <mac>` and `agent read` show it.
5. History shows who started it, where and why.

### 13. Open CLI-shape questions (for the CLI redesign)

These are not decided here.
- `--connection` or `--host`/`--on`? Is a host name enough when a host has one
  core?
- Should targets be URIs, agent IDs, names or `CONNECTION/ADDRESS`, and which one
  does output print by default?
- Should `start` wait for the agent's first turn like `hc run`, or return at once
  like `hc run --bg`?
- `--project` and `--cwd`: two flags, or one positional "where" that accepts
  either?
- Does `ask` need `--to` (another agent, or another World) once World nodes
  exist?
- `agent wait --children`, the same as hc, for agents that started agents
  through World?
- Should `herdr-world line` be visible as a command, or stay internal?

### What changes in #1389, #1507 and #1508

- **#1389 (reads).** Targets also accept agent URIs and IDs. `agent ls` adds
  `uri`, `home` and `project`. Linked-machine terminals list through the relay
  with their machine `id`.
- **#1507 (send/wait/start).** Its typed admission refuses `on`, slash addresses
  and `machine.*`. That stays for callers. World's own route may use `on` and
  `machine.list` only through the bound route in section 2, never from caller
  input. "No native parent" changes: remote starts set a native parent (section
  2). `start` gains `--connection`, `--project` and `--reason`.
- **#1508 (Town master skill).** The skill teaches `--connection`/`--project`
  starts and says that a child started through World reports with `hc send` to
  its parent, while asks go to World.

## Risks / Trade-offs

- A launch key in the agent's environment can be read by other processes of the
  same user. It is accepted under the trusted-single-user model and limited to
  one launch's asks and results.
- Relay-only writes mean the Mac agent becomes unsteerable when Linux's core is
  down, even if World has a direct connection to the Mac. The route stays the
  same anyway, to keep "never fall back". Q6 asks whether a second bound route
  is wanted.
- hc documents on the remote computer are new persisted data outside World's
  data folder. They are bounded, have one writer each and are deleted with the
  launch (Q8).
- No line event yet, so a returning line is noticed late when nothing else
  happens on that machine. The owner opening the agent always triggers a read.
