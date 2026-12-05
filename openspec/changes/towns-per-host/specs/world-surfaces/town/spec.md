## ADDED Requirements

### Requirement: One town per host on one map

Town SHALL show one town per host World publishes (`host_grouping.hosts`), all on one continuous map, as blocks in one street grid, each at working size. Each town SHALL hold its host's office buildings and the same row of per-host places in the same spots: University, Library, Observatory and Apartments. Town SHALL NOT have an overview, a town switcher or a separate view per town.

#### Scenario: Three hosts on a laptop

- **WHEN** World publishes atlas, buildbox and pi-lab in that order, and Town opens on a 1440 × 900 window
- **THEN** the grid is one row of four cells: the Town square, atlas, buildbox, pi-lab. Every town's banner, buildings, desks and agents are visible without a press, at 1× or more.

### Requirement: Town grid columns and order

The grid SHALL have a fixed number of columns for the window's width: 4 at 1024 CSS px and wider, 3 from 600 to 1023 px, and 2 below 600 px. Cells SHALL be filled in reading order: the Town square first, then each town in the order World publishes its hosts. Town SHALL NOT reorder towns itself. The first row SHALL hold only the cells it needs until it is full; later rows SHALL be added below. Spare cells in the last row SHALL be parks.

#### Scenario: One host on a laptop

- **WHEN** World publishes only atlas (this computer) and Town opens on a 1440 × 900 window
- **THEN** the grid is one row: the Town square, then atlas, with the Waterfront down the map's right edge, all in view at 1.5× or more with every building plaque readable

#### Scenario: One host on a phone

- **WHEN** World publishes only atlas and Town opens on a 390 × 844 phone
- **THEN** the grid is one row of two columns, the Town square then atlas, with the Waterfront at the right edge, sized to the width with both banners readable and every building pressable

#### Scenario: Ten hosts

- **WHEN** World publishes ten hosts and Town opens on a 1440 × 900 window
- **THEN** the grid is four columns by three rows: the Town square, ten towns and one park in the last cell, at 1× with every banner readable and every agent pressable
- **AND** on a 390 × 844 phone the grid is two columns by six rows with one park. Every banner is on the first screen below the top bar, and the last row's buildings are one scroll below.

### Requirement: Adding and hiding hosts

Adding a host SHALL add a cell at the end and SHALL NOT move any town or the Town square. Until the first row is full, the Waterfront SHALL move out with that row's right end; after that, adding a host SHALL NOT move it. Only a change of width class or of the Hosts filter SHALL reflow the grid, keeping the order. A host the Hosts filter hides SHALL leave the grid, and the towns after it SHALL close up.

#### Scenario: The first row fills

- **WHEN** World publishes a second host, buildbox, while Town shows only atlas on a laptop
- **THEN** buildbox's town takes the third cell of the first row, the Town square and atlas stay where they were, and the Waterfront moves out with the row's right end

#### Scenario: A host is added

- **WHEN** World publishes a fourth host, macbook, while Town shows atlas, buildbox and pi-lab on a laptop
- **THEN** macbook's town takes the first cell of a new second row, and no other town, the Town square nor the Waterfront moves

#### Scenario: A host is hidden

- **WHEN** the user unticks buildbox in the Hosts filter while Town shows atlas, buildbox and pi-lab
- **THEN** buildbox's town leaves the grid and pi-lab's town takes its cell

### Requirement: Town opens on the whole map

Town SHALL open on the whole map at the largest crisp zoom where it fits, whatever was shown last. Each town's banner (name, state, needs-you count and, when offline, its as-of time) SHALL be readable at every zoom Town opens on.

#### Scenario: Reopening Town

- **WHEN** the user zoomed into pi-lab's town, left Town, and opens it again
- **THEN** Town opens on the whole map, with every town's banner readable

### Requirement: Moving between towns

Moving between towns SHALL be panning. When zoomed in, edge markers SHALL name the nearest towns off screen with their published needs-you counts. `[` and `]` SHALL pan to the previous and next town, `1`–`9` to the first nine towns and `0` to the whole map. These keys SHALL be Town actions in Keyboard shortcuts, SHALL NOT replace an existing Town binding, and SHALL stay silent while the user types.

#### Scenario: Pan to the next town

- **WHEN** the user has zoomed into buildbox's town and presses `]`
- **THEN** the map pans to the next town in the published order, and an edge marker names the towns beyond the screen with their needs-you counts

### Requirement: Shared places outside every town

The Board, the Post office and Reception SHALL stand once, in the Town square, the grid's first cell. The Warehouse, the Shipyard and the Harbour SHALL stand once, on the Waterfront: a quay and sea strip down the map's whole right edge, outside the grid, as the harbour stands in today's Town. No shared place SHALL stand inside a host's town.

