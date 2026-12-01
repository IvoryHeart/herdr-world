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
  reset and the pace in words. A harness at work without a reading SHALL show
  a covered gauge saying why, never 0%; a reading too old SHALL stay dimmed
  as out of date with its pace unknown. Agents at work SHALL stand by their
  harness's gauge as close-up characters and open their current run.

  Open the sky chart SHALL open the second level, which SHALL show each run
  of the last seven UTC days as a star placed by time and tokens and
  coloured by role, ring runs with a calls or context flag, join fixer
  rounds on one item, regroup by Day, Agent, Project or Room with a card per
  group, and show, per harness, the most runs at once in each hour of the
  last 24 hours. Table, By role and What World can read SHALL open as cards;
  Table SHALL list every run shown as stars.

  Close-up art SHALL follow the Town art rules; percents, times, names and
  actions SHALL be text, not painted.

#### Scenario: Read the budget in the dome

- **WHEN** Claude has used 62% of its 5-hour window with even use at 48% and the user opens the observatory
- **THEN** Claude's gauge fills its inner ring to 62% in orange with a mark at 48%, and its tag's pace starts "Runs out around 16:40"

#### Scenario: A harness without a limits reading

- **WHEN** a Pi agent is at work and World has no limits reader for Pi
- **THEN** the dome shows a covered Pi gauge with "no reading" and its tag says World cannot read Pi's limits

#### Scenario: Group the stars by agent

- **WHEN** the user opens the sky chart and presses Stars by Agent
- **THEN** the stars gather into one labelled constellation per agent with its tokens and cost, and pressing Builder's label opens Builder's time at work, time waiting on you, tokens, cost and pull requests opened and merged for the week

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
