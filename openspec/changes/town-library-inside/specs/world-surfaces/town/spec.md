## ADDED Requirements

### Requirement: Town Library

Town's library SHALL open in place as a reading hall over dimmed Town, as
Places that open in place requires, with its own header and Close, and SHALL
stay open until closed. Its exterior, lot, sign and entry points SHALL stay
as they are.

#### Scenario: Town Library acceptance rules

- **WHEN** the user presses the library, its sign or Library in the town center ring
- **THEN** the Library SHALL open in place with the search field focused.

  The hall SHALL show, under a header with Town › Library, the open host's
  name and the shared Close at its top right (also ‹ Town at the top left
  on a phone), and with more than one host the
  shared section strip of hosts (towns-per-host) in place of a host picker:
  the circulation desk with the search field
  and project chips (five, then More projects); the **Reading room**, one
  table per project with every reader of a supported harness, each name tag
  showing its name, harness and Instructions, Rules and Memory counts, and
  the **Visitors' book** of past readers at its end; the **Stacks**, a
  bookcase for Yours, one per project and Agents, each shelf listing its
  books with kind, load badge and age; and the desk, holding the open book,
  a made thing, the reader's card, the results, or the Made by agents notice
  board when nothing is open.

  Pressing a reader's name SHALL light it: its card opens, its books light
  and the rest dim; pressing it again SHALL put the light out. A count SHALL
  open the card on that kind. A harness without a kind SHALL show that count
  as disabled with its reason, never zero. Compare with… SHALL mark books A,
  B or AB and list Only A, Only B and Both. A book SHALL open in one press
  and light the lamps of its readers. `/` and any printable key SHALL focus
  search; ↑, ↓ and Enter SHALL pick a result. Escape SHALL close edit, then
  the book, then the card, then the search text, then the light, then the
  Library. State SHALL never be shown by colour alone.

  Art SHALL follow the Lamplight design's rules (Town's painter colours,
  integer pixel scales, close-up readers, day and night light). Labels,
  counts and actions SHALL be real text and buttons over `aria-hidden` art.
  Long lists SHALL scroll in the shared in-place scroll area.

#### Scenario: Search with no press
- **WHEN** the user opens the Library and types "privacy"
- **THEN** matching books carry a match mark, the results list privacy.md:1 under Lines, and pressing that line opens the book

#### Scenario: Many agents
- **WHEN** sixty agents read on the host
- **THEN** the reading room lists every one in a scrolling area with its scrollbar, no table draws more than 12 lamps, and typing reader-27 lists that reader; pressing it opens its card with its books lit

#### Scenario: What a reader reads
- **WHEN** the user presses web-builder's name in the reading room
- **THEN** its card opens with its Instructions, Rules and Memory lists and what is not counted, its books are lit on the Stacks and the others dimmed

#### Scenario: A source with no file yet
- **WHEN** docs-site has no AGENTS.md and the user chooses docs-writer
- **THEN** the docs-site case offers Create AGENTS.md, and its empty memory folder offers Add the first note

#### Scenario: Edit a book
- **WHEN** the user opens decisions.md on web-app's shelves, edits it and saves
- **THEN** the file changes on its host with the read revision, and a stale revision refuses as today with Load latest

#### Scenario: A past reader
- **WHEN** the user presses porter in the Visitors' book
- **THEN** its card is stamped Past reader and only shelves the catalog already holds light

#### Scenario: Zoom and pan keep it open
- **WHEN** the Library is open and the user zooms out or pans Town
- **THEN** the Library stays open until Close, Escape or Back

#### Scenario: Reduced motion
- **WHEN** reduced motion is on and the user searches the Library
- **THEN** nothing animates, and matching books are marked without motion

#### Scenario: Phone
- **WHEN** the Library is open on a phone
- **THEN** tabs Readers, Shelves and Made switch the pane, Readers shows the results while searching, the book and the reader's card are bottom sheets, and every control is at least 44 px

## MODIFIED Requirements

### Requirement: Town place buildings open their windows

A press on a Town place's building — the post office, the observatory or the
warehouse — SHALL open what that place's sign opens, as a press on the sign
does. Apartments opens in place instead (*Apartments open in place*), and so
does the library (Town Library).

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

- **WHEN** the user opens the post office and warehouse windows in turn on a
  wide screen
- **THEN** each is centred over dimmed Town at the same size with the same
  header and close button

#### Scenario: Phone sheet

- **WHEN** the user taps a place building on a phone
- **THEN** its window rises from the bottom edge across the full width and a
  strip of Town stays visible above it

#### Scenario: The observatory opens no window

- **WHEN** the user presses the observatory, its sign or Buildings →
  Observatory in the town center
- **THEN** no place window opens; the observatory opens in place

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

- **WHEN** the user taps the post office or warehouse building on a phone
- **THEN** the same place window opens as on a wide Town, as a sheet from
  the bottom edge

#### Scenario: Tap Apartments on a phone

- **WHEN** the user taps the Apartments building on a phone
- **THEN** Apartments opens in place, as on a wide Town, with its block
  chooser and away line in the bar along the top

#### Scenario: Tap the observatory on a phone

- **WHEN** the user taps the observatory building on a phone
- **THEN** it opens in place as on a wide Town, its cards opening as sheets
  with Limits above

#### Scenario: Tap the library on a phone

- **WHEN** the user taps the library building on a phone
- **THEN** the Library opens in place as on a wide Town, with its cards as
  sheets from the bottom edge
