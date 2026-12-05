# World identity

## Purpose

Give World-owned records store-issued identity independent of source IDs and
runtime fences. The current implementation covers the SQLite identity allocator and
verified source bindings; claims and remaining JSON-family ID creation remain
in the active `world-protocol-identity` change.

## Requirements

### Requirement: World IDs

WorldStorage SHALL provide a shared asynchronous ID allocator for new World-owned
records in `world.sqlite`.

#### Scenario: ID entropy, reservations and shutdown

- **WHEN** World allocates or retains World IDs
- **THEN** Each new ID SHALL contain a lowercase kind prefix and
  eight random base32 symbols. The store SHALL check existing reservations and
  reserve the ID durably before returning it. IDs SHALL NOT derive from counters,
  clocks, source native IDs, labels, paths or runtime fences.

  Existing SQLite IDs and record IDs imported from the ledger JSON store SHALL
  remain unchanged and SHALL be reserved against new allocation. Allocation SHALL
  check all registered families, regardless of a legacy ID's prefix. Reservations
  SHALL survive record deletion, history retention and restart. A restored stopped
  backup SHALL resume with fresh entropy and its saved registry, rather than a
  rolled-back sequence. Closing storage SHALL refuse new allocation and drain
  admitted allocations before releasing the worker.

#### Scenario: Imported IDs collide with new candidates
- **WHEN** a random candidate equals an existing imported ID, including one in a
  different record family
- **THEN** the store retries without changing the imported record's ID

#### Scenario: An old record is trimmed
- **WHEN** retention removes a SQLite record and its replay history
- **THEN** its ID remains reserved and cannot be allocated to another record

#### Scenario: Restore a stopped backup
- **WHEN** World opens an earlier stopped copy of its database
- **THEN** new IDs use fresh randomness and exclude that copy's reserved IDs

#### Scenario: Acknowledgement is lost
- **WHEN** ID reservation commits but the caller never receives the reply
- **THEN** reopening the store retains that reservation and never reissues it

### Requirement: Verified source bindings

A World record that claims identity with a source entity SHALL refer to it only through
a binding that names:
- the adapter;
- the source instance, which for Herdr is the connection ID;
- the entity kind;
- the native ID;
- the continuity evidence for that kind.

#### Scenario: Binding evidence, states and kind lifetimes

- **WHEN** World binds or resolves a source entity
- **THEN** **Per-kind declarations.** Each record kind SHALL declare its evidence, the continuity
  paths it accepts, its absence rule and its lifetime. No general rule SHALL override a
  kind's declaration.

  **Continuity paths.** The only ways a binding moves to another native ID SHALL be:
  - a witnessed terminal ID appearing under a new native ID in a current, complete
    listing of the same runtime;
  - the result of a move World itself performed, naming the new native ID for the
    witnessed terminal;
  - explicit user action.

  Source events, labels, working directories, agent kinds, reused pane IDs and runtime
  generations SHALL NOT prove continuity.

  **Absence.** The only authoritative absences SHALL be:
  - a close observed on the current runtime generation for the bound target;
  - a qualified not-found on the current runtime generation;
  - a current, complete listing in which every witnessed terminal is absent.

  **States.** A binding SHALL be in one of four states:
  - **attached:** a current, complete observation shows the native ID exactly once with
    matching evidence;
  - **unresolved:** the source is offline, stale, filtered or partially listed; the
    record has not been observed since World started; or the native ID, terminal or
    session appears more than once in one current observation;
  - **unconfirmed:** the native ID is present in a current observation, but the evidence
    does not match;
  - **ended:** an absence the kind declares has occurred, while the binding still names
    the checked target.

  Rules for each state:
  - Only attached bindings SHALL authorize actions, and only through a freshly qualified
    target.
  - An unresolved binding SHALL keep its saved native ID and evidence unchanged.
  - An unconfirmed binding SHALL become attached only by explicit user action or a rule
    its record kind declares.
  - A record whose agent session is the explicit unknown identity SHALL bind to its
    terminal.

  **Existing kinds keep their current rules:**
  - **Board strings:** follow only moves World performs. They end only on an observed
    close or a qualified not-found, and stay unresolved while their target is missing
    from the topology. A string bound to a workspace or tab that held no terminals keeps
    its weak evidence: it is attached while the target exists, and never authorizes
    Send.
  - **Terminal appearance:** stays with its record while any witnessed terminal is
    present, including after a lost move acknowledgement. It is reclaimed only when a
    current, complete listing shows every witnessed terminal absent.
  - **Tab colour:** follows appearance, and is also dropped on an observed tab close.
  - **Agent interest:** follows its terminal and is dropped only by a complete pane
    listing of the current runtime that omits it.

  **Layout preferences are not bindings.** This covers Board card positions, pins and
  folds, and the workspace and host colours saved under card keys. They claim no
  identity. Each SHALL:
  - key on the connection profile and native ID only;
  - carry no continuity evidence;
  - be inherited when a native ID is reused.

  Tab colours stay terminal appearance, under the Terminal colour requirement.

