## ADDED Requirements

### Requirement: Town Observatory opens in place

Pressing the observatory, its sign or another entry point SHALL open it in
place in Town, not in the place window frame: the front wall fades to the
dome, and Open the sky chart grows the dome upward into a planetarium. Its
exterior, lot, sign and lit windows stay as today. Every fact it shows SHALL
come from the shared usage read; it SHALL write nothing.

#### Scenario: Town Observatory acceptance rules

- **WHEN** the user opens the observatory
- **THEN** Town's camera SHALL settle on the dome, the rest of Town SHALL stay
  visible and dimmed, and Back, Escape and the location path SHALL step out
  one level at a time.

  The dome SHALL show a gauge for each harness with agents at work or a
  limits reading: the 5-hour window on the inner ring, the week on the outer
  ring, a mark where even use would be now, the percent used, the next
  reset and the pace verdict. A harness at work without a reading SHALL show
  a covered gauge saying why, never 0%. Agents at work SHALL stand by their
  harness's gauge and open their current run.

  The sky chart SHALL show each run of the last seven UTC days as a star
  placed by time and tokens and coloured by role, mark heavy runs and fixer
  rounds, regroup by Day, Agent, Project or Room with a card per group, and
  show runs at once per hour over the last 24 hours per harness. Table, By
  role and What World can read SHALL open as cards; Table SHALL list every
  run shown as stars.

  Close-up art SHALL follow the Town art rules, and every action SHALL have
  a focusable control with an accessible name.

#### Scenario: Read the budget in the dome

- **WHEN** Claude has used 62% of its 5-hour window with even use at 48% and the user opens the observatory
- **THEN** Claude's gauge fills its inner ring to 62% in orange with a mark at 48%, and its tag reads "Runs out around 16:40"

#### Scenario: A harness without a limits reading

- **WHEN** a Pi agent is at work and Pi keeps no limits record
- **THEN** the dome shows a covered Pi gauge with "no reading" and its tag says Pi keeps no limits World can read

#### Scenario: Group the stars by agent

- **WHEN** the user opens the sky chart and presses Stars by Agent
- **THEN** the stars gather into one labelled constellation per agent with its tokens and cost, and pressing Builder's label opens Builder's at work, waiting on you, tokens, cost and pull requests for the week

#### Scenario: Open a heavy run

- **WHEN** the user presses the ringed star of run #405
- **THEN** its card shows the item, role, agent, harness, tokens, calls, context fill, cost marked reported, estimated or unknown, and why it is flagged

#### Scenario: From an agent's usage line

- **WHEN** the user presses the usage line in Builder's peek
- **THEN** the observatory opens on the sky chart grouped by Agent with Builder's run card open

#### Scenario: Reduced motion

- **WHEN** reduced motion is on and the user opens the sky chart
- **THEN** the planetarium appears without growing, stars neither twinkle nor pulse, and running runs carry a still ring

#### Scenario: Phone

- **WHEN** the observatory is open on a phone
- **THEN** the dome fills the width, gauge tags show the harness and its 5-hour percent, and cards open as sheets with the dome above
