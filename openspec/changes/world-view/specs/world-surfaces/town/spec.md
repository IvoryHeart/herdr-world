## ADDED Requirements

### Requirement: Places share one model across views

Each place that opens in place SHALL have one model shared by every view
that shows it: its contents, the World facts each part shows and how they are
worded, its actions and refusals, and its cards and panels. Each view SHALL
draw its own art from that model. The open place, level, selection and card
SHALL be shared presentation, so switching views lands in the same place. A
change to a place SHALL update every view that shows it.

#### Scenario: Switch views in a place

- **WHEN** the user has the Library open at All shelves with a book card open in Town and switches to the World view
- **THEN** the World view opens the Library at All shelves with the same book card open

#### Scenario: A place change

- **WHEN** Town and the World view show the Warehouse's docked card
- **THEN** both mount the same card component with the same props from the shared place model, so a field added to it appears in both

#### Scenario: A view's own art

- **WHEN** Town draws the Apartments as pixel art and the World view draws them in 3D
- **THEN** both show the same blocks, floors, residents, counts, tags and actions

### Requirement: World view displays World without deriving it

The World view SHALL draw only facts published in the World object at the
revision the browser replica holds, with World's names for them. It SHALL NOT
keep its own copy of World state, derive a fact another view shows, or write
around World. Its actions SHALL use the same World commands, peeks and
Inspector as Town.

#### Scenario: A state change

- **WHEN** an agent's published state changes from working to blocked
- **THEN** the World view shows the change at the same revision as Town and Board, with Town's blocked mark and wording

#### Scenario: An action from the World view

- **WHEN** the user opens an agent in the World view
- **THEN** the same agent peek as Town opens, with the same actions, and an answer sent from it clears the item in every view

#### Scenario: Press an agent while its hover card stands

- **WHEN** a hover card opens, moves or grows beside an agent's figure or nameplate
- **THEN** its controls SHALL keep the original hover source and the agent's live hit area clear, and a press on either area SHALL retain the configured agent-opening action even if the card has yet to move. A plugin action SHALL require an explicit press on its own control.

### Requirement: World view islands follow published host groups

The World view SHALL draw one island per published host group, following
the Group runtimes setting. The group holding the local runtime SHALL be the
home island. The Hosts filter SHALL hide filtered-out islands without moving
the others.

#### Scenario: Group runtimes per runtime

- **WHEN** Group runtimes is set to one group per runtime and a machine runs two runtimes
- **THEN** that machine's runtimes are two islands, each reached by a one-lane bridge

#### Scenario: Hosts filter

- **WHEN** the user filters out one host
- **THEN** its island hides and every other island stays where it was

### Requirement: World view layout is deterministic and stable

Island, house, reception, stop and pier positions SHALL be a pure function of
the published, unfiltered structure: groups and rooms in published order,
room and desk pins with their ranks, and tab counts under Town's presentation
bounds. Two browsers at one revision SHALL draw the same world.

#### Scenario: Two browsers

- **WHEN** two browsers show the World view at the same revision
- **THEN** each island, house and bridge is in the same place in both

#### Scenario: A host is added or removed

- **WHEN** a host group is added or removed
- **THEN** later islands may move to their new slots in published order, and every browser at that revision draws the same arrangement

#### Scenario: A room crosses six tabs

- **WHEN** a room grows from six tabs to seven
- **THEN** its house becomes an office on the same plot, of one floor like every building, and no other house moves

#### Scenario: Thirty-one groups

- **WHEN** World publishes thirty-one host groups
- **THEN** every island has its own slot on the spiral, islands one to nine have number keys, and the island chooser and One search reach every island

### Requirement: World view bridges show runtimes and the connection gate

Each island other than home SHALL be reached by a bridge. While every runtime
of its group is ready, the bridge SHALL be one plain lane. When its runtimes'
states differ, or the user zooms in to the bridge or focuses its gate, it SHALL
show a lane per installed runtime, up to three, with more folded into a
counted lane. The gate SHALL show the machine's state on a machine island and
the runtime's own state on a per-runtime island. Pull request checks SHALL NOT
be drawn on bridges.

#### Scenario: Everything ready

- **WHEN** both runtimes of a machine are ready and the bridge's on-screen length is under 240 px
- **THEN** its bridge is one plain lane with an open gate, and no runtime lanes, icons or labels show

#### Scenario: One runtime degrades

- **WHEN** a machine has two runtimes and one's published runtime state becomes error
- **THEN** the bridge splits into its two runtime lanes whose lamps follow each runtime's published state: that lane goes dark with its error in the gate card, the other stays lit, and the gate reads degraded and names the runtime

#### Scenario: A per-runtime island

- **WHEN** Group runtimes is per runtime and a machine's other runtime fails
- **THEN** the healthy runtime's island gate stays open, because it shows that runtime's own state, not the machine's

#### Scenario: A runtime that is not installed

- **WHEN** a runtime's published state is absent
- **THEN** its bridge has no lane for it and the gate card lists it as not installed

#### Scenario: A host with no runtime

- **WHEN** a host's published state is empty
- **THEN** its island has no rooms and its gate shows No runtime installed with the registered runtime choices, as Town does

### Requirement: World view greys what World marks stale or view-only

Grey and read-only SHALL follow each node's published `stale`, `actionable`
and `viewOnly`, through the same press rules as Town, not the host's state.
An island SHALL grey as a whole only when every node on it is stale. The
camera SHALL still visit grey islands.

#### Scenario: A degraded machine

- **WHEN** one of a machine's two runtimes goes down and its rooms become stale
- **THEN** that runtime's rooms and agents grey and their peeks open read-only, while the other runtime's rooms on the same island stay live

#### Scenario: A view-only agent

- **WHEN** an agent on a ready host is published as view-only
- **THEN** its controls show as view-only, as in Town, and its island is not greyed

#### Scenario: Visit a stale island

- **WHEN** every node of a disconnected host is stale and the user frames its island
- **THEN** the island is grey, its rooms and agents are readable, and the gate's card offers Reconnect through the existing connection command

### Requirement: World view rooms and desks follow published order and pins

Each room SHALL be a house in its room colour with a desk and screen per
terminal (pane) of each tab, in tab order and each tab's pane order. Pinned
desks SHALL come first by rank. A room with more than six desks SHALL be an
office of one floor, with a chimney for each row of its desks up to four.
Opened, a room SHALL show Town's own rows, the first at the back. The World view SHALL never fold desks or terminals into "+N".
Windows SHALL glow in the room's most urgent published state.

#### Scenario: An opened office is Town's rows

- **GIVEN** a room of more than six desks whose Town rows are four desks,
  then five