#### Scenario: Host offline
- **WHEN** a bound entity's host is offline or its listing is partial
- **THEN** the binding is unresolved, keeps its saved target, authorizes nothing and is
  not ended

#### Scenario: Herdr restart reuses pane IDs
- **WHEN** Herdr restarts and restores a pane with the same pane ID but a new terminal
- **THEN** a binding evidenced by the old terminal becomes unconfirmed, not attached

#### Scenario: World restarts while Herdr keeps running
- **WHEN** World restarts and then observes the same terminals as before
- **THEN** bindings evidenced by those terminals become attached again without asking
  the user

#### Scenario: Move performed by World
- **WHEN** World moves a pane, and the move result names its new pane ID for the
  witnessed terminal
- **THEN** a Board string and an appearance record bound to that pane follow it and
  stay attached

#### Scenario: Move reply lost
- **WHEN** World moves a coloured pane, the move reply is lost, and a later complete
  listing of the same runtime shows the witnessed terminal under a new pane ID
- **THEN** the appearance record and its colour follow the terminal, and nothing is
  reclaimed

#### Scenario: Pane moved outside World
- **WHEN** a pane with a Board string is moved in Herdr's own interface
- **THEN** the string stays unresolved until a qualified not-found or an observed close,
  as today, and is never ended by the old pane ID's absence alone

#### Scenario: Duplicate native identity
- **WHEN** one current observation shows the same session or terminal in two panes
- **THEN** the binding stays unresolved, authorizes nothing and is not ended

#### Scenario: A workspace ID is reused
- **WHEN** Herdr restarts and a new workspace reuses a workspace ID that had a Board card
  position and a workspace colour
- **THEN** the new workspace inherits that position and colour, as today.
  - A Board string witnessed by the old workspace's terminals becomes unconfirmed, not
    attached.
  - A string bound while the workspace held no terminals keeps today's weak-evidence
    rule, and stays attached while the workspace exists

#### Scenario: Look-alike entity
- **WHEN** a new pane has the same label, directory and agent kind as an ended one
- **THEN** no ended or unconfirmed binding attaches to it without the user

### Requirement: Fences are not identity

A durable record SHALL NOT store any of these as its identity:
- a runtime generation;
- a transport, observation or subscription epoch;
- a service incarnation.

Work that captured such fences SHALL recheck them before it acts. Work persisted by
one service incarnation SHALL re-resolve its bindings to fresh qualified targets in the
next incarnation before it acts.

#### Scenario: Persisted work after a service restart
- **WHEN** work captured a host's runtime generation and World restarts before
  dispatching it
- **THEN** the work re-resolves its binding to the current runtime and dispatches only
  if the binding is attached and its other checks pass

### Requirement: Per-field claims

A field that more than one source can report SHALL carry claims.

#### Scenario: Claims, display and action authority

