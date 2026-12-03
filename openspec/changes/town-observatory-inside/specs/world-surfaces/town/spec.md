## MODIFIED Requirements

### Requirement: One Town place window

Every window a Town place opens SHALL use one frame: a centred modal of one
size over dimmed Town, with the same header, title and close button.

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

- **WHEN** the user opens the post office, library, Apartments and warehouse
  windows in turn on a wide screen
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

- **WHEN** the user taps the library, post office or warehouse building on
  a phone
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

## ADDED Requirements

### Requirement: Town Observatory opens in place

The observatory SHALL open in place, as Places that open in place requires,
with Limits as its first level and This week as its second. Its exterior,
sign and lit tower windows SHALL keep today's art. Every fact it shows
SHALL come from the shared usage read and World's agents and rooms; it
SHALL write nothing.

#### Scenario: Town Observatory acceptance rules

- **WHEN** the user presses the observatory, its sign or Buildings →
  Observatory in the town center
- **THEN** the observatory SHALL open in place on Limits.

  A harness SHALL appear when it has agents at work, a limits reading or
  runs this week; the supported harnesses not used this week SHALL only be
  counted, "9 not used this week ›", which opens a card naming them.

  Limits SHALL hang one board per harness with a limits reading on the hall
  wall, most urgent first (limit reached, runs out early, out of date, on
  pace), then by most at work, in 3 places on a wide Town and 2 on a phone;
  when a harness in use has no limits reading, the last place SHALL be the
  Other harnesses board. A board SHALL have one row per limit window: its
  name, a large "72% used", a straight bar filled to the share used with a
  white line where even use up to the reset would be now, "Resets 01:30 (in
  2 h 30 m)" and one verdict: "Too fast: runs out about 23:58" in red, "On
  pace: about 32% by the reset" in green, "Limit reached", "Too soon to
  tell", or "Out of date" in grey with the board dimmed. Colour SHALL show
  pace only; the harness colour SHALL appear only on the name plate's dot.
  A reading of one window SHALL show that window and say the other is not
  reported, such as "5-hour limit not reported". Each board's level,
  reset, verdict and even-use line SHALL be one host's reading. One caption
  under the building SHALL say how to read the boards.

  Other harnesses SHALL list, in order, the harnesses with a limits reading
  that got no board, each with its verdict and two small bars; then those
  whose tokens World reads, as "170 M tokens this week · no limits reader";
  then the rest, as "12 h at work · tokens not read"; every row SHALL be on
  the board, the rows past its height scrolling inside it, then "9 not used
  this week ›". A harness without a limits reading SHALL
  never show a gauge, a bar or 0%.

  Agents at work SHALL stand on the hall floor in front of their harness's
  board, never over a board: up to 4 (3 on a phone), then a "+N more" plate,
  so the figures and plate add up to the board's count at work. Pressing an
  agent SHALL open its current run; "N at work ›" SHALL list them. Pressing a
  board SHALL open its budget card: each host's reading and the agents at
  work.

  A plaque right of the tower SHALL read "This week's usage › 3.1 B tokens ·
  412 runs · busiest: #101", or with more harnesses than This week colours,
  "3.4 B tokens · 9 harnesses used"; it and the tower SHALL open This week.

  This week SHALL show one board with the week's range, harness count and
  tokens, Table of every run and Back to limits; a bar split by harness with
  a Tokens / Time at work switch, the 4 harnesses with the most of the
  measure in their colour and the rest as a hatched Other (N), the same 4
  and Other on every bar of the level, with a legend of each one's value and
  share; a line naming the harnesses whose tokens are not read; seven
  stacked day bars, linear from 0, with today outlined; and What used the
  most by Work, Agent, Project or Room, every row ranked, the rows past its
  part of the board scrolling inside it (on a phone the whole board
  scrolls). Its footer SHALL say how far back each harness's logs were
  read, naming in red the part of the week not read. A day bar or row SHALL
  open its runs as a list card, and each run its run card; Table of every
  run SHALL list every run of the week and open each run's card by
  keyboard. The Tokens / Time at work switch is per-browser presentation.

  Numbers, names, verdicts and captions SHALL use World's sans text at 15 px
  or larger on a wide Town and 13.5 px or larger on a phone at the zoom the
  place opens at, the large percents 28 to 34 px; pixel lettering SHALL stay
  only on the plates and the plaque title. Close-up art SHALL follow the
  Town art rules; percents, times, names and actions SHALL be text, not
  painted. The location path SHALL read Town › Observatory › Limits or This
  week.