- **WHEN** the user opens it in the World view
- **THEN** its back row holds the first row's four desks left to right
- **AND** the five-desk row stands in front of it, on the same floor

#### Scenario: A closed office shows its size

- **WHEN** a closed office holds three of Town's rows
- **THEN** it stands one floor high with three chimneys, and a room of ten rows shows four

#### Scenario: A tab of several panes in an office

- **GIVEN** an office whose first Town row is four tabs, one of them with
  three panes
- **WHEN** the user opens it
- **THEN** its back row holds the four tabs' desks
- **AND** the three-pane tab's desk carries three monitors side by side,
  each showing its own terminal's status

#### Scenario: A pinned desk

- **WHEN** a room has a pinned desk
- **THEN** it takes the room's first seat in both Town and the World view

#### Scenario: Every tab and every terminal

- **WHEN** a room has 40 tabs and one of them has three panes
- **THEN** the opened room has a desk for each of the 40 tabs on its one floor, with its own screen for each of the 42 panes, and shows no "+N"

#### Scenario: Frame an island

- **WHEN** the user frames an island
- **THEN** its houses' roofs lift and walls drop so desks show, its offices keep their roofs until opened, and each room plate shows its name and its agents' state dots

### Requirement: World view agents use World's destinations and marks

Each agent SHALL stand at its published destination with Town's mark:
working, quiet working, unknown and out-of-fuel agents at their desk; blocked,
asking and unchecked finished agents in their island's reception queue,
oldest first within Town's bound; checked finished and idle agents in their
island's lounge, in its centre. The reception filter SHALL apply as in
Town. A state SHALL
never be shown by colour, place or pose alone.

#### Scenario: Reception overflow

- **WHEN** more agents are blocked on one island than its reception's queue positions
- **THEN** the oldest stand in the queue, the rest stay seated with the waiting cue, and the reception shows the exact overflow count

#### Scenario: The lounge in the island's centre

- **WHEN** an agent on the home island goes idle
- **THEN** it rests at a café table, bench or the fountain's rim on the Town centre square, not on the beach

#### Scenario: A checked finish

- **WHEN** the user marks a finished agent reviewed
- **THEN** it leaves the reception queue for a lounge table on its island, unless its desk is pinned, and stays seated with the idle cue when no lounge spot is free

#### Scenario: Quiet working

- **WHEN** a working agent has had no recent activity
- **THEN** it stays seated at its desk with Town's static quiet mark

### Requirement: World view pull requests follow their published bays

Each open pull request World publishes SHALL be a truck in its repository's
colour, standing in its published bay's lane in the Warehouse yard (Ready,
Your review, Failing, Waiting, Changes or Draft), with the published reason
as its text. A truck carrying the unknown mark SHALL be grey. A truck SHALL
move only when its bay changes or when the Shipyard projection lists it as
merged.

#### Scenario: A draft with a failing check

- **WHEN** a draft pull request has a failing check
- **THEN** its truck stands in the Draft lane, because World publishes it in Draft

#### Scenario: A merge

- **WHEN** the Shipyard projection's merged-waiting list gains a pull request
- **THEN** its truck drives to its repository's pier and the pier's waiting count rises by one

#### Scenario: GitHub off

- **WHEN** the GitHub source is off or signed out
- **THEN** there are no trucks or piers, and the Warehouse stays closed and opens Integrations, looking different from an empty result

### Requirement: World view robots stand for deterministic programs

A robot SHALL stand only for a program that runs without a model, never for
an agent, and SHALL look unlike one without a label: metal, on wheels, with a
lamp. Robots SHALL NOT be counted as agents or be sent messages.

#### Scenario: Robots among agents

- **WHEN** a robot is shown on an island with agents
- **THEN** it has its own shape, and the island's agent counts leave it out

### Requirement: World view checkers show published check results

Each truck in the Warehouse yard whose pull request has checks SHALL have a
checker beside it, its lamp World's published check result (passed, failed or
pending), or unknown under World's unknown mark. A checker SHALL NOT move
unless its truck does.

#### Scenario: Failing checks

- **WHEN** World publishes a pull request's checks as failed
- **THEN** the checker beside its truck has a red lamp, and pressing it opens the pull request's card

#### Scenario: Pending checks

- **WHEN** World publishes a pull request's checks as pending
- **THEN** its checker's lamp is amber and it stands still

#### Scenario: The open Warehouse

- **WHEN** the Warehouse stands open in place and the user presses where a truck or its checker stood
- **THEN** the press is the Warehouse's own and no card of theirs opens

### Requirement: World view ticks bring their news once

A declared tick's robot SHALL make one trip to its handler per finished run,
and one for all runs that finish while it is out. Runs already known on first
load, after a reconnect or on a stale host SHALL NOT be played. A tick SHALL
show as late only when its published state says so. Until World publishes
ticks, only the preview scene SHALL show one.

#### Scenario: Quick runs

- **WHEN** three runs of a tick finish while its robot is out
- **THEN** its next trip brings the news of all three

#### Scenario: Reload

- **WHEN** the page is reloaded after a tick's run
- **THEN** its robot is at home and makes no trip for that run

#### Scenario: No handler

- **WHEN** a run of a tick without a handler finishes
- **THEN** its robot stays at home

#### Scenario: Failed run

- **WHEN** a tick's run fails
- **THEN** its robot stops on its way with a red lamp until the next run

#### Scenario: Calm robots

- **WHEN** calm or reduced motion is on and a tick's run finishes
- **THEN** the cup is at its handler's door at once and the robot does not move

### Requirement: World view Shipyard piers

The home island's harbour SHALL have a pier per repository the Shipyard
projection lists. Its lighthouse SHALL be main's checks, its ships the
published releases, and the planks on its slipway hull the merged pull
requests waiting to ship. Each station SHALL open the Shipyard's shared cards.

#### Scenario: Main fails

- **WHEN** main's checks fail in a repository
- **THEN** that pier's lighthouse lamp flashes red under default motion and stays steady red under calm, and its label names the failing runs

### Requirement: World view bin bus shows the published deadline

An agent in the bin SHALL walk the roads to the stop on its island nearest
its room's door by walking distance, and wait there. The bus SHALL be timed
to the published close deadline, fitting its drive into the published trip,
and park at Apartments' door beside the Bus depot. The World view SHALL NOT
measure or publish a route. An agent dropped on any stop SHALL go in the bin.
Binning from the World view SHALL record the view as `world`. Put back SHALL
return the agent before dispatch.

#### Scenario: Two views, one countdown

- **WHEN** an agent waits for the bus while Town is open in another browser
- **THEN** both views show the same countdown to the same deadline

#### Scenario: Put in bin

