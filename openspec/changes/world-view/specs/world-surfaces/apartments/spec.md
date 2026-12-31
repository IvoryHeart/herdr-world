## MODIFIED Requirements

### Requirement: Apartments blocks per harness

Apartments SHALL show one block per harness that has residents, with its
product name and resident count. A block's lobby floors SHALL be its two
newest move-in days that have residents, the newest on top, each plate naming
its real day, each flat showing one of that day's newest residents asleep, with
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

#### Scenario: No one moved in yesterday

- **WHEN** Codex residents moved in today and three days ago, but none yesterday
- **THEN** Codex's top floor is today and the floor below it names the day
  three days ago, with its residents asleep

#### Scenario: No residents yet

- **WHEN** no harness has a resident
- **THEN** the lobby says no one lives here yet and how agents move in, and no
  block shows

### Requirement: Apartments older floors by day

A block's older floors control SHALL open the second level: that block grows
upward with one floor per move-in day, the newest on top and older days below,
at most one directory page of days at a time, while other blocks dim. Each
floor SHALL name its day, how many moved in and how many more it holds, and
open that day's full list. A directory SHALL page through every day with
residents back to the oldest. Growth SHALL rise over dimmed Town without
moving any lot.

#### Scenario: One floor in the World view

- **WHEN** the World view shows Apartments, where every building is one floor
- **THEN** a block is a lane, each of its days a row or a room on the ground,
  the newest nearest the gate, with the same names, counts, lists and pages

#### Scenario: Jump to an older day

- **WHEN** the user opens the Claude Code block's directory and chooses its
  second page
- **THEN** the block shows those days' floors, the newest on top, each with
  its count, and a floor's plate lists every resident of that day

#### Scenario: A long history

- **WHEN** a block has residents on 130 different days
- **THEN** its directory offers 22 pages and the last holds the oldest day
