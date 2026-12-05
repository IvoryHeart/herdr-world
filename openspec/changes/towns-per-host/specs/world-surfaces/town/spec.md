## ADDED Requirements

### Requirement: A section per host in per-host buildings

Town SHALL stay one town, with one building of each kind and an office per host. The University, Library, Observatory and Apartments SHALL each have one section per host World publishes, called a host and labelled with the host's name, the same word in every building. A section SHALL show only its host's facts and offer only its host's actions. The shared places SHALL stay as they are.

#### Scenario: Three hosts

- **WHEN** World publishes atlas, buildbox and pi-lab and the user opens the Library
- **THEN** Town still has one Library, with three hosts: atlas, buildbox and pi-lab. The buildbox section shows only buildbox's memory files.

#### Scenario: Shared places unchanged

- **WHEN** World publishes three hosts
- **THEN** the Board, Reception, Post office, Integrations, Vault, Warehouse, Shipyard and Harbour stand once each, as they do with one host, with no sections

### Requirement: What a section holds

A section SHALL hold the building's existing inside for its host only: in the University, a college per harness; in the Library, that host's shelves; in the Observatory, that host's gauges and boards per harness, never another host's reading; in the Apartments, that host's harness blocks, each with a floor per day. Hiring from a University section SHALL default the destination to that section's host.

#### Scenario: Apartments nesting

- **WHEN** pi-lab has Claude and Codex conversations from Monday and Tuesday and the user opens the Apartments on the pi-lab section
- **THEN** the section shows a Claude block and a Codex block, each with a Monday floor and a Tuesday floor, and nothing from another host

#### Scenario: Hiring from a host's University section

- **WHEN** the user hires a Codex agent from the University's buildbox section
- **THEN** the hire card's destination host is buildbox

### Requirement: Section counts

World SHALL publish each section's plaque count and needs-you count as follows:
- University: ready harnesses; needs you: installed harnesses that need sign-in;
- Library: memory files; no needs-you count;
- Observatory: harnesses with limits read; needs you: harnesses whose limit is reached or runs out early;
- Apartments: past conversations found; no needs-you count.

#### Scenario: A mission that needs you

- **WHEN** buildbox's Claude limit is reached and its Codex limit is on pace
- **THEN** the Observatory's buildbox tab shows 2 limits read and a needs-you count of 1, and the Observatory's plaque shows its needs-you mark

### Requirement: Sections shown outside a building

With two or more hosts shown, each per-host building SHALL show a flag per shown host, in World's published host order and the host's published colour, grey when offline. After six flags, one "+N" flag SHALL stand for the rest. The plaque SHALL add the number of hosts ("Library · 3 hosts") and a needs-you mark when a section has a needs-you count. With one host, the building SHALL look as it does today. The Observatory's sign SHALL show this computer's limits and name it.

#### Scenario: Flags with an offline host

- **WHEN** World publishes atlas, buildbox and pi-lab, and pi-lab is offline
- **THEN** the Library shows three flags in published order, pi-lab's grey, and its plaque reads "Library · 3 hosts"

#### Scenario: Ten hosts outside

- **WHEN** World publishes ten hosts, on a 1440 × 900 window or a 390 × 844 phone
- **THEN** each per-host building shows six flags and a "+4" flag, and its plaque reads, for example, "Library · 10 hosts"

#### Scenario: One host

- **WHEN** World publishes only atlas
- **THEN** the per-host buildings show no flags and no section line, as today, and the Observatory's sign reads atlas's limits

### Requirement: The section strip

An open per-host building SHALL show its sections as one strip of tabs in its top band, in published host order. Each tab SHALL show the host's colour and name, "this computer" on World's own host, and the section's published counts. With one host there SHALL be no strip. Past six tabs on a laptop, or three on a phone, a list button SHALL list every section with its status and counts. The strip SHALL NOT scroll sideways or need a swipe.

#### Scenario: One host inside

- **WHEN** World publishes only atlas and the user opens the Library
- **THEN** the band reads "Library · atlas", with no strip, as today

#### Scenario: Three hosts on a laptop and a phone

- **WHEN** World publishes atlas, buildbox and pi-lab and the user opens the Observatory, on a 1440 × 900 window or a 390 × 844 phone
- **THEN** the band shows three tabs, "atlas · this computer", "buildbox" and "pi-lab", each with its counts

#### Scenario: Ten hosts

- **WHEN** World publishes ten hosts and the user opens the University on a laptop
- **THEN** the band shows six tabs and a "Hosts (10)" button, which lists all ten hosts with their status and counts
- **AND** on a phone it shows three tabs and the same button

### Requirement: The first section shown

Opening a per-host building SHALL show, in this order: the section of the host the opener named (a link, an agent's or room's menu, a search result); otherwise the section last used in that building in this browser; otherwise this computer's section. A named host World doesn't publish SHALL count as none named. Pressing a tab, or `[` and `]`, SHALL switch sections and keep the building open. The keys SHALL be Town actions in Keyboard shortcuts and stay silent while the user types.

#### Scenario: Opened for an agent

- **WHEN** the user opens Memory from the menu of an agent on buildbox
- **THEN** the Library opens on the buildbox section

#### Scenario: Reopened

- **WHEN** the user last viewed the pi-lab section, closed the Library and opens it again from its building
- **THEN** the Library opens on the pi-lab section

#### Scenario: Next section

- **WHEN** the atlas section is shown and the user presses `]`
- **THEN** the buildbox section shows and the Library stays open

### Requirement: Sections follow the Hosts filter

A host the Hosts filter hides SHALL have no tab, flag or plaque count in any per-host building, and its sections SHALL not be searched. If the open section's host is hidden, the building SHALL show the first shown section in published order. If every host is hidden, the building SHALL say so and offer the Hosts filter.