- **WHEN** the user puts an agent in the bin
- **THEN** it walks along the drawn roads from its room's door to the stop on its island nearest by walking distance, waits there, and the bus picks it up there

#### Scenario: Home at Apartments

- **WHEN** the bus comes back from a trip, from any island
- **THEN** it parks at Apartments' door on the home island, beside the Bus depot on the same street, and its riders step off in turn and walk into the Apartments

#### Scenario: Binned at a corner

- **WHEN** the user drops an agent on a street corner's stop
- **THEN** the agent goes in the bin and walks to the stop on its island nearest its room's door

#### Scenario: Put back

- **WHEN** the user presses Put back for a waiting agent before the bus leaves
- **THEN** the agent walks back to its desk and nothing closes

### Requirement: Binning an agent by a drop is deliberate

In every view, a carried agent or desk SHALL go in the bin only when it is
let go on a bin drop target (the bin or a bus stop) after resting there for
a short hold that the target shows filling; let go sooner, nothing SHALL be
binned and the carry SHALL end where it started.

#### Scenario: A drag that ends on a stop

- **WHEN** the user carries an agent across a bus stop and lets go on it at once
- **THEN** nothing goes in the bin

#### Scenario: A drop held on a stop

- **WHEN** the user rests a carried agent on a stop until the stop shows armed, then lets go
- **THEN** the agent goes in the bin and waits at that stop

### Requirement: An agent's window shows it is in the bin

An agent's window, in every view, SHALL stay open when the agent is put in
the bin and SHALL show, while the agent is in the bin, when it leaves
(counting down live), who put it in, and a one-press Take out of the bin;
once its close is under way the window SHALL say so with nothing to take
back.

#### Scenario: Talking to an agent in the bin

- **WHEN** an agent whose window is open is put in the bin, from any view or browser
- **THEN** its window shows "In the bin", when it leaves and who put it in,
  and Take out of the bin puts it back with nothing closed

### Requirement: Putting an agent in the bin by a press is deliberate

In every view, Put in bin on the Town master or on an agent whose chat is
open in that page SHALL ask first and put nothing in the bin unless
confirmed; any other agent SHALL go in at once, with a toast that names it,
counts down to when it leaves and offers Take out.

#### Scenario: Put in bin on the Town master

- **WHEN** the user presses Put in bin on the Town master or on an agent whose chat is open
- **THEN** a confirm asks first, and Cancel leaves it where it is

#### Scenario: Put in bin on another agent

- **WHEN** the user presses Put in bin on any other agent
- **THEN** it goes in the bin and a toast says so, when it leaves and Take out

### Requirement: Needs you shows who is in the bin and where closed agents were

Needs you SHALL list, in every browser, each agent in the bin with when it
leaves, who put it in and Take out, without counting it as needing you;
and for an hour after the bus closes one, where it was, when it closed and
who put it there. History SHALL keep that record.

#### Scenario: Where did the agent go

- **WHEN** the bus has closed an agent the user did not see go
- **THEN** Needs you and History say it was closed by the bin, in which room,
  at what time and who put it there

### Requirement: World records who put an agent in the bin

