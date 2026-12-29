## MODIFIED Requirements

### Requirement: Bounded acquisition and failure provenance

World SHALL bound repository slots, refresh cadence, concurrent acquisition, requests, time, output and result windows. Failed refreshes SHALL retain last-success data only with stale provenance. Disabling GitHub SHALL hide its data and supersede older in-flight reads. Source failures SHALL use safe guidance rather than raw subprocess output. The HTTP API and CLI SHALL expose the same projection and enforce their existing browser or local-token admission boundaries.

#### Scenario: Refresh fails after a success

- **WHEN** GitHub fails after a successful pipeline read
- **THEN** last-success pipeline data remains visible as stale with its timestamp and no claim that it is current

#### Scenario: Source is disabled during a read

- **WHEN** GitHub is disabled while a refresh is running
- **THEN** that refresh cannot restore visible GitHub data

#### Scenario: GitHub cannot say which repositories have releases

- **WHEN** that request fails, wholly or for some repositories
- **THEN** the catalog names the repositories it has no answer for, distinct from those without a release; clients read those pipelines a few at a time, so every project with a release still gains its lane

#### Scenario: Many open repositories, few with releases

- **WHEN** dozens of open repositories have no published release
- **THEN** the catalog names those GitHub lists a release for, from one small batched request kept for a few minutes, and says while that is still being asked; clients read only their pipelines and the chosen one, and a pipeline whose read proves no release is read again seldom, until GitHub lists one

### Requirement: Town and Board presentation

Town and Board SHALL present one Shipyard projection for a repository the user chooses on this browser among the open projects' repositories, defaulting to the first with a published release, else the first; a repository the user types SHALL be one extra lane while it is chosen.

#### Scenario: Shipyard presentation and stale evidence

- **WHEN** Town or Board presents Shipyard
- **THEN** Board's Work lens SHALL have a Releases tab showing main's checks, waiting changes, shipped releases and running Worlds; Town SHALL show the same per project as a harbour at the town's right-most edge on open sea: one shipping lane per open project's repository, or typed repository, whose read lists at least one published release, each in its own colour, whose name board, next-release hull and ships open that lane's pier in Town (`Shipyard pier in Town`); projects beyond the lanes the sea holds SHALL be listed in one last lane. A project not read yet, with no published release, or whose read GitHub is off or signed out for SHALL have no lane and no pier; it stays in the Releases tab, and a harbour with no lane SHALL say why on its sign. Each lane's lighthouse SHALL stand on its pier's head past the last berth and be drawn above ships, so its lamp shows at every zoom and on a phone. The harbour's sign and its drawn lanes SHALL sit as one block vertically centred on the harbour's side of Town, not from its top. A narrow (phone or portrait) town SHALL show the same harbour, lanes and ships right of its stacked buildings and civic row, reachable by panning and zooming, with no sign on the town center standing in for it. Open pull requests SHALL be Town's warehouse's, not the harbour's. Each lane SHALL appear as soon as its own read lands, without waiting for the others, and a lane whose own read fails SHALL keep its last answer as out of date without changing the others. Stale data, and data kept after the browser's own read of World fails, SHALL read as out of date with main's health unknown; a running World whose report is past its expiry or predates a failed read SHALL read as stopped reporting with no open link. Waiting changes SHALL name only pull requests the commit graph proves and SHALL NOT call other commits direct pushes; incomplete, diverged or unavailable waiting evidence SHALL NOT show a complete count. Presentation SHALL offer only navigation (release, pull request list, compare, workflow runs and fresh local World links opened in a new tab) and an explicit refresh request; it SHALL NOT create releases or tags, install, start previews or change deployments. A testing-only browser switch SHALL show synthetic populated, failing, stale, shortened, disabled, empty and World-unreachable states without contacting GitHub.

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

- **WHEN** Town is laid out narrow and the user pans right
- **THEN** the harbour's sea, its project lanes and their ships come into view as on a wide town, the promenade and a whole pier fitting across the screen at home zoom

#### Scenario: More projects than lanes

- **WHEN** the harbour has more projects than its sea holds lanes
- **THEN** every lane but the last shows one project, and the last lists the rest by name and state, each opening its pier

#### Scenario: A project with no release

