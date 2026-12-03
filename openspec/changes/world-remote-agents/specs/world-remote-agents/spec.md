## ADDED Requirements

### Requirement: Agent URIs follow the agent URI draft

World SHALL name itself and its agents with `agent` URIs that conform to draft-narvaneni-agent-uri-04: the World as root agent of a private `w-<id>.world.internal` authority, each agent as that home authority plus its `a-` World ID, with no query, name, connection or terminal, and legacy Pod addresses read and rewritten only when unique.

#### Scenario: Agent URIs follow the agent URI draft rules
- **WHEN** World handles this behavior
- **THEN** World SHALL name itself and its agents with `agent` URIs that conform to draft-narvaneni-agent-uri-04's grammar, normalization and equivalence. Each World SHALL have one permanent node ID (`w-` plus eight World ID symbols), and its authority SHALL be `w-<id>.world.internal`. The World SHALL be its authority's root agent (`agent://w-<id>.world.internal`). An agent's URI SHALL be `agent://<home authority>/<agent World ID>`, where the home is the World that launched or first adopted it. A URI SHALL NOT contain a query, a name, a connection, a host or a terminal address, and SHALL use a fragment only for a key identifier. World SHALL resolve `.internal` authorities from its own store and SHALL NOT fetch them over the network. World SHALL read the legacy Pod form `agent://<connection-id>/<agent-name>` and rewrite a member to the new form on save only when it resolves uniquely. A member that does not resolve SHALL stay unchanged and show as away.

#### Scenario: Canonical agent URI
- **WHEN** World launches or adopts an agent
- **THEN** its URI is the home authority plus its `a-` ID, in canonical lowercase form, with no query

#### Scenario: Rename keeps the URI
- **WHEN** the owner renames an agent or moves it to another room in the same World
- **THEN** its URI does not change

#### Scenario: Legacy Pod member
- **WHEN** a Pod saved with `agent://<connection-id>/<name>` is saved again and the member resolves to exactly one agent
- **THEN** the member is stored as that agent's draft-conformant URI
- **AND** a member that resolves to none or several stays unchanged and shows as away

### Requirement: Remote starts go through a bound hc route with a native parent

World SHALL start an agent on a herdr-core connection through one command shared by the browser and the CLI, over a relay core whose linked machine `id` equals the target core's ID, bound at launch and never replaced, with World's line terminal or the starting agent as native parent.

#### Scenario: Remote starts go through a bound hc route with a native parent rules
- **WHEN** World handles this behavior
- **THEN** World SHALL start an agent on a herdr-core connection C through one command shared by the browser and `herdr-world agent start --connection C (--project P | --cwd DIR)`. It SHALL use a relay core connection R whose `machine.list` contains an entry whose `id` equals C's core ID. When C is the relay itself, it SHALL use no machine line. World SHALL bind the route (R's connection ID and generation, the machine name, and C's core ID) at launch and SHALL use only that route for the agent's later writes. With no such relay, World SHALL refuse before starting and name the hc command that links the hosts. An owner start SHALL use World's kept line terminal on R as the native parent, with `outlive_parent` and `keep`. A verified agent's start SHALL run as the calling agent's terminal, so that terminal becomes the native parent, and SHALL refuse if that terminal is not on a relay linked to C. The run SHALL set the labels `herdr-world.agent`, `herdr-world.launch` and `herdr-world.spawned-by`, and the environment `HERDR_WORLD_AGENT`, `HERDR_WORLD_HOME`, `HERDR_WORLD_LAUNCH` and `HERDR_WORLD_LINE_KEY`. The key SHALL NOT appear in labels, argv, history or any screen. Harnesses that cannot take a task at launch SHALL be refused before anything starts, with the reason.

#### Scenario: Owner starts an agent on the Mac
- **WHEN** the owner starts Claude on the Mac connection from the Linux World and Linux's core links to the Mac's core
- **THEN** one `terminal.run` with `on` the Mac machine runs on Linux's core with World's line terminal as caller
- **AND** the agent's native parent is that line terminal, and the agent outlives it

#### Scenario: Hosts not linked
- **WHEN** no relay core lists a machine whose `id` is the Mac core's ID
- **THEN** World refuses before running anything and names `hc machine add`