- **WHEN** World handles a field reported by multiple sources
- **THEN** Each claim SHALL
  record:
  - the value;
  - the source that delivered it, and its author when known and different;
  - when it was observed;
  - whether it was reported or inferred;
  - the source's revision, when the source has one.

  Several claims SHALL coexist for one field.
  - Each field SHALL declare the rule that chooses what to display.
  - A claim SHALL be removed only by its own source's complete listing or an explicit
    retraction. Another source's silence SHALL NOT remove it.
  - A verb SHALL declare which claims authorize it, rather than using the most recent
    claim.
  - A harness's native session or thread ID SHALL be a claim about the agent, never
    World's identity for it.

#### Scenario: Two sources disagree
- **WHEN** Herdr reports an agent idle and World infers it working from its transcript
- **THEN** both claims are kept with their sources, and the field's display rule
  chooses what is shown

#### Scenario: One source goes quiet
- **WHEN** one source stops reporting a field that another source still reports
- **THEN** the other source's claim remains, and the silent source's claim is removed
  only by its own complete listing or retraction

#### Scenario: Authority for a send
- **WHEN** a send needs the agent session in a pane
- **THEN** only the pane's current reported session authorizes it, not an inferred or
  older claim

### Requirement: Explicit record lifetimes

Each kind of World record SHALL declare what happens when its binding ends: archive,
clear, keep unresolved, or move to "Needs a home".

#### Scenario: Record-specific end and restart rules

- **WHEN** World manages record lifetimes and source evidence
- **THEN** Durable identity alone SHALL NOT
  extend a record's lifetime. Desk marks/recent opens and the watchlist have these lifetimes:

  - Watchlist follows its witnessed terminal on its original source, including a
    uniquely observed terminal move. Complete current absence clears it.
  - Desk metadata requires its captured known session. Complete current terminal
    absence or a replacement ends the capture as bounded unassociated history.
    Missing known-session evidence never silently retargets a saved mark.
  - Unknown-session Desk captures require process-local live ownership; terminal
    reuse cannot carry review through World/runtime restart or null-to-known
    ownership. A later returning known fingerprint cannot inherit an intervening
    owner's review. No durable runtime/incarnation identity is invented.
  - Offline, partial, stale and duplicate observations attach nothing. Known
    restart captures remain unresolved/protected until fresh complete source
    classification or confirmed unavailability. Fresh native progress names a new
    Desk stop; older progress cannot erase a newer mark. Exact Undo and bounded
    recency/display expiry retain their existing behavior.
  - Retired completion receipts remain in a private draining archive under the
    storage contract. Only fresh same-source/terminal/known-session/unchanged native
    sequence evidence can convert one into Desk. Unknown receipts never resolve;
    neither a name nor terminal-only evidence establishes continuity.

#### Scenario: Watchlist after a restart
- **WHEN** World restarts and then verifies the original terminal in a complete,
  current, unambiguous observation of its original source
- **THEN** its saved watch reappears with the same World ID and a fresh runtime
  projection; before verification it remains unresolved

#### Scenario: A bound tab closes
- **WHEN** a tab bound to a Board string is closed on the current runtime
- **THEN** the string follows its declared lifetime and moves to "Needs a home"

### Requirement: World agent identity

World SHALL give each occupant of any supported harness it observes one agent record with a store-issued `a-` World ID. The store, resolver and snapshot SHALL apply the same identity rules to every harness, including Claude Code, Codex, Kimi, Grok, Pi, oh-my-pi, Muse and Antigravity; adding a supported harness SHALL NOT require new agent identity rules.

#### Scenario: Supported harness without a stable session ID
- **WHEN** World observes a supported harness but its runtime reports no readable session ID or transcript path
- **THEN** the occupant gets an agent record with an unknown conversation, keeps its ID while the witnessed seat is held, has no conversation-based resume or same-agent offer, and ends if its terminal closes with nothing known to resume

#### Scenario: Agent identity continuity and end

- **WHEN** World observes or manages an agent
- **THEN** The ID SHALL be immutable and never reused. Names, folders and harness kinds SHALL be labels and claims, never identity. An agent SHALL be live, away, unresolved or ended. It SHALL keep its ID across renames, moves between rooms or desks, World restarts, new conversations in its own terminal, and moves or resumes that World performs. It SHALL end only when the user ends it, or when it is away with no seat and no known conversation. An ended agent SHALL never return automatically, and its record SHALL be kept.

