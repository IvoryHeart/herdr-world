## ADDED Requirements

### Requirement: Places that open in place

A Town place whose requirement says it opens in place SHALL open inside Town,
not in the place window frame, and SHALL behave as every other such place does:
the same levels, dimming, way out and keyboard controls. Such a place SHALL open
in place from Town instead of in the place window, and entry points outside
Town SHALL keep what their own requirement says.

#### Scenario: Places that open in place acceptance rules

- **WHEN** the user opens such a place from its building, its sign or another
  entry point
- **THEN** Town's camera SHALL settle on the building and its front wall SHALL
  fade to show the place's first level, without the building growing; a place
  with no wall SHALL fade none. A second level, where the place has one, SHALL
  grow the building upward and fold back when the user leaves it. The rest of
  Town SHALL stay visible and dimmed, except an area the place keeps undimmed
  as part of itself. Back, Escape and the location path SHALL step out one
  level at a time, and a Close control SHALL leave the place at once and
  return focus to where it was. Close SHALL be the one close button every
  Town building shows, open in place or in its window: the same look, size
  and place, at the top right of the expanded view, visible on a phone and
  while the inside scrolls, keyboard-reachable, with a tooltip, the
  accessible name "Close <place>" and at least a 30 px target (44 px on a
  phone). Zooming, panning or otherwise moving
  the camera, and pressing Town around the place, SHALL NOT close the place
  nor step it out a level; only Close, Escape, Back, the path or opening
  another place do. Every action SHALL have a focusable control with an
  accessible name, pinned over its object. Under reduced motion the levels SHALL
  appear without animation. The level open, the camera and open cards SHALL be
  per-browser presentation.

#### Scenario: Scroll inside a tall place

- **WHEN** a place is open and taller than the view, and the user scrolls
  with a mouse wheel or two fingers, without a pinch
- **THEN** Town SHALL pan across the place, up to its top, and the place SHALL
  stay open at its level. Only Back, Escape, the location path or a deliberate
  zoom-out past the level's fit (a pinch, or Ctrl with the wheel) SHALL step
  out

#### Scenario: Step out one level at a time

- **WHEN** a place is open at its second level and the user presses Escape twice
- **THEN** the first press folds the building back to its first level, and the
  second returns to Town with nothing dimmed

#### Scenario: The camera moves freely while a place is open

- **WHEN** a place is open at its second level and the user zooms out as far as
  Town allows, pans Town or presses the dimmed Town around the place
- **THEN** the place stays open at its second level with its controls, and the
  camera stays where the user put it

#### Scenario: Close a place

- **WHEN** a place is open at either level and the user presses the Close at
  its top right
- **THEN** Town returns with nothing dimmed and focus returns to where it was

### Requirement: Town University

Town SHALL have a University in the civic row on the first street, between the
town center and the library, on wide and narrow Towns, with a sign that is its
keyboard target. It is where agents are hired and agent profiles are created,
edited, copied and retired. It SHALL open in place, as Places that open in
place requires, with the Hiring hall as its first level and a floor per
installed harness as its second.

#### Scenario: University acceptance rules

