## ADDED Requirements

### Requirement: Town University

Town SHALL have a University: a civic building near the town center, sized
with the other civic buildings, with a sign that is its keyboard target. It is
where agents are hired and agent profiles are created, edited, copied and
retired. Unlike other Town places it SHALL open in place, in Town, not in the
place window frame.

#### Scenario: University acceptance rules

- **WHEN** the user presses the University or its sign
- **THEN** Town's camera SHALL settle on the building at hall level and its
  front wall SHALL fade to show the Hiring hall, without the building growing;
  the rest of Town SHALL stay visible and dimmed, and Back, Escape and the
  location path SHALL step out one level at a time.

  The Hiring hall SHALL show every saved profile as an agent in its Town look,
  larger than Town's agents and on a light in its harness colour, with no
  other furniture competing with them. Each agent's name tag SHALL be a button
  showing the name, the harness and the model, and offering Hire. Hire SHALL
  ask for a first assignment and a room and start the agent through the
  shared launcher. A **New agent** spot SHALL end the row. Profiles that do
  not fit SHALL be paged.

  **Up to the colleges** SHALL grow the building upward with one floor per
  harness on the University's host, each cut away into a Library (skills), a
  Laboratory (MCP servers) and a Lecture hall (models or efforts, permission
  modes, and that harness's profiles as students). A harness not installed
  on the host SHALL show its install command, and one logged out SHALL offer
  Log in, using the existing readiness guidance. The top floor SHALL list
  supported harnesses not yet installed with each one's own install
  command; World SHALL NOT run an installer itself. Zooming out SHALL fold the
  building back to the hall, then to Town.

  Pressing a student SHALL open that profile's editor as a diploma beside its
  college, and while it is open the skills and MCP servers it names SHALL be
  marked in that college.

  The colleges, skills and MCP servers SHALL come from the published World
  object; Town SHALL NOT discover them itself. The open level, camera and
  cards SHALL be per-browser presentation.

#### Scenario: Hire from the hall

- **WHEN** the user presses Builder's name tag, keeps the first assignment and chooses Orbit
- **THEN** Builder starts through the shared launcher, and once the start is
  confirmed Town shows Builder leaving the hall through the gate and walking
  to a desk in Orbit, while Builder's profile stays in the hall

#### Scenario: A start that fails

- **WHEN** the launcher reports that the agent exited as it started
- **THEN** the hire card shows the launcher's outcome and nobody leaves the hall

#### Scenario: Harness not installed on the host

- **WHEN** Codex is not installed on the University's host
- **THEN** the Codex floor shows Codex's install command and offers no hire or attachment from it

#### Scenario: Reduced motion

- **WHEN** reduced motion is on and the user goes up to the colleges, then hires an agent
- **THEN** the floors appear without growing, and the agent appears at its desk with a still highlight, as Town's arrival does

#### Scenario: Phone

- **WHEN** the University is open on a phone
- **THEN** the hall fills the width, name tags show the name and Hire, and the hire card is a sheet with the hall above it
