## ADDED Requirements

### Requirement: A section per host in per-host buildings

Town SHALL stay one town, with one building of each kind and an office per host. The University, Library, Observatory and Apartments SHALL each have one section per host World publishes, named with the building's word: University campuses, Library blocks, Observatory missions and Apartments blocks. A section SHALL show only its host's facts and offer only its host's actions. The shared places SHALL stay as they are.

#### Scenario: Three hosts

- **WHEN** World publishes atlas, buildbox and pi-lab and the user opens the Library
- **THEN** Town still has one Library, with three blocks: atlas, buildbox and pi-lab. The buildbox block shows only buildbox's memory files.

#### Scenario: Shared places unchanged

- **WHEN** World publishes three hosts
- **THEN** the Board, Reception, Post office, Integrations, Vault, Warehouse, Shipyard and Harbour stand once each, as they do with one host, with no sections

### Requirement: Sections shown outside a building

With two or more hosts, each per-host building SHALL show a flag per host outside it, in World's published host order and the host's published colour. An offline host's flag SHALL be grey. After six flags, a "+N" flag SHALL stand for the rest. The plaque SHALL add the number of sections ("Library · 3 blocks") and a needs-you mark when a section needs the user. With one host, the building SHALL look as it does today.

#### Scenario: Flags with an offline host

- **WHEN** World publishes atlas, buildbox and pi-lab, and pi-lab is offline
- **THEN** the Library shows three flags in published order, pi-lab's grey, and its plaque reads "Library · 3 blocks"

#### Scenario: One host

- **WHEN** World publishes only atlas
- **THEN** the per-host buildings show no flags and no section line, as today

### Requirement: The section strip

An open per-host building SHALL show its sections as one strip of tabs in its top band, in published host order. Each tab SHALL show the host's colour and name, "this computer" on World's own host, and the section's published count and needs-you count. With one host there SHALL be no strip. Past six tabs on a laptop, or three on a phone, a list button SHALL list every section with its status and counts. The strip SHALL NOT scroll sideways or need a swipe.

#### Scenario: Three hosts on a laptop and a phone

- **WHEN** World publishes atlas, buildbox and pi-lab and the user opens the Observatory, on a 1440 × 900 window or a 390 × 844 phone
- **THEN** the band shows three tabs, "atlas mission · this computer", "buildbox" and "pi-lab", each with its count

#### Scenario: Ten hosts

- **WHEN** World publishes ten hosts and the user opens the University on a laptop
- **THEN** the band shows six tabs and a "Campuses (10)" button, which lists all ten campuses with their status and counts
- **AND** on a phone it shows three tabs and the same button

### Requirement: The first section shown

Opening a per-host building SHALL show, in this order: the section of the host the opener named (a link, an agent's or room's menu, a search result); otherwise the section last used in that building in this browser; otherwise this computer's section. Pressing a tab, or `[` and `]`, SHALL switch sections and keep the building open. The keys SHALL be Town actions in Keyboard shortcuts and stay silent while the user types.

#### Scenario: Opened for an agent

- **WHEN** the user opens Memory from the menu of an agent on buildbox
- **THEN** the Library opens on the buildbox block

#### Scenario: Reopened

- **WHEN** the user last viewed the pi-lab block, closed the Library and opens it again from its building
- **THEN** the Library opens on the pi-lab block

#### Scenario: Next section

- **WHEN** the atlas block is shown and the user presses `]`
- **THEN** the buildbox block shows and the Library stays open

### Requirement: Section status

Each section SHALL show the status World publishes for it:
- live: its facts and its actions;
- reading: "Still reading", never zero, and no actions;
- unavailable: greyed, with the reason and what would fix it, and no actions;
- offline: greyed with "offline · as of <time>", its last facts marked "as of", and every action off with its reason.

While a section is open, its building and its host's office SHALL stay lit and the rest of Town SHALL dim.

#### Scenario: A section still reading

- **WHEN** World has connected to macbook and has not finished its first read of macbook's memory files
- **THEN** the macbook block reads "Still reading", shows no count and offers no actions

#### Scenario: A Windows host

- **WHEN** a host is a Windows computer with only a Herdr TUI runtime
- **THEN** each of its sections it can't serve is unavailable with its reason, and its office stands as today

#### Scenario: An offline section

- **WHEN** pi-lab disconnects while its Library block is open
- **THEN** the block stays open, greyed, reading "offline · as of 14:05", with its last books marked "as of" and Edit disabled with the reason

### Requirement: Search across sections

Town's search SHALL find items in every section, each result naming its building and section, and choosing one SHALL open that building on that section. A building's own search SHALL cover every section by default, grouped by section, with a toggle for the shown section only.

#### Scenario: Town search

- **WHEN** the user searches Town for "deploy notes" and a memory file of that name exists on buildbox
- **THEN** the result reads "deploy notes · Library · buildbox block", and choosing it opens the Library on the buildbox block

#### Scenario: Building search

- **WHEN** the user searches the Library for "release" and matches exist on atlas and pi-lab
- **THEN** the results are grouped under the atlas block and the pi-lab block

### Requirement: Second host acceptance

Every per-host building's section SHALL work for a remote host that has plain `sh` but no Bun, Node, Python or `herdr-world` CLI, whether that host runs only herdr-core or only Herdr TUI. It SHALL show the host's facts or say what is missing, and its actions SHALL work or be refused with the reason.

#### Scenario: Second host, herdr-core only

- **WHEN** World is connected to buildbox, which runs only herdr-core with none of Bun, Node, Python or the `herdr-world` CLI, and the user opens buildbox's campus, block, mission and Apartments block
- **THEN** each shows buildbox's facts or is unavailable with a reason naming what is missing, and none fails with "neither Bun nor Node" or "Python 3"
- **AND** hiring onto buildbox starts the agent through herdr-core with its parent link, or is refused with the reason. The hire card says that without the `herdr-world` CLI there, the agent can report only to its parent.

#### Scenario: Second host, Herdr TUI only

- **WHEN** World is connected to pi-lab, which runs only Herdr TUI with none of Bun, Node, Python or the `herdr-world` CLI, and the user opens its sections
- **THEN** each shows pi-lab's facts read with plain `sh` over SSH, or is unavailable with its reason
- **AND** hiring onto pi-lab starts the agent with today's Herdr launch and no parent link. The hire card says that without the `herdr-world` CLI there, the agent's asks and results can't reach World.

### Requirement: Limits per host in Observatory missions

Each Observatory mission SHALL show its own host's usage and limits only, never a total or a gauge shared across hosts. Where World publishes the same opaque account id for two hosts, each mission MAY note it ("Same account as on macbook").

#### Scenario: Limits per host

- **WHEN** atlas and macbook each have a Claude login, and World publishes the same account id for both
- **THEN** each mission shows only its own host's limits and may note "Same account as on" the other host, and no view adds the two together

### Requirement: Section links carry their host

A link to a per-host building SHALL name its host's published id (`town/<place>?host=<host id>`), and every view SHALL open that building on that host's section from it.

#### Scenario: Open from another view

- **WHEN** the user opens Memory for macbook from the Board's hub
- **THEN** Town shows, and the Library opens in place on the macbook block