- **WHEN** the user presses the University or its sign
- **THEN** the University SHALL open in place at the Hiring hall. Its
  controls SHALL be standard controls labelled with plain verbs that work
  alike with a pointer, a keyboard and on a phone, and every confirmation
  SHALL appear in view where it was asked.

  The Hiring hall SHALL show every saved profile as an agent in its Town look,
  with no other furniture competing with them. Each agent's name tag SHALL be a
  button showing the name, the harness and the model, and offering Hire, or a
  warning and Can't hire when World already knows the start would be refused.
  Hire SHALL ask for a first assignment and a room and start the agent through
  the shared launcher with **Hire and start**; a refusal SHALL show its reason
  and next steps on the hire card. A New agent spot SHALL end the row; profiles that do not fit SHALL
  be paged.

  Set up agents, the hall's primary action, SHALL open the second level, one
  floor per harness World publishes as installed on the University's host, in
  World's order, including one only the host's runtime reports. A floor's
  sign and its rooms (Skills, MCP servers, Saved agents) SHALL open that
  harness's one panel: its status; its skills, each with where it comes from
  and which saved agents use it, and one Copy to…; its MCP servers, each with
  where it is defined, its state and who uses it, and Add server…, which
  shows the harness's own command to add one on the host (from the registry)
  with its documentation, or why World has none; and its saved agents with
  Edit and Hire, and + New agent. A signed-out harness SHALL offer Log in, a
  stale one SHALL offer no actions, and a capability that is planned or not
  built SHALL show its reason. Which skills and MCP servers a saved agent
  gets SHALL be chosen in its editor, as checklists whose items name where
  each comes from, and saved through World's profile write path. Harnesses
  World publishes as not installed SHALL get no floor: one Other harnesses
  list below the floors SHALL name each with how to install it (a command to
  copy or an install page where World's harness registry has one, otherwise
  its documentation), and SHALL not appear when none is missing. Pressing a
  seated agent SHALL open its editor (the diploma). Its Remove SHALL ask in
  place of its actions, in view, with Keep focused. Harnesses SHALL come
  from the published World object.

  The Hiring hall SHALL draw each agent as its close-up character. A hire
  started from a college floor SHALL go down in the lift and straight to the
  doors, without crossing the hall among its agents.

#### Scenario: Placement

- **WHEN** a wide or narrow Town lays out its civic row
- **THEN** the University stands right of the town center, the library and observatory stand right of it, and nothing else moves

#### Scenario: Hire from the hall

- **WHEN** the user presses Builder's name tag, keeps the first assignment and chooses Orbit
- **THEN** Builder starts through the shared launcher, and once the start is confirmed Town shows Builder leaving through the gate to a desk in Orbit, while Builder's profile stays in the hall

#### Scenario: A refused hire

- **WHEN** the user hires an agent whose harness is logged out on the host
- **THEN** the hire card says so and offers Log in, Open <harness> and Edit agent, and nobody leaves the hall

#### Scenario: A hire that waits on a question

- **WHEN** the user hires Builder and its harness stops on a question before it is ready
- **THEN** the University's message names Builder and its room and opens Builder, and Builder's desk and Needs you show it waiting, from the agent status World publishes

#### Scenario: Turn a skill on for one agent

- **WHEN** Claude's panel lists release-notes (Your skills folder) and lint (This project's skills folder), and the user presses Edit beside Builder, ticks release-notes and saves
- **THEN** Builder's profile names release-notes through World's profile write path, its next start attaches it, Claude's panel says release-notes is used by Builder, and Claude's own files are unchanged

#### Scenario: Add an MCP server

- **WHEN** the user opens Claude's MCP servers and presses Add server…
- **THEN** the panel shows `claude mcp add` with Copy and Claude's MCP documentation, World adds nothing itself, and a server added with that command is listed after World's next read
- **AND WHEN** a harness has no add command or documentation link World knows
- **THEN** the panel says why and that World knows no link, and offers none

#### Scenario: Remove a saved agent

- **WHEN** the user presses Remove at the bottom of a long saved agent's editor
- **THEN** "Remove <name>?" with Keep and Remove replaces the actions in view, Keep has focus, and only Remove deletes it
- **AND WHEN** this is a phone
- **THEN** the sheet ends above the phone's floating controls, and a press at Keep or Remove reaches that button

#### Scenario: + New agent stays in one place

- **WHEN** a harness has no saved agents, then three, then more than six
- **THEN** + New agent stands at the lectern each time, in the same place on every floor, wide and on a phone; the seats hold only saved agents, and with more than six the Saved agents room reads "6 of N seated" and the panel lists them all; at the saved-agent limit + New agent says the limit and how to make room

#### Scenario: Reduced motion

- **WHEN** reduced motion is on and the user presses Set up agents, then hires an agent
- **THEN** the floors appear without growing, and the agent appears at its desk with a still highlight

#### Scenario: Other harnesses

- **WHEN** World publishes Codex as not installed on the University's host and the user presses Set up agents
- **THEN** Codex has no floor, and the Other harnesses list below the floors names Codex with its install command to copy

#### Scenario: Phone

- **WHEN** the University is open on a phone
- **THEN** the hall fills the width, name tags show the name and Hire, and the hire card is a sheet with the hall above it