#### Scenario: Renamed and moved in Herdr
- **WHEN** a live agent's pane is renamed and moved to another tab, and a complete listing still witnesses its terminal
- **THEN** it keeps its agent ID, facts and conversation, and only its labels and evidence change

#### Scenario: World restarts
- **WHEN** World starts again before any connection has been observed
- **THEN** every saved agent is unresolved, keeps its facts, and becomes live again only on the witnessed terminal

#### Scenario: Another harness takes the terminal
- **WHEN** a Codex agent's terminal later runs Claude Code
- **THEN** the Codex agent becomes away and the Claude Code occupant gets a new agent

#### Scenario: Terminal closes with nothing to resume
- **WHEN** an agent's terminal closes while its conversation is unknown or empty
- **THEN** the agent ends, and it is not restored by a later terminal with the same name or folder

### Requirement: Agent seat binding and same-agent evidence

An agent's place SHALL be a `seat` binding under verified source bindings, with the connection ID, witnessed terminal and harness kind as evidence.

#### Scenario: Same-agent evidence and conflicts

- **WHEN** World binds an agent to a seat
- **THEN** Pane, tab and room IDs SHALL be evidence only. An observation SHALL be the same agent only through the witnessed terminal in a current, complete listing of the same runtime, through World's own move or resume result naming the terminal, or through the user's confirmation. A conversation resumed in a terminal World did not start SHALL produce a new agent and an offer to confirm it as the earlier agent. It SHALL NOT be merged automatically. One terminal SHALL hold at most one agent.

#### Scenario: World resumes an agent after a runtime restart
- **WHEN** a runtime restart leaves an agent away and World resumes its conversation in a new terminal
- **THEN** World's resume result binds the same agent to the new terminal

#### Scenario: Conversation resumed by hand
- **WHEN** the user resumes an away agent's conversation in a terminal World did not start
- **THEN** the occupant is a new agent, World offers "Same agent as" the earlier agent, and only the user's confirmation binds the earlier agent and retires the new one

#### Scenario: Same name, different terminals
- **WHEN** two terminals run agents with the same label
- **THEN** they are two agents with two IDs

### Requirement: Agent ambiguity binds nothing

World SHALL NOT attach, move or end an agent's seat on ambiguous evidence.

#### Scenario: Ambiguous agent observations

- **WHEN** World assesses an agent's identity or conversation
- **THEN** A partial, stale or failed listing, a terminal listed twice, or one conversation claimed by two live terminals SHALL leave the agents involved unresolved or in conflict, with their seats, facts and conversations unchanged. Reused pane IDs, names, folders and runtime generations SHALL never prove continuity. An agent that is unresolved, or whose conversation is unknown or in conflict, SHALL NOT authorize actions that need its conversation.

#### Scenario: Duplicate terminal in one listing
- **WHEN** one runtime listing names a witnessed terminal twice
- **THEN** no agent binds to either copy and both stay unresolved until a clean listing

#### Scenario: One Claude conversation in two terminals
- **WHEN** two live Claude processes report the same conversation
- **THEN** that conversation is in conflict for both agents, nothing merges, and resume and move refuse with the reason

#### Scenario: Host offline
- **WHEN** a connection's host stops answering
- **THEN** its agents become unresolved with cached labels, and none of them ends

### Requirement: Agent conversation claim

Each agent SHALL have a declared conversation field with per-field claims.

#### Scenario: Conversation source precedence