#### Scenario: Read the budget

- **WHEN** Claude has used 72% of its 5-hour window, even use is at 61% and
  at this rate it runs out at 23:58, before the 01:30 reset
- **THEN** Claude's board shows "72% used", a red bar with a white line at
  61%, "Resets 01:30 (in 2 h 30 m)" and "Too fast: runs out about 23:58"

#### Scenario: Agents at work

- **WHEN** nine Claude agents are at work and the user opens the observatory
- **THEN** four stand in front of Claude's board with a "+5 more" plate,
  the board says "9 at work ›", and pressing a figure opens its current run

#### Scenario: What used the most

- **WHEN** the user opens This week and groups What used the most by Agent
- **THEN** every agent stands ranked by tokens with its runs and a bar
  split by harness, the rows past the board's part scrolling inside it,
  and pressing Builder's row
  opens a card of Builder's runs, each opening its run card

#### Scenario: Many harnesses

- **WHEN** nine harnesses were used this week, two of them with limits
  readings, and nine supported harnesses were not
- **THEN** a wide Town shows Claude's and Codex's boards and Other
  harnesses with a row for each other harness used, the ones past the
  board's height scrolling inside it, then "9 not used this week ›",
  and This week's bar shows the top 4 and Other (N) under Time at work

#### Scenario: Tokens but no limits

- **WHEN** a Pi agent is at work, World reads Pi's tokens but has no limits
  reader for Pi
- **THEN** Other harnesses shows "170 M tokens this week · no limits
  reader" for Pi with no bar or percent, and its card says "World has no
  limits reader for Pi"

#### Scenario: From an agent's usage line

- **WHEN** the user presses the usage line in Builder's peek
- **THEN** the observatory opens on This week by Agent with Builder's run
  card open

#### Scenario: Phone

- **WHEN** the observatory is open on a phone
- **THEN** one full board and Other harnesses hang in the hall with three
  agents at most in front of each, the caption reads "Bar: share used ·
  ▌even use · red runs out first", the plaque reads "This week ›", This
  week stacks its bar, days and every row on one board that scrolls, and
  cards open as bottom sheets

### Requirement: Place panels scroll inside the place

A place's board, list or card that holds more than its box SHALL scroll
inside that box instead of cutting rows off or squeezing them. While its
content is taller, it SHALL show a scroll bar in the place's theme on every
screen; the wheel, touch and keyboard SHALL scroll it, stop at its ends and
never move Town's camera or leave the place. Every place SHALL get this
from the one shared in-place frame.

#### Scenario: Content that fits

- **WHEN** a panel's content fits its box
- **THEN** it shows no scroll bar and Town's zoom works through it

#### Scenario: The keyboard scrolls a panel

- **WHEN** a panel that scrolls takes focus by Tab
- **THEN** it is a named region, and the arrows, Page Up, Page Down, Home
  and End scroll it

#### Scenario: Many harnesses scroll on the board

- **WHEN** eleven harnesses were used this week and Other harnesses holds
  more rows than its board's height
- **THEN** the rows that do not fit scroll inside the board with a brass
  scroll bar, and turning the wheel past the last row neither zooms Town
  nor leaves the observatory

#### Scenario: A long card

- **WHEN** a card's content is taller than its frame, beside its object on
  a desktop or as a phone's sheet
- **THEN** its title and close button stay put and its body scrolls with
  the place's scroll bar

## REMOVED Requirements

### Requirement: Breakdown filtered to one agent

**Reason**: The Usage lens and its Breakdown are retired; the observatory's
This week, grouped by Agent with that agent's card open, shows one agent's
week.

**Migration**: A resident's usage line opens the observatory's This week by
Agent with the resident's card open (see the Apartments delta).
