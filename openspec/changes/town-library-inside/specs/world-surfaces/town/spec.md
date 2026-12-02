## ADDED Requirements

### Requirement: Town Library

Town's library SHALL open in place, as Places that open in place requires,
with the Reading room as its first level and All shelves as its second. Its
exterior, lot, sign and Town entry points SHALL stay as they are. Inside art
SHALL be drawn for its zoom, and agents in it SHALL be close-up characters, as
Town close-up agents requires.

#### Scenario: Town Library acceptance rules

- **WHEN** the user presses the library, its sign or Library in the town center ring
- **THEN** the Library SHALL open in place at the Reading room.

  The Reading room SHALL show at once the search field, the shared shelves
  (Yours and one per project, each with file and reader counts), the Made by
  agents board, and the active agents at one table per project (at most 12,
  fewer when their tables do not fit inside the house, then + N more). Only
  seated agents SHALL have a name tag, and the tags SHALL stay in the room
  below the house however many agents read there. + N more SHALL open the
  full list with the search field ready, and the search SHALL find any agent
  reading there by its name, harness or project. Each agent's name tag SHALL
  offer its Instructions, Rules and Memory counts, each opening that list in
  the Reading room. Pressing an agent (its name, its seat, or its line in a
  list or in search results) SHALL go up to All shelves with What it reads
  beside them, and a bookcase's label SHALL go up as its bookcase does.

  All shelves SHALL grow the building upward with floors for Yours, each
  project (at most 6, then More projects) and Agents, the named subagent
  memory. Every source SHALL have a readable shelf card listing its files with
  load badges, each row opening the book, and offering + Create for a missing
  file or + Add a note for a memory folder.

#### Scenario: Search with no press
- **WHEN** the user opens the Library and types "privacy"
- **THEN** matching books glow, a results card lists privacy.md:1, and pressing that line opens the book

#### Scenario: Many agents
- **WHEN** thirty-four agents read on the host and the user presses + 23 more
- **THEN** no agent or tag stands outside the house or its tag room, the full list opens with the search field focused, and typing reader-27 lists that agent; pressing it goes up to All shelves with What it reads

#### Scenario: An agent goes up
- **WHEN** the user presses an agent at its table, or its name on its tag
- **THEN** the building grows up to All shelves, with what the agent reads marked on the shelves and What it reads beside them

#### Scenario: An agent's memory in one press
- **WHEN** the user presses Memory 4 on Builder's name tag
- **THEN** a card lists MEMORY.md, decisions.md, release-line.md and flaky-tests.md with their load badges

#### Scenario: Edit a file from a shelf card
- **WHEN** the user goes up to All shelves, presses decisions.md on world's Memory card, edits it and saves
- **THEN** the file changes on its host with the read revision, and a stale revision refuses as today

#### Scenario: Reduced motion
- **WHEN** reduced motion is on and the user searches the Library
- **THEN** matching books are marked without glowing in a loop

#### Scenario: Phone
- **WHEN** the Library is open on a phone
- **THEN** the reading room fills the width, name tags show the name and three short counts, and cards are bottom sheets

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
