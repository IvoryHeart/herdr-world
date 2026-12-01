## MODIFIED Requirements

### Requirement: Apartments entry points

Town's green APARTMENTS sign on its sandstone park building, the town center
ring and Board's hub SHALL open the same residents. In Town they SHALL open
the building in place; Board's hub SHALL keep its window. Ring and hub SHALL
show resident counts. Town SHALL place the building beside the town center,
left of the plaza or right when needed, and hide it when the town is too
small. Bus arrivals SHALL increase the sign's count as their agents walk in.

#### Scenario: Open from Board on a phone

- **WHEN** the user opens Apartments from Board's hub
- **THEN** the same residents are available as through Town's building and ring

#### Scenario: Open from the town center ring

- **WHEN** the user chooses **Buildings → Apartments** in the town center ring
- **THEN** Town's camera settles on the Apartments building and it opens in place, as a press on its sign does

## ADDED Requirements

### Requirement: Apartments open in place

Opening Apartments in Town SHALL keep the building's exterior, settle the
camera on it and fade its front wall to show a lobby and its blocks, without a
window. The rest of Town SHALL stay visible and dimmed. Back, Escape and the
location path SHALL step out one level at a time. Every action SHALL be a
focusable control with an accessible name.

#### Scenario: Apartments in place acceptance rules

- **WHEN** the user presses the Apartments building or its sign in Town
- **THEN** the front wall fades to the lobby and blocks, no window opens, and
  Escape returns to Town

### Requirement: Apartments blocks per harness

Apartments SHALL show one block per harness that has residents, named with
its resident count, in the order Claude Code, Codex, Pi, Oh My Pi, then the
others. A block's lowest floors SHALL be today and yesterday, each flat
showing one of the newest residents asleep in its kept or fallback appearance.
Each name tag SHALL be a button opening that resident's detail. Counts SHALL
come from the published residents.

#### Scenario: Apartments blocks acceptance rules

- **WHEN** Apartments opens with residents of Claude Code, Codex and Pi
- **THEN** three blocks show, each with its name and count, and flats show
  each block's newest residents asleep with name-tag buttons

#### Scenario: A day with more residents than flats

- **WHEN** 28 Claude Code residents moved in today and a floor holds three flats
- **THEN** today's floor shows the three newest and its plate reads "+25 more",
  which lists all 28

#### Scenario: No residents yet

- **WHEN** no harness has a resident
- **THEN** the lobby says no one lives here yet and how agents move in, and no
  block shows

### Requirement: Apartments older floors by day

A block's older floors control SHALL grow that block upward with one floor
per move-in day, newest nearest the ground, while other blocks dim. Each floor
SHALL name its day, how many moved in and how many more it holds, and open
that day's full list. A directory SHALL page through older days and say how
many earlier residents remain, reachable by search. Growth SHALL never extend
below the street or onto other lots.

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
