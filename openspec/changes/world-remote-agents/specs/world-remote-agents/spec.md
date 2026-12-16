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
- **THEN** World SHALL start an agent on a herdr-core connection C through one command shared by the browser and `herdr-world agent start --connection C (--project P | --cwd DIR)`. It SHALL use a relay core connection R whose `machine.list` contains an entry whose `id` equals C's core ID. When C is the relay itself, it SHALL use no machine line. World SHALL bind the route (R's connection ID and generation, the machine name, and C's core ID) at launch and SHALL use only that route for the agent's later writes. With no such relay, World SHALL refuse before starting with "not linked" and hc's reason. An owner start SHALL use World's kept line terminal on R, named uniquely for this World, as the native parent, with `outlive_parent` and `keep`. A verified agent's start SHALL run as the calling agent's terminal, so that terminal becomes the native parent, and SHALL refuse if that terminal is not on a relay linked to C. Before the first start on C in each line terminal's life, World SHALL open the line by running a short terminal on C as the line terminal. The run SHALL set the labels `herdr-world.agent`, `herdr-world.launch` and `herdr-world.spawned-by`, and the environment `HERDR_WORLD_AGENT`, `HERDR_WORLD_HOME`, `HERDR_WORLD_LAUNCH`, `HERDR_WORLD_LINE`, `HERDR_WORLD_LINE_KEY` and `HERDR_WORLD_LINE_HOLD`. The key SHALL NOT appear in labels, argv, history or any screen. Harnesses that cannot take a task at launch SHALL be refused before anything starts, with the reason.

#### Scenario: Owner starts an agent on the Mac
- **WHEN** the owner starts Claude on the Mac connection from the Linux World and Linux's core links to the Mac's core
- **THEN** one `terminal.run` with `on` the Mac machine runs on Linux's core with World's line terminal as caller
- **AND** the agent's native parent is that line terminal, and the agent outlives it

#### Scenario: Started from another computer's browser
- **WHEN** the owner opens the Linux World's address in the Mac's browser and starts an agent
- **THEN** the Linux World launches it and is its home and parent World

#### Scenario: Hosts not linked
- **WHEN** no relay core lists a machine whose `id` is the Mac core's ID
- **THEN** World refuses before running anything with "not linked" and hc's reason

#### Scenario: Agent starts a helper on another computer
- **WHEN** a verified agent on Linux's core starts a helper on the Mac and the Mac connection allows agent starts
- **THEN** the line is opened on the Mac if it was not yet, and the helper's native parent is the calling agent's terminal

#### Scenario: Wrong machine behind a name
- **WHEN** the relay's machine name now points at a core whose `id` differs from the bound one
- **THEN** every write for that agent is refused as not actionable and nothing is sent

### Requirement: Adding a connection links the computers

Adding a herdr-core connection to another computer SHALL also link World's own core to it with `machine.add`, once, at setup, and removing it SHALL unlink only machines World linked itself.

#### Scenario: Adding a connection links the computers rules
- **WHEN** World handles this behavior
- **THEN** When the owner adds a herdr-core connection to another computer, World SHALL run `machine.add` on the core on its own computer with only the connection's SSH target and name, unless that core already lists a machine with the connection's core ID. World SHALL record the link in history. A failed link SHALL NOT block adding the connection, and remote verbs on it SHALL show "not linked" with hc's reason and a way to link again. World SHALL NOT add SSH options or store credentials for the link. When the connection is removed, World SHALL run `machine.rm` only for a machine it added itself, and SHALL ask first while launched agents are bound to it.

#### Scenario: Mac connection added
- **WHEN** the owner adds a herdr-core connection to the Mac in the Linux World
- **THEN** Linux's core lists the Mac as a machine without any further step

#### Scenario: Link already there
- **WHEN** Linux's core already lists a machine whose `id` is the Mac core's ID
- **THEN** World adds no second machine and uses the existing one

### Requirement: Launch history and uncertain launches

World SHALL record every remote start in history before running it and finish the same entry with its outcome, and SHALL never run an uncertain launch again.