- **WHEN** an open project's read lists no published release, has not answered yet, or finds GitHub off
- **THEN** the harbour shows no lane or pier for it while the Releases tab still lists it, and the project gains its lane once a read lists its first release

#### Scenario: Lighthouse always in view

- **WHEN** the harbour is seen at the widest, home or closest zoom on a phone or a desktop, including while a ship sails past the pier head
- **THEN** every lane's lamp is the topmost thing where it shines and stays a few screen pixels wide

### Requirement: Lanes from open projects

World SHALL derive Shipyard's projects from the rooms and spaces open in its runtimes (Herdr TUI and herdr-core), not from GitHub activity, running Worlds or earlier reads.

#### Scenario: Project discovery, bounds and refresh

- **WHEN** World derives Shipyard lanes from open projects
- **THEN** A project SHALL be a room or space on a current, non-stale connection with a folder (its checkout, else its own folder, else its first terminal's), on Unix and Windows runtimes alike, read with bounded, cached, read-only Git commands on that connection's host and qualified by connection ID and runtime generation; cached topology of a failed host SHALL contribute no project and grant no action. World SHALL find a folder's project once, in one finder that Shipyard and the Library share, its naming rule also used for usage; no view SHALL derive it. Its release source SHALL be the checkout's github.com remote, `origin` first; linked worktrees SHALL be their repository, as SHALL a bare repository or the folder that keeps one beside its worktrees, and projects sharing a repository SHALL be one. A folder that is not in a checkout SHALL contribute the Git repositories directly inside it, each naming that folder, within a fixed bound whose excess SHALL be counted; the search SHALL go one level deep, and a home or root folder SHALL NOT be searched. A room whose own folder is gone SHALL be read where its terminals work. A folder that gives no github.com repository SHALL be listed with its kind of problem, World's plain one-line reason and the room to open, not dropped. The catalog SHALL list every open project; folders beyond its bound SHALL be counted and shown with a way to choose a repository, never dropped silently, and folders still being read SHALL be counted so clients ask again. GitHub reads SHALL run several at once within a fixed bound, keeping per-call deadlines and the cache; the cache SHALL hold a fixed number of repositories, and a repository asked for while every held one is reading SHALL wait its turn, not be added. The browser SHALL ask for the catalog often enough that a project that closes leaves Shipyard and one that opens joins it without a reload.

#### Scenario: One project open among many repositories

- **WHEN** the user can read hundreds of GitHub repositories but has one project open in World
- **THEN** Shipyard has that one project and no other lane

#### Scenario: An open project sorts late

- **WHEN** more than eight projects with releases are open, one whose repository sorts last
- **THEN** that project has its lane with its releases, and no open project is left out without saying so

#### Scenario: A project closes

- **WHEN** the room of an open project closes and no other room has that repository open
- **THEN** its lane leaves Shipyard on the next catalog read, without a page reload

#### Scenario: A folder without GitHub

- **WHEN** an open room's folder has no github.com remote, or is not a Git checkout yet
- **THEN** the Releases tab and the harbour master's hut mark it with a small red mark, its name and World's one-line reason, not an error panel, and no GitHub read is made for it

#### Scenario: A parent folder of repositories

- **WHEN** a room is open on a plain folder with several Git checkouts directly inside
- **THEN** each of their GitHub repositories is a project of that folder, once however many worktrees it has, and the folder itself is not listed as unresolved

#### Scenario: A room's folder was deleted

- **WHEN** a room was opened on a worktree since deleted and its terminals work in other checkouts
- **THEN** the projects are those checkouts' repositories; with no terminal elsewhere the room is listed as its folder no longer being there

#### Scenario: The user acts on an unresolved project

- **WHEN** a folder could not be read, or Git was missing on its host
- **THEN** its mark offers **Retry**, which reads the unresolved folders again at once; any other unresolved project offers **Open room**, which shows its room

#### Scenario: A project on a Windows runtime

- **WHEN** a room is open on a GitHub checkout in a Windows runtime
- **THEN** its project is read on that host and has its lane like any other

#### Scenario: More repositories asked than the cache holds

- **WHEN** a repository is asked for while every repository the cache holds is reading or waiting
- **THEN** it is not added and no read starts for it; it says it waits its turn and is asked again
