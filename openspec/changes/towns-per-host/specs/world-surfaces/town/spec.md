## ADDED Requirements

### Requirement: One town per host on one map

Town SHALL show one town per host World publishes (`host_grouping.hosts`), all on one continuous map, as blocks in one street grid, each at working size. Each town SHALL hold its host's office buildings and the same row of per-host places in the same spots: University, Library, Observatory and Apartments. The grid SHALL place this computer's town first, then the others in World's host order, using the layout World shares with every view. Empty cells SHALL be parks. Adding a host SHALL NOT move any other town or shared place. Town SHALL NOT have an overview, a town switcher or a separate view per town.

Town SHALL open on the whole map at the largest crisp zoom where every town fits, whatever was shown last. Moving between towns SHALL be panning: when zoomed in, edge markers SHALL name the nearest towns off screen with how many agents there need you; `[` and `]` SHALL pan to the previous and next town, `1`–`9` to a town and `0` to the whole map. Each town's banner (name, state, agents needing you, and offline with its as-of time) SHALL be readable at every zoom Town opens on.

#### Scenario: Three hosts on a laptop

- **WHEN** World publishes atlas (this computer), buildbox and pi-lab, and Town opens on a 1440 × 900 window
- **THEN** Town shows the three towns in one grid at 1.5×, atlas first, with every town's banner, buildings, desks and agents visible without a press

#### Scenario: Ten hosts

- **WHEN** World publishes ten hosts
- **THEN** Town opens on a 4 × 3 grid with one park at 1× on a 1440 × 900 window, every banner readable and every agent pressable
- **AND** on a 390 × 844 phone, Town shows the same map in two columns, and one scroll reaches the last town

#### Scenario: A host is added

- **WHEN** macbook is added to World while Town is open
- **THEN** its town takes the next cell in the grid, and no other town or shared place moves

#### Scenario: Pan to the next town

- **WHEN** the user has zoomed into buildbox's town and presses `]`
- **THEN** the map pans to the next town in World's order, and an edge marker names the towns beyond the screen with their needs-you counts

### Requirement: Shared places at the map's edges

Places whose facts belong to World itself SHALL stand once, in the map's top-left corner (the Square): the Board, the Post office, Reception, and Integrations and Vault. Places whose facts come from GitHub SHALL stand once, along the map's far-right edge as in today's Town (the Harbour front): the Shipyard and Harbour, and the Warehouse. No shared place SHALL stand inside a host's town. Each town's office lobby SHALL have a Front desk that shows Reception's queue for that host only, from World's published per-host counts, and opens Reception filtered to that host, in that town, with every town one press away.

#### Scenario: Shared places with three hosts

- **WHEN** Town shows atlas, buildbox and pi-lab
- **THEN** the Board, Post office and Reception stand once, top left, and the Shipyard, Harbour and Warehouse stand once, along the far-right edge

#### Scenario: Front desk

- **WHEN** two agents on buildbox and one on atlas wait at Reception, and the user presses buildbox's Front desk
- **THEN** the Front desk reads 2, and Reception opens in buildbox's town listing only buildbox's two agents, with Every town one press away

### Requirement: Town places on every host

Each per-host place SHALL show only its own host's facts, read as World publishes them, and SHALL show the place status World publishes for that host and place:
- **live:** its facts, and its actions;
- **reading:** "Still reading", never zero, and no actions until read;
- **unavailable:** the building stands greyed, with the reason and what would fix it, and no actions;
- **offline:** the whole town stays in its cell, greyed, with "offline · as of <time>". Its places still open and show the last facts marked "as of", and every action is disabled with its reason.

The Observatory SHALL show that host's own usage and limits only, never a total or a gauge shared across hosts. Where World publishes the same opaque account id for two hosts, each town's Observatory MAY note it ("same account as macbook").

#### Scenario: Second host acceptance

- **WHEN** World is connected to a remote host that has a runtime and plain `sh`, but no Bun, Node or Python, and the user opens that town's University, Library, Observatory and Apartments
- **THEN** each place shows that host's facts, or is unavailable with a reason naming what is missing
- **AND** hiring onto that host from its University either starts the agent there or is refused with the reason, and no place fails with "neither Bun nor Node" or "Python 3"

#### Scenario: A Windows town

- **WHEN** a host World reaches is a Windows computer with a Herdr TUI runtime only
- **THEN** its town stands with its office, and each civic place it can't serve is unavailable, with its reason

#### Scenario: An offline town

- **WHEN** pi-lab disconnects while Town is open
- **THEN** pi-lab's town stays in its cell, greyed, reading "offline · as of 14:05". Its Library still opens with the last books it read marked "as of", and Edit, Hire and every other action on pi-lab are disabled with the reason

#### Scenario: Limits per host

- **WHEN** atlas and macbook each have a Claude login, and World publishes the same account id for both
- **THEN** each town's Observatory shows its own host's limits only, each may note "same account as" the other, and no view adds the two

### Requirement: Places across towns

Opening a place SHALL open it in place, inside its town, with every other town still visible around it, dimmed. It SHALL stay open until Close, Escape or Back; zooming, panning and stepping between towns SHALL NOT close it. A per-host place SHALL offer the previous and next town in its header: stepping SHALL show the same place for that host, keep it open and pan the map there. Pressing a building in a dimmed town SHALL show that place instead. A link to a place SHALL name its host (`town/<host>/<place>`), and other views SHALL open the named host's place.

#### Scenario: Compare two hosts' Libraries

- **WHEN** atlas's Library is open and the user presses the next-town arrow in its header
- **THEN** buildbox's Library shows in place in buildbox's town, still open, and the map pans there with the other towns dimmed

#### Scenario: Open from another view

- **WHEN** the user opens Memory for macbook from the Board's hub
- **THEN** Town shows, and macbook's Library opens in place in macbook's town