- **WHEN** World reads an agent's conversation claim
- **THEN** Only a source naming the foreground process's own conversation SHALL set it, in this order: the harness's per-process record (Claude Code `sessions/<pid>.json` fenced by the process start time; the one Codex thread that the process holds, excluding sub-agent threads), Herdr's harness report, the launch argument until the record is read, the newest session the harness saved for the agent's folder (Grok Build, Antigravity and Muse Code on the World host, Pi on the agent's host) when no other agent of that harness on the connection works in that folder, and the user's link in Chat. This SHALL apply on Herdr TUI and herdr-core, locally and over a connection's SSH read path. Titles and transcript inference SHALL NOT set it, and folder recency only as that last source. The conversation SHALL be known, empty, unknown with a reason, or in conflict. World SHALL re-read it when the runtime reports a change for the terminal and otherwise at most every 5 seconds per process. A new conversation in the same seat SHALL become current, and the previous one SHALL stay in the agent's history.

#### Scenario: Codex agent that has not spoken yet
- **WHEN** a Codex process holds one thread lock and its thread has no saved turn
- **THEN** the agent's conversation is empty with that thread ID, and starting fresh loses nothing

#### Scenario: Claude agent on Herdr TUI without a hook report
- **WHEN** Herdr reports no session for a Claude pane but the pane's foreground process has a Claude process record with a matching start time
- **THEN** the agent's conversation is known from that record

#### Scenario: New conversation in place
- **WHEN** a live agent's process record names a different conversation after `/clear`
- **THEN** the agent keeps its ID, the new conversation becomes current, and the earlier one remains in its history

#### Scenario: Conversation cannot be read
- **WHEN** a host cannot be read, the process changed during the read, or a process holds more than one main thread
- **THEN** the conversation is unknown with that reason, and actions that need it refuse and show the reason

#### Scenario: Codex keeps the threads it left
- **WHEN** a Codex process still holds an earlier thread's lock after `/new` or `/resume`
- **THEN** the earlier thread is not the agent's current conversation, and neither is the thread written last; the conversation is unknown with that reason while the process holds several main threads

#### Scenario: Codex attached to a shared app-server
- **WHEN** a Codex process was read and holds no thread itself, because a shared `codex app-server` holds its threads
- **THEN** the conversation is unknown with that reason; World does not attribute the app-server's threads to it, its launch arguments do not name it, and Chat does not infer one from the app-server's threads

#### Scenario: Two agents of one harness in one folder
- **WHEN** nothing else names the conversation of two Grok Build, Antigravity, Pi or Muse Code agents working in the same folder on one connection
- **THEN** neither conversation is named by the folder; each is unknown with that reason, and Chat shows the reason

#### Scenario: A folder claim never disagrees
- **WHEN** the runtime's report or a stronger source names a conversation for an agent whose folder suggests another
- **THEN** the stronger source's conversation is published, without a conflict

#### Scenario: Sources disagree
- **WHEN** Herdr's harness report and the process record name different conversations
- **THEN** the conversation is in conflict, shows both sources, and authorizes nothing until they agree

### Requirement: One agent record for every view

The World snapshot SHALL carry one entry per agent ID with its name, colour, look, status text, Town and Board placement, groups, interest, profile, state, conversation state and source or reason, and seat, and SHALL carry `agent_id` on each terminal row it attributes, all under one revision.

#### Scenario: Agent projection and field ownership

- **WHEN** a World view reads or changes an agent
- **THEN** Town, Desk, Board, Spaces and the `herdr-world` CLI SHALL read these fields from that entry, SHALL select agents by `agent_id`, SHALL NOT decide which agent a terminal is, and SHALL change a field only through an agent operation naming the agent ID. An agent's room and host SHALL come from its seat. A shown colour SHALL come from one shared resolver: the agent's own colour, else its tab's place colour, else the colour inherited from its spawning agent, else its room's chosen colour, else the room's default. A chosen colour SHALL always win over an inherited one. A rename SHALL update the record and then the runtime's name, and a rename observed in the runtime SHALL update the record. Grouping agents by machine or runtime SHALL follow the one World Group runtimes setting in every view.

#### Scenario: Three views, one agent
- **WHEN** Town, Desk and Board render from the same snapshot
- **THEN** each agent appears once per view, with the same name, colour, look, status text, room, groups and conversation state

#### Scenario: Colour set in Town
- **WHEN** the user picks a colour for an agent in Town
- **THEN** the colour is the agent's field, and Desk, Board and `herdr-world` show it at the next revision

#### Scenario: Colour set from the CLI
- **WHEN** `herdr-world colour set` changes an agent's colour
- **THEN** Town, Desk and Board show the new colour at the next revision, through the same field

#### Scenario: Appearance follows the agent across a native move
- **WHEN** the user picks a colour, look and status text for an agent, and Herdr then moves its pane so the same terminal and agent appear under new pane and tab IDs, or World confirms the agent resumed in another terminal
- **THEN** the agent keeps its colour, look and status text, because they are fields of its record and not of the old pane or tab, and every view shows them on its new tab at the next revision

#### Scenario: Renamed in Herdr
- **WHEN** the user renames an agent's tab inside Herdr
- **THEN** the agent's name changes in its record, and every view shows the new name

#### Scenario: Grouping changed
- **WHEN** the user switches Group runtimes from one per machine to one per runtime
- **THEN** Town buildings, the Desk navigator and Board host zones split the same way for the same agents

#### Scenario: Pin set in Town
- **WHEN** the user pins an agent's desk in Town
- **THEN** the pin is the agent's Town placement, and it stays with the agent after a rename or a move

### Requirement: Current caller location

World SHALL resolve a verified CLI caller's current pane, tab and room from its
runtime, using launch-time IDs only as lookup aliases. New caller labels and
actor snapshots SHALL use that location on the qualified connection. Previously
recorded actor snapshots SHALL retain their recorded location. Resolution SHALL
preserve process-ancestry verification and original answer-recipient authority.

#### Scenario: TUI pane moved with a launch alias

- **WHEN** a local caller retains its launch-time pane ID after Herdr moves the
  pane and resolves that alias to its current location
- **THEN** `whoami`, new asks, results and Board history attribute the caller to
  the returned current pane, tab and room, with the same witnessed terminal
- **AND** history, asks and results recorded before the move keep their old actor

#### Scenario: Core terminal moved between rooms

- **WHEN** a local verified herdr-core terminal moves to another desk and room
- **THEN** new caller snapshots carry its current tab and room from World, while
  retaining the core terminal's native ID

#### Scenario: Asker attempts to answer after moving

- **WHEN** a verified asker moves to another pane, tab or room and attempts to
  answer its own question recorded before the move
- **THEN** World refuses the answer using the asker's stable connection and
  terminal identity, including when no automatic-delivery recipient was captured
- **AND** the question remains unanswered with its original actor snapshot
- **AND** this ownership match grants no original-recipient delivery or
  acknowledgement authority

#### Scenario: Agent resumed in another runtime

- **WHEN** an agent resumes on the destination of a move between TUI and core
- **THEN** its new requests are attributed to its verified destination connection,
  pane, tab and room, even when the process inherits a claim for the other runtime
- **AND** earlier actor snapshots retain their source location

#### Scenario: A launch alias does not verify the caller

- **WHEN** a process claims another terminal's launch alias after that terminal moves
- **THEN** the alias alone does not grant verified identity or original answer
  recipient authority

### Requirement: Local CLI caller verification on supported platforms

World SHALL verify local CLI caller claims on Linux and macOS using the process
owning the client end of the loopback connection and its ancestry. Inspection
SHALL be bounded and read-only. A pane ID or shared process group alone SHALL
NOT grant authority; existing qualified connection and recipient checks apply.

#### Scenario: Local Linux or macOS caller runs inside its claimed pane

- **WHEN** the loopback client socket has one process owner and that process or
  an ancestor is among the local pane's reported processes
- **THEN** World verifies the caller on that pane's connection
- **AND** a herdr-core caller must descend from its terminal's program under the
  existing nearest-runtime and occupant checks

#### Scenario: Socket or ancestry cannot establish ownership

- **WHEN** the socket is ambiguous, shared across processes, missing or unreadable,
  the inspection exceeds its limits, or ancestry does not match the claimed pane
- **THEN** the caller remains unverified without another connection supplying authority

#### Scenario: Caller verification is unsupported

- **WHEN** a caller uses an unsupported platform such as Windows and World refuses
  an ask that requires verification
- **THEN** the refusal includes "caller verification is unavailable on this platform"
- **AND** the caller remains unverified