World SHALL record who put each agent in the bin as the browser it saw ask
(the page's number in the service run and the kind of device and browser),
never as the page reports itself. The bin's tray, its recent results, the
close's durable record and its History entry SHALL name the device and
browser, and the finder SHALL show an agent in the bin as in the bin.

#### Scenario: Who closed it

- **WHEN** the bus leaves with an agent that was put in from a phone
- **THEN** History has an entry closing that agent, by that phone's device
  and browser, naming the view it was put in from

### Requirement: World view bin bus drives the streets to every stop

Every street corner (where streets meet, cross or bend, or a street meets
the ring road at any angle) and street end the bus reaches SHALL have a
stop, besides each island's stop by its gate. The bus SHALL drive the drawn roads
to halt at each stop where someone waits. It SHALL be clearly faster than a
walking agent, carry no label or speed over it, and ease onto a new schedule
rather than jump.

#### Scenario: Nearest stop

- **WHEN** an agent's room is nearer a street corner's stop than its island's gate
- **THEN** it waits at that corner's stop and the bus drives the streets to halt there

#### Scenario: The bus's card

- **WHEN** the pointer rests on the bus while it is out
- **THEN** its card shows over it with how many are aboard, and pressing the card stops the bus and opens the bin; with the pointer elsewhere nothing stands over the bus

### Requirement: Places open in place in the World view

A place SHALL open in place in the World view with the shared place model:
the same contents, facts, actions, cards and wording as Town. The World view
draws its own art. Pressing a place SHALL settle the camera in front of it
and open it, with the rest of the world dimmed. A building SHALL open on one
floor as *A building that opens makes the town make room* says; its level 2
SHALL be a part of that floor, framed nearer.

#### Scenario: The world around an open place stays live

- **WHEN** a place is open and the user hovers or presses a desk in another building, or presses another building
- **THEN** the desk peeks on hover and opens on a press with the place still open, and another building closes the place and takes its level, so one Escape goes back out of it

#### Scenario: Switch views inside a place

- **WHEN** the user has the Warehouse open at level 2 with a pull request card open and switches to Town
- **THEN** Town opens the Warehouse at level 2 with the same card open, and switching back returns to the same state

#### Scenario: Zoom out from level 2

- **WHEN** the user is on a place's level 2 and zooms out continuously
- **THEN** the place stays open at level 2 and the camera stays where the zoom put it; only Close, Escape, Back or the path step out

#### Scenario: Close an open place

- **WHEN** the user presses the place's Close button at either level
- **THEN** the place closes at once and the world shows with nothing dimmed

#### Scenario: The Shipyard's second level

- **WHEN** the user walks a pier
- **THEN** the pier grows from its lowest berth row out over the sea, as its Town contract defines, with no building growing

#### Scenario: A place not adopted yet

- **WHEN** a place's Town change has not shipped and the user presses it in the World view
- **THEN** the World view opens what Town opens for it today

#### Scenario: Look in at night

- **WHEN** the time of day is night and the user opens the Library
- **THEN** the reading garden's lamps are on, its text passes the place's contrast check, and the rest of the world stays dimmed

### Requirement: Streets go round an open building

While a building is open, streets SHALL go round its ground and stay joined to
each other and to the ring road. Each other building SHALL stay on the street
its door opens on, its path as long as before.

#### Scenario: The rooms beside an open room

- **WHEN** a room opens in a row of rooms
- **THEN** its neighbours stand on the street before them with their short paths unbroken, the new space lies behind them, and no road ends in the grass

### Requirement: A room's plate keeps its name whole

A room's or place's label SHALL show its whole name before anything else it
says. A room with more than five marks SHALL count them by state.

#### Scenario: A room of sixteen finished agents

- **WHEN** the label of a room with sixteen finished agents shows
- **THEN** it reads the room's whole name, then one green dot and 16

### Requirement: A building that opens makes the town make room

A building on one floor SHALL open where it stands. What lies to each side
SHALL slide away by half of what the building grows, so nothing changes
sides. Buildings SHALL move without stretching, streets and the coast SHALL
stretch, and other islands SHALL move whole. Labels, presses, agents and the
bus SHALL stand where the town is drawn. An open room's name SHALL be whole
and the same size at every zoom, with no label over it. Closing SHALL put
everything back exactly.

#### Scenario: Open and close the University

- **WHEN** the user presses the University and then Escape
- **THEN** the town slides apart as it opens and every building, street, island and bridge is back where it stood

#### Scenario: The bus while a building is open

- **WHEN** a building opens beside a street the bin bus drives
- **THEN** the bus follows the street where it now lies, and leaves and arrives at its published times

#### Scenario: A bridge to an island that moved

- **WHEN** a building opens on the home island and an island slides out
- **THEN** the bridge between them stays straight between its two moved ends

#### Scenario: Open a second building halfway

- **WHEN** the user presses another building while the first is still opening
- **THEN** the first closes in the same movement as the second opens, and one Escape returns to the world

#### Scenario: Zoom, pan and turn

- **WHEN** a building is open and the user zooms, pans or turns
- **THEN** it stays open and the camera's angle over the ground does not change

#### Scenario: Zoom out over an open room

- **WHEN** a room is open and the user zooms all the way out
- **THEN** its name is still written whole and readable, and other labels stand clear of it

#### Scenario: Find an agent in its room

- **WHEN** Next, a search or the keyboard's list goes to an agent at its desk
- **THEN** its room opens, or stays open, and any other open building closes
- **AND** the camera stays where it is while the agent is in sight and readable, and otherwise frames the room again, or the agent's desk where the room is larger than the screen

#### Scenario: Leave an open room by the list

- **WHEN** the keyboard steps from an open room to something outside it, or Escape closes the room
- **THEN** the room closes and the keyboard stays where it is

#### Scenario: A building open at night or under a lens

- **WHEN** a building stands open as night falls or a lens dims the town
- **THEN** its lamps light and its walls dim as the town's do

#### Scenario: Press an agent in an open room

- **WHEN** a room is open and the user presses an agent, a desk or the room's "+ New"
- **THEN** it opens as it does with nothing open, and the room stays open

#### Scenario: Reduced motion

- **WHEN** reduced or calm motion is on and the user opens a building
- **THEN** it and the town around it are at once as they are when open

### Requirement: World view camera keeps one angle

The camera SHALL keep one angle over the ground at every level: 0.98 rad, and
1.08 rad on a phone, or straight down while the user asks for it. A building SHALL open in one movement of about half a
second that the user can interrupt at any point, at no less than 47 px a
metre.

#### Scenario: From the archipelago into a room

- **WHEN** the user goes from the whole archipelago to an island and into a room
- **THEN** the camera comes nearer and its angle stays the same

#### Scenario: A building bigger than the screen

- **WHEN** a building opens that would need less than 47 px a metre to fit
- **THEN** it opens at 47 px a metre with its gate at the bottom of the screen, and the rest is a pan away

### Requirement: World view reads as a plan with its roofs off

The World view SHALL offer Roofs off, by key and beside its map, in a phone's
menu too.
While it is on, every building of every island SHALL stand without its roof
and upper walls at any distance, its inside drawn where the building stands.
Agents, desks, robots and buildings SHALL stay pressable where they are drawn,
and every building SHALL be named without a hover from where rooms' names read.
Turning it on or off SHALL NOT move, turn or tilt the camera.

#### Scenario: The town as a plan

- **WHEN** the user presses the Roofs off key on the map
- **THEN** every room and office shows its desks, agents and screens, and every civic building its floor, holding its one-floor campus drawn small where it has one
- **AND** the camera stays where it is, at its angle
- **AND** pressing the key again puts the roofs back

#### Scenario: Pressing an agent in a shut office

- **GIVEN** the roofs are off and an office of nine desks is shut
- **WHEN** the user presses an agent at one of its desks
- **THEN** that agent is selected, and a press on bare floor selects the office

### Requirement: World view looks straight down

Straight down SHALL be a key and a control of its own, north up, with the
roofs on or off, and SHALL leave the roofs as they are.
Both switches SHALL be this page's own: kept while the user switches views, never
stored or published.

#### Scenario: Reading a desk from above

- **WHEN** the camera looks straight down on an open room
- **THEN** each desk's screen lies flat to be read, and an agent's name stands clear of its head and its screen

#### Scenario: Reading a shut office

- **WHEN** a shut office whose agents are named is seen with the roofs off, or from straight above
- **THEN** no name lies on another row's screens, and only the agent pointed at or selected has a bubble with its work

#### Scenario: Roofs off from the usual angle

- **GIVEN** the roofs are off and the camera looks straight down
- **WHEN** the user presses the Straight down key
- **THEN** the camera returns to the usual angle and the roofs stay off

#### Scenario: A building open

- **WHEN** a building is open and the user turns Straight down on
- **THEN** the building stays open and is framed from straight above as it opens at the usual angle, whole unless its names would be too small to read, its names and controls over what they name

### Requirement: World view keeps a map with the camera's controls

On a desktop the World view SHALL always show a map of its islands from above,
a room or a building open included, over zoom, the turns, Roofs off, Straight
down, All, Next and More. The map SHALL mark the buildings holding an agent
that needs the user and outline what the camera shows. A window too small for
the map SHALL keep the controls; a phone has its rail and no map. All SHALL
follow the page's light or dark theme.

#### Scenario: A building opens and the islands make room

- **WHEN** a building has opened, or closed, and the islands have come to rest
- **THEN** the map shows them where they now stand, with the camera's outline over the same ground

#### Scenario: Finding who needs you while a room is open

- **GIVEN** a room is open and an agent of another room asks a question
- **WHEN** the user looks at the map
- **THEN** that room's building is marked, and a press on it flies the camera there while the open room stays open

#### Scenario: Dragging on the map

- **WHEN** the user drags across the map
- **THEN** the camera follows the pointer at the distance it has, and releasing moves it no further

#### Scenario: Leaving a civic building by the map

- **GIVEN** the University is open
- **WHEN** the user presses elsewhere on the map
- **THEN** the University closes and the camera goes to the place pressed

### Requirement: The University is a campus on one floor

Opened, the University SHALL have its hiring hall at the gate, holding the
saved agent profiles, and behind it a school for every harness World
publishes for the host, the installed ones nearest the hall. A school SHALL hold a
library of its skills, a laboratory of its MCP servers and a lecture hall of
its saved agents. Pressing a school SHALL frame it and open its panel.

#### Scenario: Schools by state

- **GIVEN** Claude Code is ready, Codex signed out and Kimi Code not installed
- **WHEN** the user opens the University
- **THEN** Claude Code's school shows its three rooms, Codex's is grey with Log in, and Kimi Code's is a fenced plot
- **AND** each names its harness

#### Scenario: A host with every harness listed

- **GIVEN** World lists 21 harnesses for the host and four of them are installed
- **WHEN** the user opens the University on a desktop
- **THEN** the four installed schools' names are in sight, clear of the path and the search field, and the fenced plots stand behind them

#### Scenario: A stale host

- **WHEN** World's read of the host is stale
- **THEN** every school is grey, says when it was last checked and offers no actions

#### Scenario: On a phone

- **WHEN** the University opens on a phone
- **THEN** it is one column with the hiring hall first, and the user scrolls it like a page

### Requirement: Civic buildings open on one floor

Opened, the Apartments, Library, Warehouse, Observatory and Post office SHALL
each lie on one floor, what is used most at the gate, with a zone for each
thing World publishes and none it does not. On a phone the zones SHALL stand
one behind the other, the first at the gate. No name, tag or button SHALL
cover another.

#### Scenario: Apartments

- **WHEN** the user opens Apartments and presses a harness's name
- **THEN** a lane per harness shows its two newest days, the newest nearer the gate, and behind the lanes a room opens for each older day on that harness's directory page

#### Scenario: Library

- **WHEN** the user opens the Library and chooses All shelves
- **THEN** its readers sit in the garden by project, and the camera comes nearer the wings behind it, one per case with a shelf for each source

#### Scenario: Warehouse

- **WHEN** the user opens the Warehouse
- **THEN** a bay per state holds its pull requests, Merged this week stands in the yard, and the town's own trucks, lanes and checkers are not drawn under it
- **AND** on a phone, going to Merged this week shows its days with no card open over them

#### Scenario: Observatory

- **WHEN** the user opens the Observatory and chooses the sky chart
- **THEN** each harness's gauges stand at the gate and the camera comes nearer the chart behind them

#### Scenario: Post office

- **WHEN** letters wait and the user opens the Post office
- **THEN** their agents wait at the Agents counter, and a counter World reads nothing for says it is not connected

#### Scenario: The open building's card

- **WHEN** a building is open and is itself the selection
- **THEN** its card is one row with its name, its actions and Close, and covers none of the building's own controls

### Requirement: World view close-up agents

The World view SHALL draw agents as close-up characters, from the look *Town
close-up agents* resolves, inside places and when an agent's figure reaches
48 px on screen. It SHALL return to the low-detail figure in the same look
below 40 px. The tab colour SHALL NOT recolour the body.

#### Scenario: Zoom to a desk

- **WHEN** the user zooms toward a working agent until its figure is 48 px tall
- **THEN** it becomes a close-up character typing at its desk, and it does not switch back until the figure is below 40 px

### Requirement: World view agents are one round figure

Every World view figure of an agent, far and close, at a desk, in the
lounge, walking, riding the bin bus, asleep in Apartments and carried,
SHALL be the same soft, round figure in the agent's look, and its state's
lantern SHALL stay readable at island zoom.

#### Scenario: One figure everywhere

- **WHEN** an agent is put in the bin and walks to its stop, rides the bus and sleeps in Apartments
- **THEN** it is the same round figure in its look at its desk, on its walk, at the stop and asleep in its bed

### Requirement: World view navigation uses the shared instruments

The World view SHALL offer Next in Needs-you order, One search results that
fly the camera, island framing, and visible controls for every gesture. It
SHALL offer no search box of its own beyond those its place specs define.

#### Scenario: Next

- **WHEN** the user presses N
- **THEN** the camera flies to the first question or blocked agent in Needs-you order and selects it, and pressing N again moves to the next

#### Scenario: One search

- **WHEN** the user chooses a room in the command box while in the World view
- **THEN** the camera frames that room without changing the view

### Requirement: World view shows from afar which rooms need the user

A room's roof SHALL carry its name in the room's colour and a bar of its busy
and waiting agents. Over a room with an agent waiting for the user a light
SHALL stand, and at reading distance the agent's question beside it, where
nothing that floats over the map covers it. A World of one island SHALL open
close enough to read its rooms' names.

#### Scenario: First look at one island

- **WHEN** the World view first opens on a single island where one room has an agent waiting for the user
- **THEN** every room in view shows its name on its roof, and a light stands over that room alone

#### Scenario: A question under the summary card

- **WHEN** a room's question would stand under the summary card
- **THEN** the question is not shown there, and the light still marks the room

### Requirement: World view points to rooms out of view

Arrows at the view's edge SHALL point to agents out of view that need the
user, by Town's own rules for whom, order, merging and pressing. An arrow
SHALL stand clear of the controls that float over the map. None SHALL show
while a building stands open in place.

#### Scenario: An agent waits out of view

- **WHEN** an agent that needs the user stands out of view and the user presses its arrow
- **THEN** the camera goes to that agent

### Requirement: Finding selects, a second press opens

In Town and the World view every way of finding an agent or room SHALL select
it: a press, a find key, the user's number, a letter, an arrow key or a search
result. The selected thing SHALL have a ring on the map and a card at the foot
of the view with its name, its state, its question and its actions. In the
World view the card, the summary and a phone's Needs you tray SHALL follow
the page's light or dark theme. A second press on it, or Enter, SHALL open
an agent's Chat.

#### Scenario: A first and a second press

- **WHEN** the user presses an agent, then presses it again
- **THEN** the first press selects it and opens nothing, and the second opens its Chat

#### Scenario: Open ground and hover

- **WHEN** the user presses open ground beside an open building, or only hovers an agent
- **THEN** the press clears the selection and the building stays open, and the hover previews the agent and selects nothing

#### Scenario: The card in the dark theme

- **WHEN** something is selected in the World view and the page's theme changes from light to dark
- **THEN** the card and the summary turn dark with light text, and turn light again with the light theme

### Requirement: A selection is one agent on one runtime generation

The selection SHALL hold an immutable connection ID and runtime generation and
live only in the page's memory. When its agent ends, its host disconnects or
its generation changes, the selection SHALL end; it SHALL never move to another
agent.

#### Scenario: The runtime is replaced

- **WHEN** an agent is selected and its connection reconnects with another runtime generation
- **THEN** nothing is selected, and no key acts on an agent that took its address

### Requirement: Find keys step through the lists their counts show

N SHALL step only through open questions and blocked agents, comma through
finished work to review, full stop through quiet agents and B through working
agents, neither stopping at an agent in the bin; Shift SHALL step back. Each count shown beside a key SHALL be the
length of the list the key steps through. In every view E SHALL mark finished
work reviewed.

#### Scenario: Counts and keys agree

- **WHEN** four agents need the user and N is pressed four times
- **THEN** each of the four is selected once, and a fifth press returns to the first

#### Scenario: A working agent is in the bin

- **WHEN** one of three working agents waits at a bus stop and B is pressed
- **THEN** B steps through the other two and its count says two

### Requirement: Letters on everything in view

In Town and the World view F SHALL show a letter, or two, on everything in
view, and typing it SHALL select that thing. The key that shows the letters
SHALL put them away again and SHALL be on nothing. The letters SHALL go when
the camera shows another view. No letter SHALL cover another; one that stands
away from its thing SHALL have a line to it.

#### Scenario: Putting the letters away

- **WHEN** the letters show and F is pressed again
- **THEN** they go and nothing is selected

#### Scenario: The camera moves under the letters

- **WHEN** the letters show and the user zooms
- **THEN** they go, and F shows them where things are now

#### Scenario: Agents crowd at a gate

- **WHEN** several agents stand on one spot and F is pressed
- **THEN** each one's letter can be read whole

### Requirement: A thing's two letters are typed as one

Once the first of two letters is typed, only the things it can still mean SHALL
keep their letters. A camera that moves then SHALL NOT put them away: they SHALL
follow their things, and the second letter SHALL select. Shift SHALL make no
difference to a letter.

#### Scenario: The camera moves between two letters

- **WHEN** the first of a thing's two letters is typed, the camera moves and the
  second is typed
- **THEN** that thing is selected, and the second letter does nothing else

#### Scenario: The thing ends between two letters

- **WHEN** an agent ends after the first of its two letters is typed
- **THEN** the second selects nothing, and the view says it has ended

### Requirement: The selection's actions are one table

Town and the World view SHALL offer the same actions, in the same places, with
the same keys, from one table for each kind of thing. An action that cannot run
SHALL stay in its place, dimmed, with its reason. A button SHALL show its key
on a desktop and none on a phone; the phone's sheet SHALL stand above the
phone's own controls and only while something is selected.

#### Scenario: An action that cannot run

- **WHEN** the selected agent has no finished work
- **THEN** Mark done stays in its place, dimmed, and says there is nothing to review yet

### Requirement: The card keeps out of the way

A key that selects or opens a question SHALL move the focus to the card as it
does so, and nothing later SHALL take the focus from a field, a terminal or a
dialog. The card SHALL make way for the Move or Team up window while it is up.
An open search SHALL stay open when a host only reconnects, and the letters of a
word whose field went away while it was typed SHALL NOT act on the map.

#### Scenario: Typing after a map key

- **WHEN** an agent is selected, the user turns the map, opens the search and types
- **THEN** every letter goes to the search and no action runs on the agent

#### Scenario: A host reconnects while the user types

- **WHEN** an agent is selected, the user is typing in the search and the host comes back on a new run
- **THEN** the search keeps its words and the focus, and the next letter goes to it
- **AND** a dialog about the old run, such as a worktree's removal, closes and does not come back

#### Scenario: Move from the card

- **WHEN** the user presses M with an agent selected, then Escape
- **THEN** the Move window shows whole with no card over it, and Escape brings the card back with the agent still selected

### Requirement: An answer from the card is sent on purpose

An answer SHALL go through the path Needs you uses. A digit SHALL only mark a
choice and Enter SHALL send it; Enter with nothing marked SHALL send nothing,
and while answering a digit SHALL never recall a number. Moving the selection
SHALL drop the mark. Putting an agent in the bin SHALL wait for Enter. A send
under way or refused SHALL belong to its own question: it SHALL NOT close, hold
up or mark another one's.

#### Scenario: Clear three questions by keyboard

- **WHEN** three questions wait and the user presses N, A, 1 and Enter three times
- **THEN** each question gets its first choice, and N then says nothing needs the user

#### Scenario: Enter with no choice

- **WHEN** the user presses N, A and Enter
- **THEN** nothing is sent and the card asks for a choice

#### Scenario: A slow answer

- **WHEN** the user answers one agent, moves on and opens the next one's question before the first answer has arrived
- **THEN** the next question stays open and can be answered, and a refusal of the first is shown on the first's card, with a notice meanwhile

### Requirement: Your numbers

The digits 1 to 9 SHALL start as the first nine islands (Town's buildings).
Shift with a digit SHALL give that number to the selection, and the digit SHALL
then select it; a second press SHALL bring the camera to it. Numbers SHALL live
only in the page's memory. A number whose agent is gone SHALL be empty and SHALL
never pick another. G then a digit SHALL always be an island.

#### Scenario: A number's agent is gone

- **WHEN** 3 was given to an agent that has ended and the user presses 3
- **THEN** nothing is selected and the view says 3 is empty

### Requirement: One step back at a time

Escape and Back SHALL take one step: what opened last closes first, and the
selection is cleared before an open building closes. An open building that is
itself the selection SHALL close and be cleared in one step. On a phone, an agent's
window opening SHALL let go of the selection, and what is chosen under a
window SHALL take its step only once the map shows. On a desktop the browser's Back
SHALL NOT take a step for the selection.

#### Scenario: A chooser over a selection

- **WHEN** an agent is selected, the user opens its Move chooser and presses Escape twice
- **THEN** the first closes the chooser and keeps the agent selected, and the second clears the selection

#### Scenario: Out of an open building

- **WHEN** the user presses the University and then Escape
- **THEN** the University closes and nothing is selected

#### Scenario: Out of an open building with an agent selected

- **WHEN** an agent in an open office is selected and the user presses Escape twice
- **THEN** the first clears the selection with the office still open, and the second closes the office

#### Scenario: Back from a phone's window

- **WHEN** a selected agent's window covers the map on a phone and the user presses Back
- **THEN** the window closes to the map with nothing selected, and the next Back leaves the map

#### Scenario: Back from a desktop window

- **WHEN** a selected agent's window is open on a desktop and the user presses the browser's Back
- **THEN** the window closes and the agent stays selected

### Requirement: World view keyboard and screen-reader access

Every island, gate, reception, house, agent pin, truck and place SHALL be
reachable by keyboard in a defined order, with an accessible name that
includes its state. A list tree of islands, rooms and agents SHALL be
available to screen readers.

#### Scenario: Robots in the list

- **WHEN** a pull request's truck has a checker and a room has a tick
- **THEN** the list holds the checker under its truck and the tick in its room, each named with its state

#### Scenario: Close the command box

- **WHEN** the user closes the command box with Escape
- **THEN** focus returns to the stage and N works again

#### Scenario: Enter and leave a place

- **WHEN** the user opens a place from its keyboard-focused label and then presses Escape
- **THEN** focus moves into the place, and on leaving returns to the place's label

### Requirement: World view shortcuts

Single-key shortcuts SHALL work as soon as the World view is shown, with
nothing pressed first, and from an open place's own controls; never while
typing, in a terminal, or while a dialog, a menu or an agent's question has
the keys. They SHALL be
registered in the shortcut editor, where they can be remapped or cleared. A
control that names its shortcut SHALL show the key bound now, or none.

#### Scenario: Every key

- **WHEN** the user presses the question-mark key on the map
- **THEN** a sheet lists every key the view has

#### Scenario: Keys on load

- **WHEN** the World view has loaded and the user presses N without pressing the map
- **THEN** the camera flies to the first item in Needs-you order

#### Scenario: Next from an open place

- **WHEN** a place is open and the user presses N
- **THEN** the place closes and the camera flies to the item

#### Scenario: An agent's question waits

- **WHEN** a chat's question answers keys typed on the page and the user presses 2
- **THEN** the question gets the 2 and the camera stays

#### Scenario: A question out of sight

- **WHEN** a terminal kept out of sight has a question waiting and the user presses 1
- **THEN** the camera flies to the first island and nothing is sent to the agent

### Requirement: World view motion

Figures, trucks, robots, the bus and ships SHALL move only because a published
fact changed. Under calm or reduced motion, figures SHALL arrive without walking,
camera moves SHALL cut, levels SHALL appear without growing, and nothing
SHALL loop. Ambient motion SHALL run at no more than 30 frames per second and
SHALL sleep after a quiet period.

#### Scenario: Calm motion

- **WHEN** calm motion is on and an agent finishes
- **THEN** it appears in its reception queue with its completion marker, and nothing in the world animates

### Requirement: World view visual quality setting

Settings SHALL offer Visual quality (Auto, High, Low) as a registry entry.
Auto SHALL choose High on the desktop layout and Low on phones, and SHALL drop
to Low for the session when the p95 frame time over five seconds exceeds 25 ms
(1.5 times a 60 Hz frame) on every display, showing "Auto (Low)". The choice SHALL
be per-browser presentation and SHALL NOT change what is shown.

#### Scenario: A slow laptop

- **WHEN** frame time stays over the Auto threshold for five seconds
- **THEN** the view switches to Low for the session, every label and action remains, and Settings shows Auto (Low)

### Requirement: World view fails safe

The World view SHALL never show a blank or frozen stage. Without hardware
WebGL2, after context loss that is not restored, or when its code fails to
load, it SHALL say what happened and offer to open Town, with Retry where
retrying can help. It SHALL render no frames while hidden.

#### Scenario: While its code loads

- **WHEN** the user opens the World view for the first time and its code is still loading
- **THEN** the stage shows a loading line and the shell stays usable

#### Scenario: Software GPU

- **WHEN** the WebGL2 probe fails with a major performance caveat
- **THEN** the World view says it needs hardware acceleration and offers Town, and it is not the default view

#### Scenario: Context restored

- **WHEN** the WebGL context is lost and then restored
- **THEN** the view rebuilds without user action and draws the current revision

#### Scenario: Tab hidden

- **WHEN** the browser tab is hidden
- **THEN** the view renders no frames until it is visible again

### Requirement: World view performance and lifetime

CI SHALL check the World view without a GPU: correctness, the WebGL fallback,
and the scale lane's recorded counts (draw calls, visible labels, live
contexts and `renderer.info` memory counts) at its two fixtures. Frame time
SHALL be measured on the owner's machine with a real GPU at each review
checkpoint, and SHALL NOT be a CI check. The view SHALL be kept alive across
view switches without leaking contexts or renderer resources.

#### Scenario: Twenty switches

- **WHEN** the user switches between Town and the World view twenty times
- **THEN** one WebGL context is live and the `renderer.info.memory` geometry and texture counts are back at their first-switch level

#### Scenario: CI without a GPU

- **WHEN** the scale lane runs under software GL with the test-only probe override
- **THEN** it checks the scene's counts against their recorded thresholds and checks no frame time; without the override it checks the WebGL fallback

## MODIFIED Requirements

### Requirement: Shared Town and Board fact projections

Town and Board SHALL offer Attention, Idle time, Spend, Pull requests, Quests and
Harness lenses from the same qualified facts.

#### Scenario: Shared Town and Board fact projections acceptance rules

- **WHEN** World presents or updates Town and its qualified agents
- **THEN** Missing data SHALL remain distinct
  from zero. Choosing a lens SHALL change presentation without changing agent
  state or placement. Town search SHALL mark and frame admitted matches while
  retaining navigation to them; offscreen attention arrows and Next SHALL go to
  the same qualified agent as the shared attention list. Working-agent thought
  bubbles SHALL use current reported work, without inventing work for unknown agents.

#### Scenario: A fact is unavailable or a host becomes stale

- **WHEN** a lens has no current usage, activity or linked-work fact for an entity
- **THEN** its mark explains missing or stale data rather than asserting zero,
  and the lens supplies no additional operation authority

### Requirement: Town scene

Town SHALL present a town in which each presented host is one building along a
road, each admitted Herdr workspace of that host is a room on a carpet inside its
building, and each admitted tab is a desk in its room.

#### Scenario: Town machine buildings acceptance rules

- **WHEN** World presents Town for a machine with more than one runtime or
  connection
- **THEN** by default the runtimes of one machine (its Herdr TUI and
  herdr-core) SHALL share one building through a display-only building key,
  each room naming its runtime there with an icon before its name on its
  plate and its overview card (a terminal window for the Herdr TUI, a diamond
  for herdr-core, told apart by shape as well as colour) whose tooltip names
  the runtime on hover, keyboard focus or a tap, and whose words stay in the
  room's accessible label. Move menus SHALL show the same icon beside a
  room's name and add the runtime in words only where two entries would
  otherwise read the same. A building of one runtime SHALL show no runtime
  icon. World's Group runtimes setting (one per machine, the default, or one
  per runtime) SHALL restore a building per runtime. The building key SHALL
  NOT change any entity's host key, qualified references or actions, which
  stay on the owning connection and generation. Two Herdr TUI connections to one endpoint SHALL present its
  rooms once, preferring the writable connection.

