## ADDED Requirements

### Requirement: The World view displays World without deriving it

The World view SHALL draw only facts published in the World object, under
the revision the browser replica holds. It SHALL NOT keep its own copy of
World state, derive a fact another view shows (a name, colour, room, state,
grouping or bay), write to a runtime or store around World, or add a read,
command, store or setting. Actions offered in the view SHALL use the same
World commands and controls as Town.

#### Scenario: A fact changes at its source

- **WHEN** an agent's state changes from working to waiting in the published object
- **THEN** the World view shows the change under the same revision as Town and Board, and its pin and card use the published wording

#### Scenario: An action from the view

- **WHEN** the user answers an ask from an agent's card in the World view
- **THEN** the answer goes through the same command as in Town and the item leaves Needs you in every view

### Requirement: World view layout is deterministic

The arrangement of islands, house plots, roads, bridges and stops SHALL be a
pure function of published structure (hosts and rooms in their published
order and each room's tab count), so every browser on one revision draws the
same world.

#### Scenario: World view layout is deterministic acceptance rules

- **WHEN** the World view is shown
- **THEN** the following rules SHALL hold.

  Adding a host or room SHALL grow the world at its edge without moving
  existing islands or houses. Camera, zoom, the open place and level, the
  open card and any time-of-day override SHALL be per-browser presentation
  and SHALL NOT be written to World.

#### Scenario: Two browsers

- **WHEN** two browsers show the World view at the same revision
- **THEN** each host's island, each room's house and each bridge are in the same place in both

#### Scenario: A new room

- **WHEN** a host gains a room
- **THEN** a new house appears on that host's island without moving any other house or island

### Requirement: Hosts are islands and connections are bridges

Each host SHALL be an island, with the local host as the home island.

#### Scenario: Hosts are islands and connections are bridges acceptance rules

- **WHEN** the World view is shown
- **THEN** the following rules SHALL hold.

  Each remote host SHALL be reached by a bridge from the home island. Each
  runtime connected on that host SHALL be its own lane of the bridge, lit in
  the runtime's colour; the view SHALL NOT assume a fixed set of runtimes. A
  gatehouse at the island end SHALL show the connection's health as a mark
  and in text: connected, degraded (naming the runtime that stopped
  answering) or unreachable (with when it was last seen). A host whose
  cached topology is stale SHALL show its island greyed with its drawbridge
  raised, and its rooms and agents readable but not actionable, as Town
  shows stale hosts.

#### Scenario: One runtime stops answering

- **WHEN** a host has two runtimes and one stops answering
- **THEN** that runtime's lane goes dark, the gatehouse shows degraded and names the runtime, and the other lane stays lit

#### Scenario: A host drops

- **WHEN** a host becomes unreachable
- **THEN** its drawbridge rises, its island and agents turn grey, its agents' controls are not offered, and the gatehouse card offers Reconnect through the existing connection command

### Requirement: The home island holds the offices and every civic place

The home island SHALL hold the local host's rooms and every civic place:
Town hall, Library, Apartments, Warehouse, Observatory, University, Post
office, bus depot and the Shipyard harbour. Remote islands SHALL hold only
their host's rooms, bus stop, fuel tanks and gatehouse. A place that reads
per host SHALL offer a host picker instead of being repeated on each island.

#### Scenario: A remote host's memory

- **WHEN** the user opens the Library and picks a remote host in its path
- **THEN** the Library shows that host's shelves in place on the home island, and an unreachable host shows memory unavailable instead of another host's shelves

### Requirement: Rooms are houses and agents stand where their state is

Each room SHALL be a house whose roof and rug use the room's colour and whose
desks are its tabs; a room with more than six tabs SHALL be a tower block
with three desks a floor.

#### Scenario: Rooms are houses and agents stand where their state is acceptance rules

- **WHEN** the World view is shown
- **THEN** the following rules SHALL hold.

  Windows SHALL glow in the room's most urgent state and chimneys SHALL
  smoke while an agent there works. Each agent SHALL stand where its state
  puts it:
  - at its desk while working, or with its head down while out of fuel;
  - at the room's front door with a lantern while it asks or has finished;
  - at a café table on its island while quiet;
  - at its island's bus stop while in the bin;
  - grey and still at its desk on a stale host.

  Every state SHALL also be shown as text (a pin, tag or card), never by
  colour, place or pose alone. The Town master and team leads SHALL stand by
  the door of what they lead, and opening one SHALL show threads to the
  members it leads.

#### Scenario: An agent asks

- **WHEN** a working agent asks a question
- **THEN** it walks from its desk to its room's front door, holds an amber lantern, and shows a pin naming it with the question mark, which opens the ask

#### Scenario: Zoom to an island

- **WHEN** the user frames an island
- **THEN** its houses lift their roofs and lower their walls so desks, screens and agents show, and room plates show the room name and a state dot per agent

### Requirement: Delivery is traffic

Each open pull request World publishes SHALL be a truck in its room's colour,
placed by its published state:
- parked at its room as a draft;
- moving under the check gantries while checks run;
- stopped with hazard lights at a red gantry while a check fails;
- parked in a Warehouse bay while waiting for review;
- driving to the Shipyard once approved.

#### Scenario: Delivery is traffic acceptance rules

- **WHEN** the World view is shown
- **THEN** the following rules SHALL hold.

  Each repository SHALL have a pier at the Shipyard. Its pier-head
  lighthouse SHALL show main's checks, its moored ships the published
  releases, and the planks on its slipway hull the merged pull requests
  waiting to ship. A truck, gantry, lighthouse, ship or hull SHALL open the
  same card its Town or Warehouse place opens. Every state SHALL also be
  text on a pin, plate or label.

#### Scenario: A check fails

- **WHEN** a pull request's required check fails on its head
- **THEN** its truck stops under that check's gantry with hazards on, the gantry turns red, and a pin names the pull request and the failing check

#### Scenario: A merge

- **WHEN** a pull request merges
- **THEN** its truck leaves the Warehouse for the Shipyard and a plank is added to its repository's slipway hull, and the pier board's waiting count rises by one

### Requirement: The bin is the bus

An agent in the bin SHALL walk to its island's bus stop and queue there with
the published wait. The bus SHALL call at stops with riders on the bin's
schedule and carry them to the Apartments. Each rider SHALL close when the
bus arrives, as the bin defines. Put back SHALL return an agent to its desk
until then.

#### Scenario: Put back from the stop

- **WHEN** the user puts back an agent waiting at a stop before the bus arrives
- **THEN** the agent walks back to its desk and nothing closes

### Requirement: Places open in place in the World view

The Library, Apartments, Warehouse, Shipyard, Observatory, University and
Post office SHALL open in place in the World view with the facts, levels,
actions, wording, refusals and phone behaviour that their Town changes
define.

#### Scenario: Places open in place in the World view acceptance rules

- **WHEN** the World view is shown
- **THEN** the following rules SHALL hold.

  Pressing a place, its sign or its search result SHALL:
  - settle the camera in front of it;
  - fade its exterior shell to show level 1, without growing the building;
  - dim the rest of the world while keeping it visible.

  Level 2, where a place has one, SHALL grow the building upward and fold
  back when left. Back, Escape and the location path SHALL step out one
  level at a time. Zooming out SHALL fold back one level where the camera
  is, without first moving the camera in, and zooming out further SHALL
  return to the world.

  An open place SHALL light its interior warmly so it reads at night. Every
  action SHALL be a focusable control with an accessible name, pinned over
  its object, and only the open level's controls SHALL be reachable. Each
  place SHALL offer search over what it holds.

#### Scenario: Zoom out from level 2

- **WHEN** the user is on a place's level 2 and zooms out continuously
- **THEN** level 2 folds away without the camera moving closer, and continuing to zoom out returns to the world with nothing dimmed

#### Scenario: Look in at night

- **WHEN** the time of day is night and the user opens the Library
- **THEN** the reading room is lit warmly, its tables and shelves read clearly, and the rest of the world stays dimmed

#### Scenario: Search inside a place

- **WHEN** the user types two or more characters in the Apartments' search
- **THEN** matching residents are listed, newest first, and choosing one opens its resident card and moves to its block and floor when shown; with no match, the search says nothing in the Apartments matches

#### Scenario: A harness without a reading

- **WHEN** a supported harness has agents at work but no limits reading and the user opens the Observatory
- **THEN** its gauge is covered and says why, and it never shows 0 %

### Requirement: World view close-up agents

Inside places and when the camera reaches desk level, agents SHALL be drawn as
close-up characters, as *Town close-up agents* defines, from the same resolved
look. The switch SHALL use hysteresis so that it does not flicker while
zooming. Inside poses SHALL include read, hold a letter and sleep. The tab
colour SHALL NOT recolour an agent's body, and a pose SHALL never be the
only sign of a state.

#### Scenario: Zoom to a desk

- **WHEN** the user zooms toward a working agent's desk
- **THEN** past the close-up distance the agent becomes a close-up character typing at its desk, and zooming back out past a slightly larger distance returns it to the Town figure

### Requirement: World view navigation and instruments

The World view SHALL offer:
- pan, zoom to pointer, pinch, and turn by gesture and with Q and E;
- island framing from island labels and from number keys in island order;
- Next (N) in Needs-you order;
- search through the shell's view-control slot;
- on larger screens, a minimap showing islands, bridges, a mark per item
  that needs the user, and the camera's footprint.

#### Scenario: World view navigation and instruments acceptance rules

- **WHEN** the World view is shown
- **THEN** the following rules SHALL hold.

  Island labels SHALL show the host name, its runtimes, busy and needs-you
  counts and health in text. Pins that collide on screen SHALL step aside,
  so that the most urgent stays readable. Time of day SHALL follow Town's
  daylight setting.

#### Scenario: Next

- **WHEN** the user presses N with three items needing them
- **THEN** the camera flies to the oldest ask and its card opens, and pressing N again moves to the next

### Requirement: World view motion

Motion SHALL show a published change. Figures, trucks, the bus and ships
SHALL move only because a fact changed, re-routing from where they are if it
changes again. Under calm or reduced motion:
- figures SHALL arrive without walking;
- camera moves SHALL cut;
- levels SHALL appear without growing;
- nothing SHALL loop: no pulsing lanterns, blinking racks, drifting
  symbols, flags, beams or water motion.

#### Scenario: Calm motion

- **WHEN** calm motion is on and an agent finishes
- **THEN** the agent appears at its front door with a steady green lantern and nothing in the world animates

### Requirement: World view on a phone

On a phone the world SHALL fill the stage above the shell's navigation.
Cards SHALL open as bottom sheets with the world or place above them.
Targets SHALL be at least 44 px. A level wider than the screen SHALL offer a
chooser (blocks, colleges, piers, islands) so no content is reachable only by
panning. Bloom SHALL be off on phones.

#### Scenario: Apartments on a phone

- **WHEN** the user opens the Apartments on a phone
- **THEN** the lobby and one block fill the width, and a block chooser names every block with its count

### Requirement: World view fails safe

Without WebGL2, or after the rendering context is lost and cannot be
restored, the view SHALL show what happened and offer to open Town instead
of showing a blank or frozen canvas. The view SHALL stop rendering while
hidden, and SHALL render at a reduced rate while nothing moves. The
archipelago at rest SHALL stay within the view's draw-call and frame budget
in the performance lane.

#### Scenario: No WebGL2

- **WHEN** the browser cannot create a WebGL2 context and the user opens the World view
- **THEN** the view says it needs hardware acceleration and offers a button that opens Town

#### Scenario: Tab hidden

- **WHEN** the browser tab is hidden
- **THEN** the view renders no frames until it is visible again

### Requirement: World view visual quality

The common settings menu SHALL offer Visual quality: Auto, High or Low.
High SHALL enable bloom and soft shadows. Low SHALL turn bloom off, reduce
shadow and pixel-ratio cost, and remove ambient effects. Auto SHALL choose
High on large screens and Low on phones, and SHALL drop to Low for the rest
of the session when frame time stays over budget. The choice SHALL be
per-browser presentation and SHALL NOT change any fact shown.

#### Scenario: A slow laptop on Auto

- **WHEN** frame time stays over budget for several seconds with Visual quality on Auto
- **THEN** the view switches to Low for the rest of the session, everything it shows stays the same, and the settings menu shows that Auto chose Low

#### Scenario: Low quality

- **WHEN** the user picks Low
- **THEN** bloom is off and ambient effects stop, while every label, pin, place and action remains
