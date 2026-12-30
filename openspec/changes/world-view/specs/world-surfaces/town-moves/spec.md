## ADDED Requirements

### Requirement: Seat an agent dropped on a room

In Town and the World view, an agent dropped on a room SHALL take a desk
there, by one shared rule. An agent alone at its desk SHALL bring that desk
to the room. An agent that shares its desk SHALL join the room's first desk
that no agent sits at, on the same host. When neither is possible the view
SHALL say why before the drop, and the drop SHALL send nothing. The move SHALL
use World's existing desk and agent moves, with their confirmations.

#### Scenario: An agent alone at its desk

- **WHEN** the user drops an agent that is alone at its desk on another room of the same host
- **THEN** its desk moves to that room with the agent, as a dropped desk does

#### Scenario: An agent that shares its desk

- **WHEN** the user drops an agent that shares its desk on a room with a desk no agent sits at
- **THEN** only that agent moves, to that desk

#### Scenario: No desk for it

- **WHEN** the user carries an agent that shares its desk over a room where an agent sits at every desk
- **THEN** the view says that the room has no free desk, and letting go sends nothing

### Requirement: Move several agents to one room

A view that selects several agents SHALL move them to one room only after it
has shown which agents would move and the user has confirmed. A set that
would close a room, or start an agent on another runtime, SHALL be refused
whole with its reason; those stay single moves with their own confirmation.

#### Scenario: Three agents to one room

- **WHEN** the user orders three selected agents to a room and presses "Move 3 agents to storefront"
- **THEN** three moves are sent one after another, and each agent shows its result

#### Scenario: The set would empty a room

- **WHEN** the selected agents hold every desk of their room
- **THEN** the set is refused with that reason and nothing is sent

### Requirement: Send a group's moves one at a time

A group's moves SHALL be World's existing single moves, sent one at a time.
Before each one the view SHALL look its agent up again by connection ID,
runtime generation and terminal. The first refusal or unknown result SHALL
stop the rest. Every agent SHALL have its own result, and an unknown result
SHALL NOT be shown as moved.

#### Scenario: A connection changed on the way

- **WHEN** an agent's connection has a new runtime generation before its turn
- **THEN** nothing is sent for it, the rest are not tried, and the agents already moved stay shown as moved

#### Scenario: An answer is lost

- **WHEN** the answer to the second of three moves is lost
- **THEN** the second is shown as possibly moved, and the third as not tried

### Requirement: Orders by right-click in the World view

With agents selected, a press of the secondary button that does not move
SHALL give the order the pointer already names: on a room or desk, move there;
on a pull request's truck or another agent, open a message to one agent,
filled in; on a bin stop, put one agent in the bin with the existing
confirmation; on open ground, nothing. On a Mac, Ctrl and a click SHALL count
as the secondary button.

#### Scenario: A pull request to one agent

- **WHEN** a working and an idle agent are selected and the user right-clicks a pull request's truck
- **THEN** the idle agent's chat opens with the message in its box, and nothing is sent until the user sends it

#### Scenario: Several agents and the bin

- **WHEN** two agents are selected and the pointer is over a bin stop
- **THEN** the view says that only one agent at a time goes in the bin, and a press does nothing

#### Scenario: Turning is not an order

- **WHEN** the user drags with the secondary button over a room
- **THEN** the camera turns and no agent moves

### Requirement: Messages from an order wait for the user

A message an order opens SHALL go to one agent, a resting one before a working
one, and SHALL be sent only when the user sends it from the message box. Text
already in that box SHALL be kept.

#### Scenario: A half-written message

- **WHEN** an order opens a chat whose message box already holds text
- **THEN** the order's words are added after that text, and nothing is sent

### Requirement: Carry agents by their figures in the World view

A drag that starts on an agent's figure SHALL carry it when the figure is
drawn at least 24 CSS pixels tall or is selected, and SHALL move the map
otherwise. On touch the figure SHALL be held first. A selected agent SHALL
bring the rest of the selection. Escape SHALL end only the carry, leaving
everything where it was.

#### Scenario: Across a crowd, zoomed out

- **WHEN** the figures are drawn smaller than 24 CSS pixels and the user drags across them
- **THEN** the map moves and no agent is picked up

#### Scenario: Escape during a carry

- **WHEN** the user presses Escape while carrying an agent inside an open building
- **THEN** the agent stays at its desk, the building stays open and the selection is kept

### Requirement: Show where a carry can land in the World view

While something is carried, each room that can take it SHALL be lit, and over
any other room the carry SHALL say why not. Resting over a closed building
SHALL open it.

#### Scenario: Into a closed building

- **WHEN** the user rests a carried agent over a closed building
- **THEN** the building opens and the agent can be dropped on a desk inside

### Requirement: Moved agents walk in the World view

An agent that World shows in another room SHALL walk from its old door to its
new one, whoever moved it and from whichever view. Under calm or reduced
motion it SHALL be there at once. The first look and a reconnect SHALL start
no walk.

#### Scenario: Moved from another browser

- **WHEN** another browser moves an agent to another room
- **THEN** the World view walks it there once World publishes the move

### Requirement: Select several agents in the World view

Shift and a drag SHALL draw a box that selects the agents in sight inside it;
Shift and a click SHALL add or remove one; Cmd and a click (Ctrl elsewhere)
SHALL select every agent of that harness on its island. On touch, a Select
button SHALL let one finger draw the box while two fingers move the map.
Agents inside closed buildings, on hidden islands, and robots SHALL NOT join a
box. Choosing a desk SHALL choose the one agent that works there.

#### Scenario: Shift and a click on an empty desk

- **WHEN** the user holds Shift and clicks the desk of an agent resting elsewhere
- **THEN** that agent is selected

#### Scenario: A box over a closed building

- **WHEN** the user draws a box over two agents outdoors and a closed building with agents inside
- **THEN** only the two agents outdoors are selected

### Requirement: One card for several selected agents

While several agents are selected the card SHALL tell of the one chosen last,
and a press on one of them SHALL select it alone. On a phone the card SHALL
make way while the map is drawn or tapped on for the selection.

#### Scenario: One of several

- **WHEN** three agents are selected and the user presses one of them
- **THEN** that one alone is selected and nothing opens

#### Scenario: Choosing on a phone

- **WHEN** Select is on and the user taps an agent on a phone
- **THEN** the agent is selected and no card covers the map