#### Scenario: One machine, two runtimes, a duplicated connection

- **WHEN** a machine has two Herdr TUI connections to one socket and a
  herdr-core, and Group runtimes is one per machine
- **THEN** Town shows one building for the machine with each TUI room once and
  every core room, each room naming its runtime with its icon
- **AND** each room's Move handle, arrows, Rename, Close and New agent act on
  its own runtime's connection and generation

#### Scenario: Town scene acceptance rules

- **WHEN** World presents or updates Town and its qualified agents
- **THEN** A desk SHALL be a table
  with one seat per admitted pane up to four drawn seats, sized to its panes: a
  one-pane desk SHALL be a solo desk, a two-pane desk a small table with one seat on
  each side, and three or four panes a four-seat team table; an agent pane SHALL show
  its agent character at its seat while seated, and a non-agent pane SHALL show a
  screen without a character. Panes beyond the drawn seats SHALL remain
  individually reachable through an exact count and chooser. Each building SHALL
  contain a lounge and a reception, and the reception SHALL show the user behind
  its counter. Scene position SHALL NOT change an entity's authoritative host,
  workspace, tab or pane ancestry.

  A room's nameplate SHALL stand above the room, outside its floor, so that no
  desk or agent of the room's top row is under it, and every agent SHALL stay
  reachable by mouse and touch while no card is open. It SHALL fit within its
  projected room width with padding.
  Only the name SHALL truncate, at its end, with the full name available as a
  tooltip and accessible label. The leading editable colour swatch, ACTIVE/TOTAL
  agent count and trailing blocked badge SHALL retain their contents. ACTIVE SHALL
  sum the room's existing per-agent working and blocked semantic status counts,
  as used by the Town board. TOTAL SHALL count its canonical observed agents,
  including done, idle and unknown reports, and exclude plain terminals. Done or
  finished agents (seen or unseen), idle agents and unknown agents SHALL NOT count
  as active. Needs-you items such as open asks SHALL NOT add to either agent count.
  The counter SHALL explain its working/waiting breakdown in a tooltip and accessible
  label. Its numerals SHALL be tabular, its total fraction muted, and its whole count
  muted when ACTIVE is zero; it SHALL stay fixed ahead of the blocked badge while
  only the room name truncates. One card SHALL
  appear below the plate on a click or tap of its title, or Enter or Space on
  the focused plate; hover and keyboard focus alone SHALL NOT open it. Another
  click on the title, a press outside the plate or Escape SHALL close it, and
  at most one room's card SHALL be open at a time. A press on the runtime
  icon SHALL show only its tooltip, and dragging the name or the Move handle
  SHALL move the room without opening the card. The card holds
  the Town board's numbers for that room without its agents list (working,
  needs-you, finished and quiet counted as the board counts them, its agents,
  and its economy today from the harness usage of its exactly qualified Herdr
  workspace), then Rename and Close with targets at least 40 CSS
  pixels wide and tall. These controls SHALL NOT reserve name width while hidden.
  A table's nameplate SHALL open the same kind of card for that table on hover,
  focus or a touch, from the same summary read model and the usage of its
  exactly qualified Herdr tab. The card SHALL read usage only once opened. Hovering the table itself
  on the canvas SHALL open that card without covering the table; a press
  on a table whose default pane is an agent SHALL select that agent (Finding selects,
  a second press opens), and one on a table whose live default pane is a plain
  terminal SHALL open that pane; on a touch screen, on
  any other table, a tap whose card is closed SHALL open the card instead, and a
  second tap SHALL do what a tap does. Opening a table SHALL open its default
  pane: its only pane, else its focused pane, else an agent there that needs the
  user, else its most recently active pane; only a table with more panes than
  drawn seats and none focused SHALL open the chooser.
  Live Herdr TUI and herdr-core tables and panes SHALL open alike, by the Agents
  open preference; a view-only reason SHALL appear only on the review controls it
  limits, never as a refusal to open. At the
  overview level, where rooms show cards instead of plates, a mouse anywhere over
  a room or its card SHALL show the room's numbers, as its plate's card does,
  below its card without taking the pointer from the town when the summary fits
  inside the visible area. When its content exceeds that area, the summary SHALL
  accept wheel and scrollbar input to reach every row, SHALL remain visible while
  the pointer is over it, and SHALL NOT pan or zoom Town while scrolling.
  The dashed empty-seat **+** inside a room
  SHALL open the existing launcher with that qualified room selected; Terminal
  SHALL be its first choice for a plain tab, alongside profiles and agent kinds.
  The plate SHALL NOT contain a separate New agent text button. If the selected
  room or captured generation is unavailable, the launcher SHALL require a deliberate
  choice of a current room before creation; an unqualified launcher entry MAY default
  to an available room.

  A building for a host whose topology is cached after failure SHALL be visibly
  stale and its entities SHALL be non-actionable. Town SHALL NOT invent activity,
  cost, completion or project data when no authoritative state or optional provider
  supplies it.

