## MODIFIED Requirements

### Requirement: Apartments entry points

Town's green APARTMENTS sign on its sandstone park building, the town center
ring's Buildings and Board's hub SHALL open the same residents, in place in
Town and in a window from Board's hub. The building's sign and Board's hub SHALL
show resident counts; the ring SHALL NOT. Town SHALL place the building beside
the town center, left of the plaza or right when needed, and hide it when the
town is too small. Bus arrivals SHALL increase the sign's count as their agents
walk in.

#### Scenario: Open from Board on a phone

- **WHEN** the user opens Apartments from Board's hub
- **THEN** the same residents are available as through Town's building and ring

#### Scenario: Open from the town center ring

- **WHEN** the user chooses **Buildings → Apartments** in the town center ring
- **THEN** Apartments opens in place, as a press on its sign does

#### Scenario: Open from the ring without a building

- **WHEN** the town is too small for the Apartments building and the user
  chooses **Buildings → Apartments**
- **THEN** the residents open in the window Board's hub uses

## ADDED Requirements

### Requirement: Apartments open in place

Apartments SHALL open in place, as the Town requirement *Places that open in
place* requires, keeping the building's exterior. Its first level SHALL be
the lobby and the harness blocks; its second level SHALL be one block's
older floors.

#### Scenario: Apartments in place acceptance rules

- **WHEN** the user presses the Apartments building or its sign in Town
- **THEN** the front wall fades to the lobby and blocks, no window opens, and
  Escape returns to Town

### Requirement: Apartments blocks per harness

Apartments SHALL show one block per harness that has residents, with its
product name and resident count. A block's lowest floors SHALL be today and
yesterday, each flat showing one of that day's newest residents asleep, with
a name-tag button opening its detail. Counts and each floor's residents SHALL
come from the service.

#### Scenario: Apartments blocks acceptance rules

- **WHEN** Apartments opens with residents of Claude Code, Codex and Pi
- **THEN** three blocks show, each with its name and count, and flats show
  each block's newest residents asleep with name-tag buttons.

  Blocks SHALL run Claude Code, Codex, Pi, Oh My Pi, then the others by name;
  residents with no recorded harness SHALL share an Other block. A sleeping
  resident SHALL be its close-up character in its kept or fallback look.
  Names, counts and actions SHALL be text and buttons over the art. Days
  SHALL be move-in days in the service's local time.

#### Scenario: A day with more residents than flats

- **WHEN** 28 Claude Code residents moved in today and a floor holds three flats
- **THEN** today's floor shows the three newest and its plate reads "+25 more",
  which lists all 28

#### Scenario: No residents yet

- **WHEN** no harness has a resident
- **THEN** the lobby says no one lives here yet and how agents move in, and no
  block shows

### Requirement: Apartments away agents in place

When agents are away after a runtime restart, the lobby SHALL show "N agents
are away" with **Resume agents** before the blocks, with the resume and
binding rules of `world-agent-identity` unchanged. An away agent's
conversation SHALL stay a resident of its harness's block, and its detail
SHALL say it is away.

#### Scenario: Resume agents from the lobby

- **WHEN** a runtime restart leaves two Claude Code agents away and the user
  opens Apartments in Town
- **THEN** the lobby says "2 agents are away" with **Resume agents**, and
  resuming brings back the same two agents, each walking out of the building.

  The away line SHALL come from the service's residents that name an away
  agent, whatever floors are shown.

#### Scenario: Away line on a phone

- **WHEN** agents are away and the user opens Apartments on a phone
- **THEN** the away line and **Resume agents** show at the top of the lobby,
  above the block chooser, without panning

#### Scenario: Away conversation on an older day

- **WHEN** an away agent's conversation moved in on a day older than
  yesterday
- **THEN** the away line still counts it, and search, the directory and that
  day's floor reach the resident, whose detail says it is away and offers
  Resume in room

### Requirement: Apartments older floors by day

A block's older floors control SHALL open the second level: that block grows
upward with one floor per move-in day, newest nearest the ground, at most one
directory page of days at a time, while other blocks dim. Each floor SHALL
name its day, how many moved in and how many more it holds, and open that
day's full list. A directory SHALL page through older days and say how many
earlier residents remain, reachable by search. Growth SHALL rise over dimmed
Town without moving any lot.

#### Scenario: Jump to an older day

- **WHEN** the user opens the Claude Code block's directory and chooses its
  second page
- **THEN** the block shows those days' floors, each with its count, and a
  floor's plate lists every resident of that day

### Requirement: Apartments lobby search and resume walk-out

The lobby SHALL open the existing resident search across every block. A
confirmed Resume in room SHALL show the resident waking and walking out
toward its room, its flat then empty while it runs. A refused resume SHALL
leave it asleep with the reason in its detail. Under reduced motion the flat
SHALL simply empty. On a phone a block chooser SHALL reach every block
without panning or swiping.

#### Scenario: Resume a Codex resident

- **WHEN** the user resumes a Codex resident in Orbit and the start is confirmed
- **THEN** the resident walks out of the building toward Orbit and its flat
  is empty while it runs

#### Scenario: Resume refused for Pi

- **WHEN** the user opens a Pi resident
- **THEN** its card says World cannot resume it and no walk-out happens
