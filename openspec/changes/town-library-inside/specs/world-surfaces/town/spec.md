## ADDED Requirements

### Requirement: Town Library

Town's library SHALL open in place, as Places that open in place requires,
with the reading room as its first level and one project's floor as its
second; its exterior, lot, sign and entry points SHALL stay as they are.
Inside art SHALL use the spec stage's parquet floor and close-up agents.
Labels SHALL be real text on solid plaques or cards, inside the building.
Long lists and shelves SHALL scroll in the shared in-place scroll area.

#### Scenario: Town Library acceptance rules

- **WHEN** the user presses the library, its sign or Library in the town center ring
- **THEN** the Library SHALL open in place at the reading room with the search field focused.

  The reading room SHALL keep the composition of this change's screens: the
  Made by agents board with its plaque (count and newest age), one bookcase
  for Yours and one per project (at most 3, then More; 2 and no board on a
  phone), and agents at tables in front of their project's bookcase. Plaques
  SHALL sit on a beam, each with a name and one line. Bright books SHALL be
  real files, muted books filler, and a grey flat book a skipped file. A
  table SHALL seat at most 2 agents, each with a nameplate (none on a phone),
  and a + N more plate SHALL open the agents list with the search field
  focused, past readers at its end. The bar SHALL hold the search field and
  To fix with its count (and Made by agents on a phone); nothing SHALL be
  drawn below the house.

  The second level SHALL show one project's floor at a time, framed whole:
  one bookcase per source holding only its files, a source with no file yet
  as a dashed outline, and one table of at most 6 agents (4 on a phone), then
  + N more. The path SHALL read Town › Library › the floor and its host, and
  the floor's name SHALL switch floors. File details SHALL be in a card beside
  the house (a bottom sheet on a phone), never on the floor.

  Pressing a bookcase or its plaque SHALL open its floor; an agent (its seat,
  its nameplate, or its line in a list or search results) SHALL open its
  floor with What it reads, the agent outlined in gold, its nameplate lit,
  its books gold and the rest dimmed; the board SHALL open Made by agents; a
  To fix line SHALL mark its file on its floor. Back, Escape or the path SHALL
  go one level out.

#### Scenario: Search with no press
- **WHEN** the user opens the Library and types "privacy"
- **THEN** matching books glow, a results card lists privacy.md:1, and pressing that line opens the book

#### Scenario: Many agents
- **WHEN** thirty-four agents read on the host and the user presses a + N more plate
- **THEN** no agent or nameplate stands outside the house, the agents list opens with the search field focused and past readers at its end, and typing reader-27 lists that agent; pressing it opens its floor with What it reads

#### Scenario: An agent's floor
- **WHEN** the user presses web-builder at its table in the reading room
- **THEN** web-app's floor opens with web-builder outlined in gold and What it reads beside the house: its totals and every file it loads, grouped by where each comes from, with its state in words

#### Scenario: A source with no file yet
- **WHEN** docs-site has no AGENTS.md and the user opens its floor
- **THEN** that source is a dashed outline, and What it reads for docs-writer shows AGENTS.md as No file yet with Create

#### Scenario: Edit a file from a floor
- **WHEN** the user opens web-app's floor, presses decisions.md in its Memory bookcase's card, edits it and saves
- **THEN** the file changes on its host with the read revision, and a stale revision refuses as today

#### Scenario: To fix
- **WHEN** the user presses To fix and then the hidden-file line
- **THEN** the card lists each thing to fix with the agents it affects, and that file's floor opens with the file marked and the list beside it

#### Scenario: Reduced motion
- **WHEN** reduced motion is on and the user searches the Library
- **THEN** matching books are marked without glowing in a loop

#### Scenario: Phone
- **WHEN** the Library is open on a phone
- **THEN** the house fits the width with Yours and two projects, no board or nameplates, the bar holds search, To fix and Made by agents, and cards are bottom sheets

## MODIFIED Requirements

### Requirement: Town place buildings open their windows