#### Scenario: A room's plaque opens its card on a click

- **WHEN** the user hovers a room's plaque, then clicks its title, then clicks
  the title again
- **THEN** hovering opens nothing, the first click opens the room's card below
  the plaque, and the second click closes it
- **AND** while the card is closed every agent in the room's top row takes a
  click or tap

#### Scenario: Several hosts with different workspaces

- **WHEN** three filtered hosts expose different numbers of workspaces, tabs and panes
- **THEN** Town shows three buildings, each containing exactly its host's rooms,
  desks and seats with qualified identities, and no room appears in another host's building

#### Scenario: A tab has more panes than drawn seats

- **WHEN** a tab contains six admitted panes
- **THEN** its desk draws four seats, shows the exact count of six, and the two
  remaining panes stay individually selectable through the chooser

#### Scenario: A host's runtime fails

- **WHEN** a presented host's connection fails and Town retains its cached topology
- **THEN** its building is marked stale, its desks and agents cannot start
  operations, and other buildings remain fully usable

#### Scenario: No observation provider is configured

- **WHEN** no optional provider supplies cost, activity or project data
- **THEN** Town shows authoritative Herdr state only and omits or labels the
  unavailable figures instead of showing estimates

#### Scenario: Overview summary exceeds the visible height

- **WHEN** a hovered room's overview summary is taller than the area left by
  the viewport, navigator and top bar
- **THEN** the summary stays inside that visible area and exposes a scrollbar
- **AND** moving the pointer onto it keeps it open after canvas hover clears
- **AND** wheel or scrollbar input can reach its last row without moving Town
- **AND** leaving both the room and summary hides it

#### Scenario: Overview summary fits the visible area

- **WHEN** a room's overview summary fits entirely inside the visible area
- **THEN** the summary passes pointer input through to Town