#### Scenario: Shared places with three hosts

- **WHEN** Town shows atlas, buildbox and pi-lab
- **THEN** the Board, the Post office and Reception stand once in the Town square, the Warehouse, the Shipyard and the Harbour stand once on the Waterfront, and no town contains any of them

### Requirement: Place blocks

Every place SHALL carry its block: its host's published id, the Town square or the Waterfront. Focus, dimming and the open place's ring SHALL follow the block.

#### Scenario: Dimming follows the block

- **WHEN** the user opens the Warehouse
- **THEN** the Waterfront is lit and ringed, and every town and the Town square are dimmed

### Requirement: Place status in every town

Each per-host place SHALL show only its own host's facts and the place status World publishes for it:
- live: its facts and its actions;
- reading: "Still reading", never zero, and no actions;
- unavailable: greyed, with the reason and what would fix it, and no actions;
- offline: the whole town greyed in its cell with "offline · as of <time>", its last facts marked "as of", and every action disabled with its reason.

#### Scenario: A place still reading

- **WHEN** World has connected to macbook and has not finished its first read of macbook's memory files
- **THEN** macbook's Library reads "Still reading", shows no count and offers no actions until the read lands

#### Scenario: A Windows town

- **WHEN** a host is a Windows computer with only a Herdr TUI runtime
- **THEN** its town stands with its office, and each place it can't serve is unavailable with its reason

#### Scenario: An offline town

- **WHEN** pi-lab disconnects while Town is open
- **THEN** pi-lab's town stays in its cell, greyed, reading "offline · as of 14:05". Its Library still opens with the last books it read, marked "as of", and Edit, Hire and every other action on pi-lab are disabled with the reason.

### Requirement: Second host acceptance

Every per-host place SHALL work on a remote host that has plain `sh` but no Bun, Node, Python or `herdr-world` CLI, whether that host runs only herdr-core or only Herdr TUI. It SHALL show the host's facts or say what is missing, and its actions SHALL work or be refused with the reason.

#### Scenario: Second host, herdr-core only

- **WHEN** World is connected to buildbox, which runs only herdr-core with none of Bun, Node, Python or the `herdr-world` CLI, and the user opens buildbox's University, Library, Observatory and Apartments
- **THEN** each place shows buildbox's facts or is unavailable with a reason naming what is missing, and none fails with "neither Bun nor Node" or "Python 3"
- **AND** hiring onto buildbox starts the agent through herdr-core with its parent link, or is refused with the reason. The hire card says that without the `herdr-world` CLI there, the agent can report only to its parent.

#### Scenario: Second host, Herdr TUI only

- **WHEN** World is connected to pi-lab, which runs only Herdr TUI with none of Bun, Node, Python or the `herdr-world` CLI, and the user opens its places
- **THEN** each place shows pi-lab's facts read with plain `sh` over SSH, or is unavailable with its reason
- **AND** hiring onto pi-lab starts the agent with today's Herdr launch and no parent link. The hire card says that without the `herdr-world` CLI there, the agent's asks and results can't reach World.

### Requirement: Limits per host in the Observatory

Each town's Observatory SHALL show its own host's usage and limits only, never a total or a gauge shared across hosts. Where World publishes the same opaque account id for two hosts, each Observatory MAY note it ("Same account as on macbook").

#### Scenario: Limits per host

- **WHEN** atlas and macbook each have a Claude login, and World publishes the same account id for both
- **THEN** each town's Observatory shows only its own host's limits and may note "Same account as on" the other host, and no view adds the two together

### Requirement: Places across towns

Opening a place SHALL open it in place, inside its block, with every other block still visible around it, dimmed. It SHALL stay open until Close, Escape or Back; zooming, panning and stepping between towns SHALL NOT close it. A per-host place SHALL offer the previous and next town in its header, showing the same place for that host, kept open, with the map panned there. Pressing a building in a dimmed block SHALL show that place instead.

#### Scenario: Compare two hosts' Libraries

- **WHEN** atlas's Library is open and the user presses the next-town arrow in its header
- **THEN** buildbox's Library shows in place in buildbox's town, still open, and the map pans there with the other blocks dimmed

### Requirement: Place links carry their host

A link to a per-host place SHALL name its host's published id (`town/<host id>/<place>`), and every view SHALL open that host's place from it.

#### Scenario: Open from another view

- **WHEN** the user opens Memory for macbook from the Board's hub
- **THEN** Town shows, and macbook's Library opens in place in macbook's town
