## MODIFIED Requirements

### Requirement: Town and Board presentation

Town and Board SHALL present one Shipyard projection for a repository the user chooses on this browser among the open projects' repositories, defaulting to the first; a repository the user types SHALL be one extra lane while it is chosen.

#### Scenario: Shipyard presentation and stale evidence

- **WHEN** Town or Board presents Shipyard
- **THEN** Board's Work lens SHALL have a Releases tab showing main's checks, waiting changes, shipped releases and running Worlds; Town SHALL show the same per project as a harbour at the town's right-most edge on open sea: one shipping lane per open project's repository, or typed repository, whose read lists at least one published release, each in its own colour, whose name board, next-release hull and ships open that lane's pier in Town (`Shipyard pier in Town`); projects beyond the lanes the sea holds SHALL be listed in one last lane. A project not read yet, with no published release, or whose read GitHub is off or signed out for SHALL have no lane and no pier; it stays in the Releases tab, and a harbour with no lane SHALL say why on its sign. Each lane's lighthouse SHALL stand on its pier's head past the last berth and be drawn above ships, so its lamp shows at every zoom and on a phone. The harbour's sign and its drawn lanes SHALL sit as one block vertically centred on the harbour's side of Town, not from its top. A narrow (phone or portrait) town SHALL show the same harbour, lanes and ships right of its stacked buildings, reachable by panning and zooming, with a signpost on the town center that moves the view to it. Open pull requests SHALL be Town's warehouse's, not the harbour's. Each lane SHALL appear as soon as its own read lands, without waiting for the others, and a lane whose own read fails SHALL keep its last answer as out of date without changing the others. Stale data, and data kept after the browser's own read of World fails, SHALL read as out of date with main's health unknown; a running World whose report is past its expiry or predates a failed read SHALL read as stopped reporting with no open link. Waiting changes SHALL name only pull requests the commit graph proves and SHALL NOT call other commits direct pushes; incomplete, diverged or unavailable waiting evidence SHALL NOT show a complete count. Presentation SHALL offer only navigation (release, pull request list, compare, workflow runs and fresh local World links opened in a new tab) and an explicit refresh request; it SHALL NOT create releases or tags, install, start previews or change deployments. A testing-only browser switch SHALL show synthetic populated, failing, stale, shortened, disabled, empty and World-unreachable states without contacting GitHub.

#### Scenario: A release is published while Town is open

- **WHEN** a later read lists a release the previous read did not
- **THEN** its ship sails into the newest berth of that project's lane only and the change is announced, while the first read and a repository change animate nothing

#### Scenario: GitHub refresh fails

- **WHEN** the snapshot is stale
- **THEN** that project's lane fades, its lamp is unknown, its board, the harbour's sign and the Releases tab say out of date, and the last-read ships and waiting changes stay visible as old

#### Scenario: World stops answering after a good read

- **WHEN** a read succeeded and a later browser read of the Shipyard fails
- **THEN** Town and the Releases tab say out of date with main's health unknown, and every running World reads as stopped reporting without **Open**

#### Scenario: Town on a phone

- **WHEN** Town is laid out narrow and the user pans right, or taps the Shipyard signpost on the town center
- **THEN** the harbour's sea, its project lanes and their ships come into view as on a wide town, the signpost framing the promenade and a whole pier across the screen

#### Scenario: More projects than lanes

- **WHEN** the harbour has more projects than its sea holds lanes
- **THEN** every lane but the last shows one project, and the last lists the rest by name and state, each opening its pier

#### Scenario: A project with no release

- **WHEN** an open project's read lists no published release, has not answered yet, or finds GitHub off
- **THEN** the harbour shows no lane or pier for it while the Releases tab still lists it, and the project gains its lane once a read lists its first release

#### Scenario: Lighthouse always in view

- **WHEN** the harbour is seen at the widest, home or closest zoom on a phone or a desktop, including while a ship sails past the pier head
- **THEN** every lane's lamp is the topmost thing where it shines and stays a few screen pixels wide

## ADDED Requirements

### Requirement: Shipyard pier in Town

Town SHALL open a lane's pier in place as the harbour's second level (world-surfaces/town, `Harbour opens in place`): the pier grows upward over the harbour's sea, covering the lanes above it, lamps included, until it folds back, and it shows that lane's Shipyard projection, in the Shipyard model's words, as stations in close-up art. All stations stay navigation only.

#### Scenario: Shipyard pier in Town acceptance rules

- **WHEN** a pier is walked
- **THEN** its stations SHALL be a checks board listing each workflow run on main by name with its state in plain words, failing runs first and marked red, a lighthouse for main's checks with a signal lamp per workflow run, a slipway hull with one plank per proven waiting pull request, ships for releases with their tags as text labels, and a Worlds board, each opening its card; and crates counting the Warehouse's open pull requests in that repository, which open what the Warehouse building opens.

#### Scenario: Walk the pier

- **WHEN** the user opens the harbour and presses **Walk the pier** on acme/world's board
- **THEN** acme/world's pier grows upward over the lanes above it and switches to close-up art, the location path ends `› acme/world`, and the checks board, lighthouse, signal mast, slipway, crates, ships and Worlds board each show a label

#### Scenario: Main fails on a walked pier

- **WHEN** acme/garden's main has CI and Lint failed and Preview passed
- **THEN** its checks board lists CI and Lint first as failed in red, then Preview as passed, its lamp flashes red, the mast shows two red lamps and one green, and the lighthouse's card lists the three runs, failing first, with their states and links, offering no rerun

#### Scenario: Waiting evidence is incomplete

- **WHEN** a pier's comparison diverged or has no published baseline
- **THEN** the slipway label reads `unknown` or `no release yet` with the reason and shows no complete count, and the hull gains no planks beyond what the commit graph proves

#### Scenario: A release ships while the pier is open

- **WHEN** a later read lists v0.3.8 for acme/world while its pier is open
- **THEN** the hull slides down the slipway and becomes the newest ship, the others move one berth along, the slipway shows the new waiting count and the release is announced; a first read or a repository change animates nothing

#### Scenario: Reduced motion on a pier

- **WHEN** reduced motion is on and a release ships on the open pier
- **THEN** the ships swap at once, the new ship keeps a still highlight, and flags, bobbing and the lamp's beam stay still

#### Scenario: Crates lead to the Warehouse

- **WHEN** the Warehouse holds three of the user's open pull requests in acme/world and the user presses the crates on acme/world's quay
- **THEN** the crates' label counts 3 open pull requests, and pressing them opens what the Warehouse building opens

#### Scenario: A stale pier

- **WHEN** a walked pier's last read failed
- **THEN** the lane stays faded with its lamp unknown, every card says out of date, and running Worlds that stopped reporting show no **Open**

#### Scenario: A pier on a phone

- **WHEN** the user walks a pier on a phone
- **THEN** the pier fills the screen's width, station labels show their first line, every station and ship takes presses over at least 44 × 44 px apart from its neighbours, and cards open as a sheet with the pier above
