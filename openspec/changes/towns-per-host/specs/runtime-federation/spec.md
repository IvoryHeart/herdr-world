## ADDED Requirements

### Requirement: Read a herdr-core host through its API

World SHALL read a herdr-core host's files, and run read-only commands there, with hc's `file.read` and `machine.exec`. It SHALL use the host's own core connection with no `on` when World has one, and otherwise the bound relay route of `world-remote-agents`: relay R and the linked machine whose id equals the host's core id, fenced by R's connection ID and generation. A read SHALL NOT switch between the two within a connection generation.

#### Scenario: A herdr-core host without Bun, Node or Python

- **WHEN** World reads harness skills, memory files and usage logs on macbook, which runs herdr-core and has none of Bun, Node or Python
- **THEN** World lists and reads them through macbook's own core connection with `machine.exec` and `file.read`, and no command it runs needs Bun, Node or Python or goes over plain SSH

### Requirement: Plain sh only on Herdr-TUI-only hosts

World SHALL use plain `sh` over SSH only on a host whose only runtime is Herdr TUI. A herdr-core host whose hc lacks a method World needs, or answers `needs_update`, SHALL make that place unavailable with "update hc". World SHALL NOT fall back to SSH or to another connection.

#### Scenario: A Herdr-TUI-only host

- **WHEN** World reads pi-lab's memory files, and pi-lab runs only Herdr TUI
- **THEN** World reads them with plain `sh` over SSH, using only standard commands

#### Scenario: An hc too old for a read

- **WHEN** buildbox's hc answers `needs_update` for `machine.exec`
- **THEN** buildbox's places that need it are unavailable with "update hc", and World doesn't read them over SSH

### Requirement: Nothing required on another host

A read on another host SHALL NOT require Bun, Node or Python there; World MAY use them where present. World SHALL parse what it reads on its own computer, and SHALL keep each read bounded and fenced by connection ID and generation. World SHALL NOT install anything on another host.

#### Scenario: No interpreter on the host

- **WHEN** World reads colleges, memory and usage on a host with none of Bun, Node or Python
- **THEN** every read completes or is unavailable for another named reason, and none fails for a missing interpreter

### Requirement: Nothing stored on another host but the per-launch MCP file

World SHALL NOT store anything on another host except the University's per-launch MCP file. On a herdr-core host it SHALL be written beside the agent's terminal with hc's `terminal.put`, so hc removes it with the terminal. On a Herdr-TUI-only host it SHALL be written over SSH, readable only by the user, removed when the agent ends, and swept again at reconnect.

#### Scenario: The per-launch MCP file

- **WHEN** an agent hired onto buildbox from the University ends
- **THEN** its MCP file is gone with its terminal, and World has left no other file on buildbox

### Requirement: Sign-in tokens stay on their host

Where a World also runs on a harness's host and this World can reach it, that World SHALL make any request that needs the harness's sign-in token and share only the answer. Otherwise the request SHALL run on that host, and only its answer SHALL come back. Only where the host can't run it SHALL World make it, holding the token in memory only for that request, never storing, logging or publishing it.

#### Scenario: The host's own World reads its limits

- **WHEN** a World also runs on macbook and this World can reach it
- **THEN** macbook's World reads macbook's account limits locally, and only the numbers reach this World

#### Scenario: Secrets stay on the host

- **WHEN** World reads a harness's account limits on buildbox, which runs no World, and buildbox can run the request
- **THEN** the request that uses the sign-in token runs on buildbox, and only the limit numbers reach World

### Requirement: Publish one host per machine

World SHALL publish each host as one machine, this computer first, then World's host order. A host's published id SHALL stay today's key (`local` or `ssh:<destination>`). A permanent core id (from `hello`, or from `machine.list` for a linked machine) SHALL be added as an alias. A core connection SHALL join the host whose alias matches its core id; a Herdr TUI connection SHALL join the host with its SSH destination or `local`. Adding aliases SHALL NOT split a host.

#### Scenario: One machine reached twice

- **WHEN** macbook is connected through Herdr TUI and through herdr-core over the same SSH destination
- **THEN** World publishes one host for macbook with both runtimes under it, its id unchanged from before core ids were added

### Requirement: Publish reach, place status and counts

In the same revision as its host grouping, World SHALL publish each host's reach (the route that answered, and what is missing), each host's place status for its University, Library, Observatory, Apartments and office buildings, the shared places' status, each host's needs-you count, and Reception's and the Post office's counts per host. A place status SHALL carry its state (`live`, `reading`, `unavailable` or `offline`), reason, as-of time, plaque counts and allowed actions.

#### Scenario: A place still reading

- **WHEN** World has connected to macbook and its first read of macbook's memory files has not finished
- **THEN** macbook's Library status is `reading`, with no count and no allowed action

#### Scenario: An unavailable place

- **WHEN** macbook's Codex keeps its login in the system keyring
- **THEN** macbook's Observatory status carries "Codex limits not read: login kept in the keyring", while its usage from logs stays `live`

### Requirement: Views read the published towns

Views and the CLI SHALL read the published hosts, reach, place status and counts, and SHALL NOT work out a state, count, order or grouping themselves. An offline host's places SHALL keep their last facts with their as-of time and allow no action. One shared layout function SHALL turn the published order, the host count and the window size into map cells for every view that draws towns.

#### Scenario: Town and the 3D view agree

- **WHEN** Town and the 3D view draw the same four hosts in the same window size
- **THEN** both place them with the shared layout function, in the same order, in the same cells

#### Scenario: The CLI matches Town

- **WHEN** the user runs `herdr-world ls --json` while pi-lab is offline
- **THEN** it lists pi-lab's reach and each place's status: offline, with the same as-of time Town shows, and no allowed actions
