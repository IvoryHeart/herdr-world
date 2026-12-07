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
- **THEN** World reads them with plain `sh` over SSH, using only individual quoted standard commands, never a multi-line shell script

#### Scenario: Compressed transcripts on a Herdr-TUI-only host

- **WHEN** World reads a Codex `.jsonl.zst` transcript on a Herdr-TUI-only host without a zstd tool
- **THEN** whole, prefix and incremental reads preserve the compressed bytes before World decompresses them locally for Chat, History and the transcript census; downloads retain the original bytes

#### Scenario: An hc too old for a read

- **WHEN** buildbox's hc answers `needs_update` for `machine.exec`
- **THEN** buildbox's places that need it are unavailable with "update hc", and World doesn't read them over SSH

### Requirement: Nothing required on another host

A read on another host SHALL NOT require Bun, Node or Python there, and World SHALL NOT run Python on any host. World SHALL parse what it reads on its own computer, and SHALL keep each read bounded and fenced by connection ID and generation. World SHALL NOT install anything on another host.

#### Scenario: No interpreter on the host

- **WHEN** World reads colleges, memory and usage on a host with none of Bun, Node or Python
- **THEN** every read completes or is unavailable for another named reason, and none fails for a missing interpreter

### Requirement: Nothing stored on another host but the per-launch MCP file

World SHALL NOT store anything on another host except the University's per-launch MCP file. On a herdr-core host it SHALL be written beside the agent's terminal with hc's `terminal.put`, so hc removes it with the terminal. On a Herdr-TUI-only host it SHALL be written over SSH, readable only by the user, removed when the agent ends, and swept again at reconnect.

#### Scenario: The per-launch MCP file

- **WHEN** an agent hired onto buildbox from the University ends
- **THEN** its MCP file is gone with its terminal, and World has left no other file on buildbox

### Requirement: Publish one host per machine

World SHALL publish each host as one machine, in today's host order (the startup default first). A host's published id SHALL stay today's key (`local` or `ssh:<destination>`). A permanent core id (from `hello`, or from `machine.list` for a linked machine) SHALL be added as an alias. A core connection SHALL join the host whose alias matches its core id; a Herdr TUI connection SHALL join the host with its SSH destination or `local`. Adding aliases SHALL NOT split a host.

#### Scenario: One machine reached twice

- **WHEN** macbook is connected through Herdr TUI and through herdr-core over the same SSH destination
- **THEN** World publishes one host for macbook with both runtimes under it, its id unchanged from before core ids were added

### Requirement: Publish reach and sections

In the same revision as its host grouping, World SHALL publish each host's reach (the route that answered, and what is missing) and, for the University, Library, Observatory and Apartments, one section per host. A section SHALL carry its id (`<place>/<host id>`), host id, label, one colour per host (its first runtime connection's), its state (`live`, `reading`, `unavailable` or `offline`), reason, what would fix it, as-of time, tab count, needs-you count and allowed actions.

#### Scenario: A section still reading

- **WHEN** World has connected to macbook and its first read of macbook's memory files has not finished
- **THEN** the `library/<macbook's id>` section is `reading`, with no count and no allowed action

#### Scenario: An unavailable section

- **WHEN** macbook's Codex keeps its login in the system keyring
- **THEN** macbook's Observatory section carries "Codex limits not read: login kept in the keyring", while its usage from logs stays `live`
- **AND** Town, the World view and `herdr-world ls --json` show that section `live`, with its count and that reason, also when macbook is the only host

### Requirement: A live section says what it could not read

A section's reason SHALL say why it is not live; a live section's reason SHALL say what World could not read there and why. A live Observatory section read with nothing to count SHALL NOT show a count of 0 without that reason. An Observatory section whose limits World has never read SHALL be `live` with no count and no reason, its limits read when it opens.

#### Scenario: No limits recorded on a host

- **WHEN** World reads macbook's limits and neither Codex nor Claude Code has recorded any there
- **THEN** macbook's Observatory section is `live` with a count of 0 and a reason naming each harness whose limits were not read

#### Scenario: Limits never read

- **WHEN** World has not yet read macbook's limits
- **THEN** macbook's Observatory section is `live` with no count and no reason, and its limits are read when the section opens

### Requirement: Views read the published sections

Town, the World view and the CLI SHALL read the published hosts, reach and sections, and SHALL NOT work out a section's label, state, count, order or colour themselves. An offline host's sections SHALL keep their last facts with their as-of time and allow no action. The World view SHALL keep an island per host for its offices and open each per-host building with the same sections Town shows.

#### Scenario: Town and the World view agree

- **WHEN** Town and the World view show the Library with the same four hosts
- **THEN** both show the same four host sections, in the same order, with the same labels, counts and states

#### Scenario: The CLI matches Town

- **WHEN** the user runs `herdr-world ls --json` while pi-lab is offline
- **THEN** it lists pi-lab's reach and each of its sections: offline, with the same as-of time Town shows, and no allowed actions

### Requirement: Host file reach is generation-scoped

World SHALL probe file reach once per immutable connection ID and runtime generation, retain failures for that generation and discard retired replies. `host_grouping.hosts` SHALL publish aliases, first-runtime colour and the selected route, generation, state, missing facts and fix. Missing core methods or `needs_update` SHALL say "update hc" without SSH fallback.

#### Scenario: An unavailable generation is read repeatedly

- **WHEN** several consumers ask for a host's reach and the probe fails
- **THEN** that generation is probed once, all consumers see that failure, and only a new generation probes again

#### Scenario: A generation ends before its probe replies

- **WHEN** a host reconnects while its old probe is still running
- **THEN** the old reply changes neither the new reach nor the published revision