#### Scenario: The open section's host is hidden

- **WHEN** the pi-lab section is open and the user unticks pi-lab in the Hosts filter
- **THEN** pi-lab's tab and flag go, the plaque reads "Library · 2 hosts", and the Library shows the first shown host

### Requirement: Section status

Each section SHALL show the status World publishes for it:
- live: its facts and its actions;
- reading: "Still reading", never zero, and no actions;
- unavailable: greyed, with the reason and what would fix it, and no actions;
- offline: greyed with "offline · as of <time>", its last facts marked "as of", and every action off with its reason.

While a section is open, its building and its host's office SHALL stay lit and the rest of Town SHALL dim.

#### Scenario: A section still reading

- **WHEN** World has connected to macbook and has not finished its first read of macbook's memory files
- **THEN** the macbook section reads "Still reading", shows no count and offers no actions

#### Scenario: An unavailable section

- **WHEN** buildbox's hc answers `needs_update` for `machine.exec` and the user opens the Library on the buildbox section
- **THEN** the block is greyed, reads the reason and "To fix: update hc on buildbox", and Edit and every other action are off

#### Scenario: A Windows host

- **WHEN** a host is a Windows computer with only a Herdr TUI runtime
- **THEN** its Library section is unavailable with "Windows hosts aren't supported", as today; its University section shows harness readiness from Herdr's `integration.list`; its Observatory and Apartments sections are unavailable with "Needs a Unix shell"; its office stands as today

#### Scenario: An offline section

- **WHEN** pi-lab disconnects while its Library block is open
- **THEN** the block stays open, greyed, reading "offline · as of 14:05", with its last books marked "as of" and Edit disabled with the reason

### Requirement: Search across sections

Town's search SHALL cover the names each shown section keeps ready (file, skill, harness and conversation names), bounded per host. Each result SHALL name its building and section; choosing one SHALL open that building on that section. A building's own search SHALL cover those names in every section, grouped by section, and lines inside files only in the open section. Offline results SHALL be marked "as of"; a reading or unavailable section SHALL be listed as not searched, with why.

#### Scenario: Town search

- **WHEN** the user searches Town for "deploy notes" and a memory file of that name exists on buildbox
- **THEN** the result reads "deploy notes · Library · buildbox", and choosing it opens the Library on the buildbox section

#### Scenario: Building search

- **WHEN** the user searches the Library for "release" and matching file names exist on atlas and pi-lab, while macbook is still reading
- **THEN** the results are grouped under the atlas section and the pi-lab section, and a line reads "macbook: not searched, still reading"

#### Scenario: Offline results

- **WHEN** pi-lab is offline and its last kept names include "release checklist"
- **THEN** the result is listed under the pi-lab section, marked "as of 14:05"

### Requirement: Second host acceptance

Every per-host building's section SHALL work for a remote host that has plain `sh` but no Bun, Node, Python or `herdr-world` CLI, whether that host runs only herdr-core or only Herdr TUI. It SHALL show the host's facts or say what is missing, and its actions SHALL work or be refused with the reason.

#### Scenario: Second host, herdr-core only

- **WHEN** World is connected to buildbox, which runs only herdr-core with none of Bun, Node, Python or the `herdr-world` CLI, and the user opens buildbox's University, Library, Observatory and Apartments sections
- **THEN** each shows buildbox's facts or is unavailable with a reason naming what is missing, and none fails with "neither Bun nor Node" or "Python 3"
- **AND** hiring onto buildbox starts the agent through herdr-core with its parent link, or is refused with the reason. The hire card says that without the `herdr-world` CLI there, the agent can report only to its parent.

#### Scenario: Second host, Herdr TUI only

- **WHEN** World is connected to pi-lab, which runs only Herdr TUI with none of Bun, Node, Python or the `herdr-world` CLI, and the user opens its sections
- **THEN** each shows pi-lab's facts read with plain `sh` over SSH, or is unavailable with its reason
- **AND** hiring onto pi-lab starts the agent with today's Herdr launch and no parent link. The hire card says that without the `herdr-world` CLI there, the agent's asks and results can't reach World.

### Requirement: Limits per host in the Observatory

Each Observatory section SHALL show its own host's usage and limits only, never a total or a gauge shared across hosts. Where World publishes the same opaque account id for two hosts, each section MAY note it ("Same account as on macbook").

#### Scenario: Limits per host

- **WHEN** atlas and macbook each have a Claude login, and World publishes the same account id for both
- **THEN** each Observatory section shows only its own host's limits and may note "Same account as on" the other host, and no view adds the two together

### Requirement: Section links carry their host

A link to a per-host building SHALL name its host's published id, percent-encoded (`town/<place>?host=<host id>`), and every view SHALL open that building on that host's section from it. A link whose host id World no longer publishes, for example after a profile's destination changed, SHALL open as if no host were named.

#### Scenario: Open from another view

- **WHEN** the user opens Memory for macbook from the Board's hub
- **THEN** Town shows, and the Library opens in place on the macbook section

#### Scenario: A stale link

- **WHEN** a link names `ssh:old-name`, and that host's profile now points at a new destination
- **THEN** the Library opens on the last used section, else this computer's

### Requirement: The World view shows the same sections

The World view SHALL keep an island per host for its offices, and its per-host buildings SHALL show the same section strip, flags and counts Town shows, in place of a host picker. Opening one from another island's context SHALL open that island's host's section.

#### Scenario: Opened from an island

- **WHEN** the user opens the Library from buildbox's island in the World view
- **THEN** the Library opens on the buildbox section, with the same tabs Town shows
