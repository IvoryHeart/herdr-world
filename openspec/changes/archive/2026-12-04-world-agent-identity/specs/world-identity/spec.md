## ADDED Requirements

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