A press on a Town place's building — the post office, the Apartments, the
observatory or the warehouse — SHALL open what that place's sign opens, as a
press on the sign does. The library opens in place (Town Library).

#### Scenario: Town place building acceptance rules

- **WHEN** World presents or operates this feature
- **THEN** the building SHALL open its window on a mouse click and on a
  touch tap alike; hovering it SHALL mark its sign as the target; the signs
  SHALL remain the keyboard targets; a building whose sign opens nothing at
  that moment (such as the warehouse while GitHub is still being read) SHALL
  open nothing; the town center SHALL keep its radial menu

#### Scenario: Press the post office building

- **WHEN** the user clicks the post office's house away from its sign
- **THEN** Needs you opens in the place window

#### Scenario: Warehouse building follows its sign

- **WHEN** the GitHub source is off and the user taps the warehouse building
- **THEN** Integrations opens in the place window, as the warehouse's sign
  opens it

### Requirement: One Town place window

Every window a Town place opens SHALL use one frame: a centred modal of one
size over dimmed Town, with the same header, title and close button. The
library opens in place instead (Town Library) and uses no window.

#### Scenario: Town place window acceptance rules

- **WHEN** World presents or operates this feature
- **THEN** Escape and Back SHALL close the topmost window through the layer
  stack; content taller than the frame SHALL scroll inside it rather than
  growing it or going full screen; on a phone the frame SHALL be a sheet
  from the bottom edge, full width, that keeps a strip of Town visible above
  it; what each window contains SHALL be unchanged; the post office's Needs
  you window SHALL leave the Needs you tab as it was when it closes, SHALL
  keep an answer typed but not sent when it opens over the tab or closes
  back to it, and SHALL not be remembered across reloads; a press on dimmed
  Town around the window SHALL close it

#### Scenario: Same frame for every place

- **WHEN** the user opens the post office, Apartments, observatory and
  warehouse windows in turn on a wide screen
- **THEN** each is centred over dimmed Town at the same size with the same
  header and close button

#### Scenario: Phone sheet

- **WHEN** the user taps a place building on a phone
- **THEN** its window rises from the bottom edge across the full width and a
  strip of Town stays visible above it

### Requirement: A narrow Town stands every civic building

A narrow (phone or portrait) Town SHALL stand every civic building a wide
Town stands (the post office, library, observatory, Apartments, warehouse
and harbour) as that building, in the same art scaled with the town, never
as a folded sign or icon on the town center or elsewhere. Each building
SHALL keep its live contents and its own sign, and SHALL open what it opens
on a wide Town.

#### Scenario: Narrow civic building acceptance rules

- **WHEN** World presents or operates this feature
- **THEN** the library and observatory SHALL stand in the wide town's civic
  row right of the town center, on the first street; the post office SHALL
  stand left of the center with its full sign over its own house; the
  harbour SHALL stay at the town's right edge; each building SHALL be
  reachable by panning at home zoom, at least 44 CSS pixels wide and tall
  there, with its sign readable; no civic building SHALL overlap a host's
  building, the town center, another civic building or a bus stop; no
  civic building's sign SHALL cover another civic building's sign or the
  town center's plaque at home zoom or zoomed out, whatever the signs say,
  so a tap on a sign opens that sign's place; a wide Town's layout SHALL be
  unchanged

#### Scenario: Pan to the library on a phone

- **WHEN** the user pans a phone's Town right from its home view
- **THEN** the library stands with its shelves and the observatory with its
  usage sign, as on a wide Town, and no small sign for either is on the town
  center

#### Scenario: Tap a civic building on a phone

- **WHEN** the user taps the observatory, post office, Apartments or
  warehouse building on a phone
- **THEN** the same place window opens as on a wide Town, as a sheet from
  the bottom edge

#### Scenario: Tap the library on a phone

- **WHEN** the user taps the library building on a phone
- **THEN** the Library opens in place as on a wide Town, with its cards as
  sheets from the bottom edge
