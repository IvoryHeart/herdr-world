## ADDED Requirements

### Requirement: Town University

Town SHALL have a University in the civic row on the first street, between the
town center and the library, on wide and narrow Towns, with a sign that is its
keyboard target. It is where agents are hired and agent profiles are created,
edited, copied and retired. Unlike other Town places it SHALL open in place, in
Town, not in the place window frame.

#### Scenario: University acceptance rules

- **WHEN** the user presses the University or its sign
- **THEN** Town's camera SHALL settle on the building at hall level and its
  front wall SHALL fade to show the Hiring hall, without the building growing;
  the rest of Town SHALL stay visible and dimmed, and Back, Escape and the
  location path SHALL step out one level at a time.

  The Hiring hall SHALL show every saved profile as an agent in its Town look,
  with no other furniture competing with them. Each agent's name tag SHALL be a
  button showing the name, the harness and the model, and offering Hire, or a
  warning and Can't hire when World already knows the start would be refused.
  Hire SHALL ask for a first assignment and a room and start the agent through
  the shared launcher; a refusal SHALL show its reason and next steps on the
  hire card. A New agent spot SHALL end the row; profiles that do not fit SHALL
  be paged.

  Up to the colleges SHALL grow the building upward with one floor per supported
  harness on the University's host: Library (skills), Laboratory (MCP servers)
  and Lecture hall (models, efforts and permission modes World maps, and that
  harness's profiles as students). A logged-out harness SHALL offer Log in, one
  not installed SHALL show its install guidance as text, a stale one SHALL offer
  no actions, and a capability that is planned or not built SHALL show its
  reason. Pressing a student SHALL open its diploma, the profile editor.
  Colleges SHALL come from the published World object.

  Every action SHALL have a focusable control with an accessible name.

#### Scenario: Placement

- **WHEN** a wide or narrow Town lays out its civic row
- **THEN** the University stands right of the town center, the library and observatory stand right of it, and nothing else moves

#### Scenario: Hire from the hall

- **WHEN** the user presses Builder's name tag, keeps the first assignment and chooses Orbit
- **THEN** Builder starts through the shared launcher, and once the start is confirmed Town shows Builder leaving through the gate to a desk in Orbit, while Builder's profile stays in the hall

#### Scenario: A refused hire

- **WHEN** the user hires an agent whose harness is logged out on the host
- **THEN** the hire card says so and offers Log in, Open the college and Edit agent, and nobody leaves the hall

#### Scenario: Reduced motion

- **WHEN** reduced motion is on and the user goes up to the colleges, then hires an agent
- **THEN** the floors appear without growing, and the agent appears at its desk with a still highlight

#### Scenario: Phone

- **WHEN** the University is open on a phone
- **THEN** the hall fills the width, name tags show the name and Hire, and the hire card is a sheet with the hall above it
