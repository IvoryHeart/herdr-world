## ADDED Requirements

### Requirement: Read another host through its runtime

World SHALL read a host's files, and run read-only commands there, through that host's herdr-core API: `file.read` and `machine.exec`. It SHALL use one of two routes:
- the host's own herdr-core connection, with no `on`;
- the bound relay route of `world-remote-agents`: relay connection R and a linked machine whose permanent id equals the host's core id. That route is fenced by R's connection ID and generation.

A read SHALL use the host's own core connection when World has one, and the relay route only otherwise. A read SHALL NOT switch between the two within a connection generation.

World SHALL use plain `sh` over SSH only on a host whose only runtime is Herdr TUI. A herdr-core host whose hc lacks a method World needs, or answers `needs_update`, SHALL make that place unavailable with "update hc". It SHALL NOT fall back to SSH or to another connection.

A read SHALL NOT require Bun, Node or Python on the host, though it MAY use them where present. World SHALL parse what it reads on its own computer, and SHALL keep each read bounded and fenced by connection ID and generation.

World SHALL NOT install anything on another host. It SHALL NOT store anything there except the University's per-launch MCP file:
- on a herdr-core host, written beside the agent's terminal with hc's `terminal.put`, so that hc removes it with the terminal;
- on a Herdr-TUI-only host, written over SSH, readable only by the user, removed when the agent ends, and swept again at reconnect.

A harness's sign-in token SHALL be used on its own host: the request that needs it runs there, and only its answer comes back. Only where the host can't run that request SHALL World make it from its own computer. It SHALL then hold the token in memory only, for that one request, and SHALL NOT store, log or publish it.

#### Scenario: A herdr-core host without Bun, Node or Python

- **WHEN** World reads harness skills, memory files and usage logs on macbook, which runs herdr-core and has none of Bun, Node or Python
- **THEN** World lists and reads them through macbook's own core connection, with `machine.exec` and `file.read`. No command it runs there needs Bun, Node or Python, and none goes over plain SSH.

#### Scenario: A Herdr-TUI-only host

- **WHEN** World reads pi-lab's memory files, and pi-lab runs only Herdr TUI
- **THEN** World reads them with plain `sh` over SSH, using only standard commands

#### Scenario: An hc too old for a read

- **WHEN** buildbox's hc answers `needs_update` for `machine.exec`
- **THEN** buildbox's places that need it are unavailable with "update hc", and World doesn't read them over SSH

#### Scenario: The per-launch MCP file

- **WHEN** an agent hired onto buildbox from the University ends
- **THEN** its MCP file is gone with its terminal, and World has left no other file on buildbox

#### Scenario: Secrets stay on the host

- **WHEN** World reads a harness's account limits on buildbox, and buildbox can run the request
- **THEN** the request that uses the sign-in token runs on buildbox, and only the limit numbers reach World

### Requirement: Publish towns, reach and place status

World SHALL publish, in the same revision as its host grouping:
- **each host as one machine,** this computer first, then World's host order. Each host's published id SHALL stay stable: today's key (`local` or `ssh:<destination>`) is kept as the id. A permanent core id is added to a host as an alias: from `hello` for a directly connected core, or from `machine.list` for a linked machine. A core connection SHALL join the host whose alias matches its core id. A Herdr TUI connection SHALL join the host with its SSH destination (or `local`). Adding core ids SHALL NOT split a host that is one host today.
- **each host's reach:** the route that answered, and what is missing;
- **each host's place status** for its University, Library, Observatory, Apartments and office buildings, and the shared places' status. Each has a state (`live`, `reading`, `unavailable` or `offline`), a reason, an as-of time, the plaque's counts and the allowed actions.
- **each host's needs-you count,** and Reception's and the Post office's counts per host.

Views and the CLI SHALL read these, and SHALL NOT work out a state, count, order or grouping themselves. An offline host's places SHALL keep their last facts with their as-of time, and allow no action. One shared layout function SHALL turn the published order, the count and the window's width class into map cells, for every view that draws towns.

#### Scenario: One machine reached twice

- **WHEN** macbook is connected through Herdr TUI and through herdr-core over the same SSH destination
- **THEN** World publishes one host for macbook with both runtimes under it, its id unchanged from before core ids were added

#### Scenario: A place still reading

- **WHEN** World has connected to macbook and its first read of macbook's memory files has not finished
- **THEN** macbook's Library status is `reading`, with no count and no allowed action

#### Scenario: An unavailable place

- **WHEN** macbook's Codex keeps its login in the system keyring
- **THEN** macbook's Observatory status carries "Codex limits not read: login kept in the keyring", while its usage from logs stays `live`

#### Scenario: Town and the 3D view agree

- **WHEN** Town and the 3D view draw the same four hosts on the same width class
- **THEN** both place them with the shared layout function, in the same order, with the same cells

#### Scenario: The CLI matches Town

- **WHEN** the user runs `herdr-world ls --json` while pi-lab is offline
- **THEN** it lists pi-lab's reach and each place's status: offline, with the same as-of time Town shows, and no allowed actions
