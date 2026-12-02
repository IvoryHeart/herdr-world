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
  with the dome above

## ADDED Requirements

### Requirement: Town Observatory opens in place

The observatory SHALL open in place, as Places that open in place requires,
with the dome as its first level and the sky chart as its second. Its
exterior, sign and lit tower windows SHALL keep today's art. Every fact it
shows SHALL come from the shared usage read; it SHALL write nothing.

#### Scenario: Town Observatory acceptance rules

- **WHEN** the user presses the observatory, its sign or Buildings →
  Observatory in the town center
- **THEN** the observatory SHALL open in place at the dome.

  The dome SHALL show a gauge for each harness with agents at work or a
  limits reading: the 5-hour window on the inner ring, the week on the outer
  ring, a mark where even use would be now, the percent used, the next
  reset and the pace in words. A reading of the week alone SHALL lead with
  the week and say the 5-hour window is not reported. A harness at work without a reading SHALL show
  a covered gauge saying why, never 0%; a reading too old SHALL stay dimmed
  as out of date with its pace unknown. Agents at work SHALL stand by their
  harness's gauge as close-up characters and open their current run.

  Open the sky chart SHALL open the second level, which SHALL show each run
  of the last seven UTC days as a star placed by time and tokens and
  coloured by role, ring runs with a calls or context flag, join fixer
  rounds on one item, regroup by Day, Agent, Project or Room with a card per
  group, and show, per harness, the most runs at once in each hour of the
  last 24 hours or, under All, every harness's runs at once together. By
  Day it SHALL stand all seven days, say in one line how to read it, and
  shade the part of the week whose logs the reader did not read, naming the
  harnesses and the time; its key card SHALL say how far back each
  harness's logs were read. Every label at the zoom the place opens at
  SHALL be readable without zooming in. Each
  gauge's level, reset, pace and even-use mark SHALL be one host's reading.
  Table, By role and What World can read SHALL open as cards; Table SHALL
  list every run shown as stars, and each run SHALL open its card from there
  by keyboard.

  Close-up art SHALL follow the Town art rules; percents, times, names and
  actions SHALL be text, not painted.

#### Scenario: Read the budget in the dome

- **WHEN** Claude has used 62% of its 5-hour window with even use at 48% and the user opens the observatory
- **THEN** Claude's gauge fills its inner ring to 62% in orange with a mark at 48%, and its tag's pace starts "Runs out around 16:40"

#### Scenario: A reading of the week alone

- **WHEN** Codex's reading reports its week at 3% and no 5-hour window
- **THEN** Codex's dial leads with "week 3%" and says "no 5 h", and its tag says the 5-hour window is not reported, never "no reading"

#### Scenario: How far back the sky chart sees

- **WHEN** the week had more Claude logs than the reader admits and it read back to Tuesday 13:20
- **THEN** the sky chart by Day shades the week before Tuesday 13:20 with "Claude logs before 13:20 not read", the line under the chart says how many logs were read and how many were not, and the days without runs still stand with their names

#### Scenario: A harness without a limits reading

- **WHEN** a Pi agent is at work and World has no limits reader for Pi
- **THEN** the dome shows a covered Pi gauge with "no reading" and its tag says World cannot read Pi's limits

#### Scenario: Group the stars by agent

- **WHEN** the user opens the sky chart and presses Stars by Agent
- **THEN** the stars gather into one labelled constellation per agent with its tokens and cost, and pressing Builder's label opens Builder's time at work, time waiting on you, tokens, cost and pull requests opened and merged for the week, as the service counts Builder's group

#### Scenario: Open a flagged run

- **WHEN** the user presses the ringed star of a fixer run on #405 with three times the typical fixer run's calls
- **THEN** its card shows the item, role, agent, harness, tokens, calls, context fill, cost marked reported, estimated or unknown, and its flags in words, including its fixer round on #405

#### Scenario: From an agent's usage line

- **WHEN** the user presses the usage line in Builder's peek
- **THEN** the observatory opens on the sky chart grouped by Agent with Builder's run card open

#### Scenario: Reduced motion

- **WHEN** reduced motion is on and the user opens the sky chart
- **THEN** the planetarium appears without growing, stars neither twinkle nor pulse, and running runs carry a still ring

#### Scenario: Phone

- **WHEN** the observatory is open on a phone
- **THEN** the dome fills the width, gauge tags show the harness and its 5-hour percent, and cards open as sheets with the dome above
- **AND** on the sky chart every grouping, card and harness switch and Back to the dome stay on the screen, their rows wrapping under the disc

## REMOVED Requirements

### Requirement: Breakdown filtered to one agent

**Reason**: The Usage lens and its Breakdown are retired; the observatory's
sky chart, grouped by Agent with that agent's constellation card open,
shows one agent's week.

**Migration**: A resident's usage line opens the observatory's sky chart by
Agent with the resident's card open (see the Apartments delta).