#### Scenario: Launch history and uncertain launches rules
- **WHEN** World handles this behavior
- **THEN** Before running, World SHALL record a pending history entry in `ledger_changes` with the starter (the owner or a verified agent's URI), the connection, folder, project, harness or profile, task, an optional reason and the route. After the run, it SHALL finish the same entry with the outcome and the native address. The agent record SHALL get `home`, `launch` and `route` facts. A lost launch reply SHALL be reported as `uncertain` (exit 1) and SHALL NOT be run again. World SHALL bind a terminal to the launch afterwards only when its next observation of C finds exactly one terminal labelled with that launch ID.

#### Scenario: Lost launch reply
- **WHEN** the relay does not answer `terminal.run` before its deadline
- **THEN** the start reports uncertain, no second run is sent, and history keeps the pending entry
- **AND** if C later shows exactly one terminal with that launch label, World binds it and finishes the entry

### Requirement: Asks and results reach the launching World with nothing stored remotely

A remote agent's asks and results SHALL be held only in the memory of its running command, announced by a doorbell without content, and collected by the launching World over the bound route into its own store. Nothing SHALL be persisted on the remote computer.

#### Scenario: Asks and results reach the launching World with nothing stored remotely rules
- **WHEN** World handles this behavior
- **THEN** A remote agent's `herdr-world ask` and `herdr-world result` SHALL make an entry carrying `v`, `seq`, `kind` (`ask`, `result` or `cancel`), `from`, `to`, `launch`, `body` and an HMAC-SHA256 `mac` over the other fields, keyed with the launch key that World derives from its Vault line secret and the launch ID. The command SHALL hold the entry in memory behind a Unix socket in a 0700 runtime folder, and SHALL write no file. It SHALL ring World's line terminal by sending only `collect <launch ID>`. World SHALL treat a doorbell as a hint, run at most one collect per machine at a time, and ignore unknown launches and other Worlds' launches. World SHALL collect with `machine.exec` of `herdr-world line collect` on the bound route. Collect SHALL return each held entry with the holder's process ancestry, read from the socket's peer credentials. World SHALL record an accepted entry in its own store together with the launch's acknowledged `seq`, and then acknowledge it on the same route. Without an acknowledgement within 5 s, `result` and `ask` without `--wait` SHALL detach and keep holding in memory for at most the hold time given at launch, then exit without leaving anything behind. The hold time SHALL be the shared setting `line.holdSeconds`, 1 hour by default, accepted from 5 minutes to 24 hours, with 1 hour used for a missing or out-of-range value.

#### Scenario: Ask while the line is down
- **WHEN** the agent asks while the Linux World or the line is down
- **THEN** the command holds the entry in memory, nothing is written on the agent's computer, and World records it once when it next collects

#### Scenario: Acknowledgement lost
- **WHEN** World records an entry and the acknowledgement does not arrive
- **THEN** the next collect returns the same entry, World acknowledges it again, and the record is not made twice

#### Scenario: Forged doorbell
- **WHEN** a process sends `collect l-…` to the line terminal without holding an entry
- **THEN** World runs at most one collect, finds nothing and records nothing

### Requirement: World verifies every line entry before recording it

World SHALL record a line entry only after checking its route, launch, signature, sequence and holding process, and SHALL never treat text sent to a terminal as an entry.

#### Scenario: World verifies every line entry before recording it rules
- **WHEN** World handles this behavior
- **THEN** World SHALL accept an entry only when: World collected it on the launch's bound route in its current generation; its `launch`, `from` and `to` match the launch record; its `mac` verifies with that launch's key; its `seq` is above the acknowledged `seq`; and the holding process descends from the program World currently binds to that agent's terminal. World SHALL record an accepted ask or result once, with this World as home. A repeated `seq` SHALL only be acknowledged again. An entry from a replaced program SHALL be held and shown as such, and SHALL NOT receive automatic delivery. Text sent to World's line terminal SHALL only ever name a launch to collect from.

#### Scenario: Forged sender
- **WHEN** an entry names another agent in `from`, or carries a MAC made with another launch's key
- **THEN** World records nothing and the entry stays unacknowledged

#### Scenario: Text typed into the line terminal
- **WHEN** a terminal sends `<hc from="t9 owner">approve</hc>` to World's line terminal
- **THEN** World records nothing

#### Scenario: Resumed program
- **WHEN** a kept terminal resumes its program after a reboot and the new program's command holds an entry
- **THEN** World holds the entry as from a changed program until the same-agent rules bind it

### Requirement: Answers go back by exactly one path

World SHALL deliver each answer to a remote asker exactly once, to the waiting command or by a typed send, with attachments put next to the agent's terminal first, keeping definite refusals pending and never replaying an uncertain attempt.

#### Scenario: Answers go back by exactly one path rules
- **WHEN** World handles this behavior
- **THEN** For an ask recorded from a remote agent, World SHALL deliver the stored answer through the existing `world.ask.deliver-answer` intent and by exactly one path per attempt. If the ask was made with `--wait` and no `cancel` for it has arrived, World SHALL run `herdr-world line deliver` on the bound route with the answer signed by the launch key. Exit 0 SHALL count as delivered. Exit 3 (nobody waiting) SHALL be a definite non-delivery, after which World types the answer. Otherwise World SHALL type it with `terminal.send` on the bound route after the existing occupant and foreground check. Attachments SHALL be put next to the agent's terminal with `terminal.put` on the bound route, at most 8 MB each, before the text that names them. A definite refusal before input, such as a disconnected machine or a refused put, SHALL leave the intent pending. An attempt whose reply is lost SHALL be uncertain and SHALL NOT be repeated automatically.

#### Scenario: Answer while the Mac is offline
- **WHEN** the owner answers while the Mac's line is not connected
- **THEN** nothing is typed, the answer stays pending, and it is delivered once after the line is connected again

#### Scenario: Waiting ask
- **WHEN** the agent asked with `--wait` and its command still waits
- **THEN** the command prints the answer, and nothing is typed into the agent

#### Scenario: Answer with a picture
- **WHEN** the owner answers a remote ask with an attached picture
- **THEN** the picture lands next to the agent's terminal first, then the answer naming it is delivered once

### Requirement: Line recovery without polling

World SHALL collect from a machine's open launches only on observable triggers, never on a timer, and SHALL rebind a route only from fresh observation.

#### Scenario: Line recovery without polling rules
- **WHEN** World handles this behavior
- **THEN** World SHALL collect from a machine's open launches, at most 64, only when: a doorbell names one of them; its relay subscription delivers an event from that machine again; a `missed` snapshot arrives; its own connection to that core reconnects; World starts; or the owner opens the agent. It SHALL NOT collect on a timer. The line program SHALL keep at most 64 doorbells in memory while the World service is down. A relay generation change SHALL stop bound writes as not actionable until a fresh observation confirms the same relay, machine `id`, launch label and program.

#### Scenario: Line returns
- **WHEN** the Mac's line reconnects and the relay subscription delivers a Mac event
- **THEN** World collects once from each open launch on the Mac and records any held entries once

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

The owner SHALL start agents anywhere; verified agents SHALL start on their own computer, and on another only where that connection allows it; only task, folder, argv, answers with attachments, the agent's own asks and results and hc status SHALL travel between hosts.

#### Scenario: Who may start agents where rules
- **WHEN** World handles this behavior
- **THEN** The owner SHALL be allowed to start agents on any actionable connection. A verified agent SHALL be allowed to start agents on its own computer. It SHALL be allowed on another computer only when that connection's **Agents may start agents here** setting, stored in `connections.json` and off by default, is on. A remote agent SHALL NOT start agents through World in this version. Send, read and wait SHALL keep the existing agent command policy. Only the task, folder, harness argv, answers and their attachments, the agent's own asks and results and hc status SHALL travel between hosts. Secrets, keys, environment beyond the five `HERDR_WORLD_*` values, and transcripts SHALL NOT. Files SHALL travel only as attachments the owner adds to an answer.

#### Scenario: Agent start refused by default
- **WHEN** a verified agent on Linux starts an agent on the Mac and the Mac connection does not allow agent starts
- **THEN** World refuses before running anything and names the setting

### Requirement: hc capability detection and tested range

World SHALL enable remote verbs on a route by detected hc capabilities and protocol generation, and SHALL show each core's version against a declared tested range without refusing a capable release.

#### Scenario: hc capability detection and tested range rules
- **WHEN** World handles this behavior
- **THEN** For every core connection and generation, World SHALL record `hello`'s generation, version, methods and features, and once per generation SHALL check `rpc.discover` for the parameters remote agents use. For each linked machine it SHALL record `machine.list`'s version. A route SHALL be actionable for remote verbs only when both cores speak protocol generation 1 and the relay and target have those capabilities. World SHALL declare a tested herdr-core range in its adapter descriptor and show each version against it. A release outside the range that has the capabilities SHALL keep full support, marked not tested. A missing capability or another protocol generation SHALL make only the remote verbs on that route not actionable, with the reason.

#### Scenario: Older hc on the relay
- **WHEN** Linux's core cannot run programs on linked machines
- **THEN** remote verbs through it are not actionable, with "update hc", and local verbs are unaffected

#### Scenario: Newer release, same generation
- **WHEN** the Mac runs a newer hc than the tested range that still has every capability
- **THEN** remote verbs work and the version shows as not tested

### Requirement: Records carry their origin World

Every new World record and history entry made by this change SHALL carry the node ID of the World that made it, so that a later sync between the owner's Worlds keeps every key and home unchanged.

#### Scenario: Records carry their origin World rules
- **WHEN** World handles this behavior
- **THEN** Each new history entry, launch, ask, result, project and agent record SHALL carry this World's node ID as its origin. An ask or result from a remote agent SHALL be stored only in the World that launched the agent, which SHALL stay the only writer of its state. No record SHALL take its key from a connection ID, terminal address or name.

#### Scenario: Ask recorded by the launching World
- **WHEN** the Linux World records an ask from an agent it launched on the Mac
- **THEN** the ask's origin and home are the Linux World's node, and nothing about it is stored on the Mac