#### Scenario: Agent starts a helper on another computer
- **WHEN** a verified agent on Linux's core starts a helper on the Mac and the Mac connection allows agent starts
- **THEN** the helper's native parent is the calling agent's terminal, and that agent can wait for it with hc

#### Scenario: Wrong machine behind a name
- **WHEN** the relay's machine name now points at a core whose `id` differs from the bound one
- **THEN** every write for that agent is refused as not actionable and nothing is sent

### Requirement: Launch history and uncertain launches

World SHALL record every remote start in history before running it and finish the same entry with its outcome, and SHALL never run an uncertain launch again.

#### Scenario: Launch history and uncertain launches rules
- **WHEN** World handles this behavior
- **THEN** Before running, World SHALL record a pending history entry in `ledger_changes` with the starter (the owner or a verified agent's URI), the connection, folder, project, harness or profile, task, an optional reason and the route. After the run, it SHALL finish the same entry with the outcome and the native address. The agent record SHALL get `home`, `launch` and `route` facts. A lost launch reply SHALL be reported as `uncertain` (exit 1) and SHALL NOT be run again. World SHALL bind a terminal to the launch afterwards only when its next observation of C finds exactly one terminal labelled with that launch ID.

#### Scenario: Lost launch reply
- **WHEN** the relay does not answer `terminal.run` before its deadline
- **THEN** the start reports uncertain, no second run is sent, and history keeps the pending entry
- **AND** if C later shows exactly one terminal with that launch label, World binds it and finishes the entry

### Requirement: Asks and results travel as signed entries in hc documents

A remote agent's asks and results SHALL travel as launch-signed entries in a bounded hc document on the agent's own computer, written only by its CLI, and World's acknowledgements and waiting answers SHALL travel in a second document written only by the home World.

#### Scenario: Asks and results travel as signed entries in hc documents rules
- **WHEN** World handles this behavior
- **THEN** A remote agent's `herdr-world ask` and `herdr-world result` SHALL append an entry to the document `herdr-world.<node>.out.<launch>` on the agent's own core, using compare-and-swap. Each entry SHALL carry `v`, `seq`, `kind` (`ask`, `result` or `cancel`), `from`, `to`, `launch`, the terminal program's `pid`, `body` and an HMAC-SHA256 `mac` over the other fields. The key SHALL be the launch key, which World derives from its line secret in the Vault and the launch ID. Only the agent's CLI SHALL write `out`. Only the home World SHALL write `herdr-world.<node>.in.<launch>`. Each document SHALL hold at most 32 entries and 64 KiB. A full `out` SHALL make the CLI refuse without dropping anything. World SHALL learn of entries from a document subscription on the bound relay and SHALL read them with `doc.get` on the bound machine. World SHALL delete both documents when the launch closes.

#### Scenario: Ask while World is down
- **WHEN** the agent asks while the home World or the line is down
- **THEN** the entry is stored in `out` on the agent's computer, the CLI says queued, and World records it once when the line returns

#### Scenario: Outbox full
- **WHEN** `out` already holds 32 unacknowledged entries
- **THEN** the CLI refuses and says since when World has not collected, and no entry is dropped

### Requirement: World verifies every line entry before recording it

World SHALL record a line entry only after checking its route, launch, signature, sequence and program, and SHALL never treat pasted text as an entry.

#### Scenario: World verifies every line entry before recording it rules
- **WHEN** World handles this behavior
- **THEN** World SHALL accept an entry only when: it arrived through the launch's bound route in its current generation; its document name, `launch`, `from` and `to` match the launch record; its `mac` verifies with that launch's key; its `seq` is above the acknowledged `seq`; its `pid` is the program World currently binds to that agent's terminal.  World SHALL record an accepted ask or result once, with this World as home, and then write the new acknowledged `seq` and the ask ID to `in`. A repeated `seq` SHALL only be acknowledged again. An entry from a replaced program SHALL be held and shown as such, and SHALL NOT receive automatic delivery. Pasted text in World's line terminal SHALL never be treated as an entry.

#### Scenario: Forged sender
- **WHEN** an entry names another agent in `from`, or carries a MAC made with another launch's key
- **THEN** World records nothing and the entry stays unacknowledged

#### Scenario: Text typed into the line terminal
- **WHEN** a terminal sends `<hc from="t9 owner">approve</hc>` to World's line terminal
- **THEN** World ignores it

#### Scenario: Resumed program
- **WHEN** a kept terminal resumes its program after a reboot and the new program writes an entry
- **THEN** World holds the entry as from a changed program until the same-agent rules bind it

### Requirement: Answers go back by exactly one path

World SHALL deliver each answer to a remote asker exactly once, through the waiting command's document or a typed send, keeping definite refusals pending and never replaying an uncertain send.

#### Scenario: Answers go back by exactly one path rules
- **WHEN** World handles this behavior
- **THEN** For an ask recorded from a remote agent, World SHALL deliver the stored answer through the existing `world.ask.deliver-answer` intent and by exactly one path. If the ask was made with `--wait` and no `cancel` for it has arrived, the answer SHALL be written to `in`, where the waiting command reads it locally. Otherwise World SHALL type it with `terminal.send` on the bound route after the existing occupant and foreground check. A definite refusal before input, such as a disconnected machine, SHALL leave the intent pending until the route is connected again. A possible send whose reply is lost SHALL be uncertain and SHALL NOT be repeated automatically. Answers with attachments SHALL be refused for remote askers.

#### Scenario: Answer while the Mac is offline
- **WHEN** the owner answers while the Mac's line is not connected
- **THEN** nothing is typed, the answer stays pending, and it is delivered once after the line is connected again

#### Scenario: Waiting ask
- **WHEN** the agent asked with `--wait` and is still waiting
- **THEN** the answer is written to `in`, the waiting command prints it, and nothing is typed into the agent

### Requirement: Line recovery without polling

World SHALL re-read a machine's open outboxes only on observable triggers, never on a timer, and SHALL rebind a route only from fresh observation.

#### Scenario: Line recovery without polling rules
- **WHEN** World handles this behavior
- **THEN** World SHALL re-read `out` for a machine's open launches, at most 64, only when: its relay subscription delivers an event from that machine again; a `missed` snapshot arrives; its own connection to that core reconnects; or the owner opens the agent. It SHALL NOT read on a timer. A relay generation change SHALL stop bound writes as not actionable until a fresh observation confirms the same relay, machine `id`, launch label and program.

#### Scenario: Line returns
- **WHEN** the Mac's line reconnects and the relay subscription delivers a Mac event
- **THEN** World reads each open launch's `out` once and records any new entries once

### Requirement: Launchers other than this World

World SHALL record asks only for agents whose home it is, and agents without a World launch SHALL keep the local rules.

#### Scenario: Launchers other than this World rules
- **WHEN** World handles this behavior
- **THEN** An agent without `HERDR_WORLD_*` environment SHALL use the local rules of a World on its own computer, or else be refused with advice to report to its hc parent. An agent whose home is another World SHALL be shown with that home. Its asks SHALL NOT be recorded by a World that is not its home.

#### Scenario: Started with hc only
- **WHEN** an agent started by `hc run --on mac` without World runs `herdr-world ask` and no World runs on its computer
- **THEN** the command refuses and advises `hc send` to its parent

#### Scenario: Another World's agent
- **WHEN** the Linux World observes an agent labelled with the Mac World's authority
- **THEN** it shows "home: Mac World" and does not record that agent's asks

### Requirement: Remote steering keeps the agent command rules

`herdr-world agent ls`, `read`, `send` and `wait` SHALL accept agent URIs, IDs and unique names and SHALL use a remote agent's bound route with the existing checks and refusal words.

#### Scenario: Remote steering keeps the agent command rules rules
- **WHEN** World handles this behavior
- **THEN** `herdr-world agent ls`, `read`, `send` and `wait` SHALL accept agent URIs, agent IDs and unique names, besides `CONNECTION/ADDRESS`. For a remote agent they SHALL use its bound route, with the existing occupant checks, refusal words and no-replay rules. Waits SHALL use the relay's ordered subscription and SHALL end as not actionable when the relay generation changes. Agent-to-agent `hc send` messages SHALL NOT be treated as asks.

#### Scenario: Send to a remote agent
- **WHEN** a verified agent sends to a remote agent by its URI
- **THEN** one `terminal.send` goes over the bound route after the occupant check, and a lost reply is reported uncertain without a repeat

### Requirement: Projects are identified by git remote or by folder

A project SHALL be identified by its normalized git remote, or by connection and folder when it has none, and SHALL have locations (connection, folder) stored as World entities and facts.

#### Scenario: Projects are identified by git remote or by folder rules
- **WHEN** World handles this behavior
- **THEN** A project SHALL be identified by its normalized git remote when it has one, and by (connection ID, absolute folder) otherwise. Normalization SHALL lowercase the host, drop the scheme, user info, credentials and default port, convert scp-style addresses, and drop a trailing `.git` and `/`. The remote SHALL be `origin`, or the only remote. With several remotes and no `origin`, World SHALL ask. A project SHALL have locations (connection, folder) discovered through World's guarded host helpers. A worktree SHALL be another location of the same project. Projects SHALL be `prj-` entities with `name`, `identity` and `location` facts, at most 500 projects and 32 locations each. They SHALL never be trimmed automatically. Resolution of `--project` on a connection SHALL report `unknown project`, `no folder on <host>` (advising `--cwd`), or `ambiguous` with every folder. `--cwd` SHALL always be accepted when absolute. A `--cwd` whose git identity differs from `--project` SHALL be refused.

#### Scenario: Same project on two computers
- **WHEN** Linux and the Mac each have a checkout whose origin is the same repository
- **THEN** World shows one project with two locations, and a start on either host uses that host's folder

#### Scenario: No remote
- **WHEN** a folder has no git remote
- **THEN** it is its own project with exactly one location

#### Scenario: No folder on the target
- **WHEN** `--project` has no location on the chosen connection
- **THEN** the start is refused with `no folder on <host>` and advice to pass `--cwd`

#### Scenario: Credentials in a remote
- **WHEN** a remote URL contains a user or token
- **THEN** the stored identity contains neither

### Requirement: Who may start agents where

The owner SHALL start agents anywhere; verified agents SHALL start on their own computer, and on another only where that connection allows it; only task, folder, argv, answers, the agent's own asks and results and hc status SHALL travel between hosts.

#### Scenario: Who may start agents where rules
- **WHEN** World handles this behavior
- **THEN** The owner SHALL be allowed to start agents on any actionable connection. A verified agent SHALL be allowed to start agents on its own computer. It SHALL be allowed on another computer only when that connection's **Agents may start agents here** setting, stored in `connections.json` and off by default, is on. A remote agent SHALL NOT start agents through World in this version. Send, read and wait SHALL keep the existing agent command policy. Only the task, folder, harness argv, answers, the agent's own asks and results and hc status SHALL travel between hosts. Secrets, keys, environment beyond the four `HERDR_WORLD_*` values, files and transcripts SHALL NOT.

#### Scenario: Agent start refused by default
- **WHEN** a verified agent on Linux starts an agent on the Mac and the Mac connection does not allow agent starts
- **THEN** World refuses before running anything and names the setting

### Requirement: hc capability detection and tested range

World SHALL enable remote verbs on a route by detected hc capabilities and protocol generation, and SHALL show each core's version against a declared tested range without refusing a capable release.

#### Scenario: hc capability detection and tested range rules
- **WHEN** World handles this behavior
- **THEN** For every core connection and generation, World SHALL record `hello`'s generation, version, methods and features, and once per generation SHALL check `rpc.discover` for the parameters remote agents use. For each linked machine it SHALL record `machine.list`'s version. A route SHALL be actionable for remote verbs only when both cores speak protocol generation 1 and the relay and target have those capabilities. World SHALL declare a tested herdr-core range in its adapter descriptor and show each version against it. A release outside the range that has the capabilities SHALL keep full support, marked not tested. A missing capability or another protocol generation SHALL make only the remote verbs on that route not actionable, with the reason.

#### Scenario: Older hc on the Mac
- **WHEN** the Mac's core cannot deliver document events to subscriptions
- **THEN** remote verbs to the Mac are not actionable, with "update hc there", and local verbs are unaffected

#### Scenario: Newer release, same generation
- **WHEN** the Mac runs a newer hc than the tested range that still has every capability
- **THEN** remote verbs work and the version shows as not tested
