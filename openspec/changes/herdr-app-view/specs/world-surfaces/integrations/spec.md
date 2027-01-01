## ADDED Requirements

### Requirement: Herdr app view

World SHALL ship a view for the Herdr desktop app that shows World's town, Office, Post office, Warehouse, Shipyard, Library, University, Observatory, Apartments and City hall. It SHALL read World only through World's own command line, SHALL display World's published names, colours, looks, order, states and counts without deriving them, and SHALL keep no copy of World facts beyond the last answer it shows.

#### Scenario: Same facts as Town

- **WHEN** World publishes a room's colour, an agent's look or the number that needs the owner
- **THEN** the view shows that same value at its next read

#### Scenario: Same arrangement as Town

- **WHEN** the view shows the town
- **THEN** every place stands in the row, order and side World publishes, and a window too narrow for a row continues it below in the same order

#### Scenario: Open a desk

- **WHEN** the person clicks a desk whose terminal the app can show
- **THEN** that live terminal opens beside the floor and takes the keyboard, and closing it leaves the terminal running

#### Scenario: Open an agent from any building

- **WHEN** the person clicks a live agent in the Office, the Post office, the Library or the City hall
- **THEN** that agent's terminal opens beside the floor, and no browser opens

#### Scenario: An agent on the Herdr TUI

- **WHEN** the person opens an agent whose terminal belongs to the Herdr TUI
- **THEN** its live terminal opens beside the floor through the program World names, World lists no extra terminal for it, and closing it leaves the agent running

#### Scenario: The agent is no longer there

- **WHEN** the pane holds another terminal, its runtime has begun again, or another World is chosen before the terminal opens
- **THEN** no other agent's terminal opens, and no helper is left running

#### Scenario: A terminal the app cannot show

- **WHEN** the terminal is on a machine this Herdr is not connected to, or cannot be opened
- **THEN** the view says why, and opens neither a browser nor another terminal

#### Scenario: Text can be read

- **WHEN** any building is shown, with the app in light or in dark
- **THEN** its text has a contrast of at least 4.5 to 1 with what is behind it

#### Scenario: World does not answer

- **WHEN** World is missing, stopped, out of reach or too old for a building's command
- **THEN** the view says which and what to do, starts nothing by itself, and buildings whose commands work keep working

#### Scenario: World stops answering

- **WHEN** World answered once and then stops answering
- **THEN** every building and every open desk's plate keeps what World last said for as long as it is stopped, marked with how long ago World stopped answering and a Start World button

#### Scenario: A runtime World cannot reach

- **WHEN** World cannot reach one runtime of a building while another of it answers, as when the Herdr TUI stops while herdr-core runs
- **THEN** that runtime's rooms are marked not reachable and counted so on the building, and an open desk whose terminal ends with it is put away with a word saying so

#### Scenario: A narrow window

- **WHEN** the Office floor is narrow, as with four desks open in a window 900 by 640
- **THEN** reception's carpet ends inside the floor and still shows someone waiting, the rest as a number

#### Scenario: An older World

- **WHEN** the World it reads does not publish what the view is drawn from
- **THEN** every building says it needs a newer World, names the first version that will do and the one in use, and how to update

#### Scenario: Change a setting

- **WHEN** the person presses Settings in a building
- **THEN** World's Settings opens in the browser at the page World names for that building, and the view itself changes and stores no setting

#### Scenario: Questions wait

- **WHEN** questions wait for the owner
- **THEN** the view shows how many and opens the asking agent's terminal, and does not show their text

#### Scenario: A question from a plain terminal

- **WHEN** World counts a question asked from a terminal with no recognised agent, or one it placed on no terminal
- **THEN** the view shows a letter for every blocked agent and every question World counts, each with its age, marks the asking terminal, counts it on its building, and opens a question placed on no terminal at that question in World

### Requirement: Herdr app view on another computer

The view SHALL use World on this computer when it is there, and otherwise on a machine this Herdr is connected to, by running World's command line over Herdr's own connection. World SHALL open no port and issue no token for it, and the view SHALL store no login. The person's choice of computer SHALL be kept and never replaced by another.

#### Scenario: World is on a connected machine

- **WHEN** only a connected machine has World
- **THEN** the view shows that World and names the machine, and its desks open as that machine's terminals, matched by core ID

#### Scenario: The chosen World is out of reach

- **WHEN** the chosen machine is disconnected
- **THEN** the view says so and offers another, and does not show another World unasked

#### Scenario: The chosen machine is gone

- **WHEN** the chosen machine is no longer one this Herdr is connected to and no other machine has World
- **THEN** every building still offers this computer's World

#### Scenario: Bounded reading of a connected machine

- **WHEN** the view reads World on a connected machine
- **THEN** it runs at most two commands at once and refreshes half as often as on this computer, and only the place on show reads

### Requirement: One World window in the Herdr app

The view SHALL be one Herdr layout, World, whose strip names Town, Board, Desk and Spaces, World's counts, which World it reads and a link that opens World's page. Town, Board and Desk SHALL be the views of one Herdr stack, and Spaces SHALL be the person's own Herdr layout. Live terminals SHALL stand in a dock at the right of the view.

#### Scenario: The open view survives

- **WHEN** Board is open and the app starts again
- **THEN** the window shows Board and the strip says Board

#### Scenario: Spaces and back

- **WHEN** the person opens Spaces, and comes back through the palette's "Layout: World"
- **THEN** Spaces is their own Herdr layout, unchanged, and World comes back with its open view, its docked terminals and the keyboard on the terminal that had it

#### Scenario: Live terminals are docked

- **WHEN** the person opens desks
- **THEN** up to six live terminals stand at the right of the view, each with its plate and Close, the dock is hidden while it is empty, and closing one gives the keyboard back to the view

### Requirement: Pieces of the Herdr app view

Every building, room, desk and agent of the view SHALL be one piece that can also stand alone in any Herdr block or pane. Every piece of one window SHALL share one reader and one selection, kept outside Herdr's shared state.

#### Scenario: A piece on its own

- **WHEN** a block or pane holds a piece, as the palette's "World: Needs you" beside a terminal
- **THEN** that piece shows the same facts and the same states as in the World window

#### Scenario: World does not answer a piece

- **WHEN** World is loading, has stopped answering, is out of reach or too old, or the window shows the example
- **THEN** every piece says the same of it, keeps what World last said with its age, and offers one Start World where that helps

### Requirement: The Herdr app view does nothing to an agent

The view SHALL not answer, chat, mark done, start, bin or pair an agent. It SHALL open a terminal, and move a desk only through World's move command.

#### Scenario: What the view does not do

- **WHEN** the person picks an action World's page does and this window does not
- **THEN** the action stays in its place, dimmed, and says to do it in World's page, and one button opens World there

### Requirement: A Town to play in, in the Herdr app

The view's Town SHALL open a building in place: it grows on its plot, its neighbours slide aside and the streets below slide down, and closing it restores the street exactly. Opening a second building SHALL close the first. Town SHALL start with the agents' Office open.

#### Scenario: Open and close in place

- **WHEN** the person opens the Library and presses `Esc`
- **THEN** the Library grows on its plot and the street around it makes room, and after `Esc` the street is exactly as before

#### Scenario: One building at a time

- **WHEN** a building is open and the person clicks another
- **THEN** the first closes as the second opens, and one `Esc` returns to the street

#### Scenario: A tall building

- **WHEN** an open building is taller than the view
- **THEN** it scrolls with its name staying at the top, and nothing zooms

#### Scenario: A full Office

- **WHEN** an Office has more desks than fit
- **THEN** at most about sixty full desks are drawn, each room shows the desks that need the person first and the rest as a number, and no drawing is cut off

### Requirement: The Herdr app Town's card and drawer

The view's Town SHALL show an action card for the selection with the nine actions of World's shared table, in its order, and SHALL show what needs the person, oldest first, in a drawer at the right.

#### Scenario: Same actions as World's Town

- **WHEN** an agent is selected
- **THEN** the card shows the nine actions World's Town offers for it, in the same places

### Requirement: The Herdr app Town's keys

The view's Town SHALL take World's shared keys: `N` and `Shift+N` to the next and previous agent that needs the person, `T` to dock its terminal and `T` again to its tab in Herdr's own layout for a herdr-core terminal, `Enter` to open, `M` to move, `/` to find and `Esc` one step back.

#### Scenario: Visit agents by key

- **WHEN** the person presses `N` and then `T`
- **THEN** the next agent that needs them is selected and its terminal docks

#### Scenario: Letters belong to what has the keyboard

- **WHEN** the person types in a docked terminal or in the find box
- **THEN** the letters go there only, and after the terminal closes `N` works without a click

### Requirement: Moving a desk from the Herdr app

Moving a desk SHALL be World's move command, sent on the desk's own connection and generation with the room the view showed it in. The view SHALL know World has that command from the contract version `ls` publishes. Until World has it, the desk SHALL not lift and the view SHALL say that a newer World is needed for that alone. What the desk shows afterwards SHALL be World's next answer, in every view.

#### Scenario: Drag a desk

- **WHEN** the person drags an agent's desk onto another room of the same runtime and lets go
- **THEN** World's move command moves it there, and every view, the browser's Town among them, shows it in that room

#### Scenario: Move by key or card

- **WHEN** the person selects an agent and presses `M` or chooses Move to… on its card
- **THEN** the view lists the other rooms of the desk's runtime, showing only what World publishes about each and no count of its own, and choosing one moves it through World's move command; `Esc` closes the list

#### Scenario: The last desk of a room

- **WHEN** World answers that moving a room's last desk would close the room
- **THEN** the view asks first, moves nothing unless the person agrees, and then sends the move again allowing the room to close

#### Scenario: The desk changed before the answer

- **WHEN** World shows the desk in another room, on another generation of its connection or gone, or a chosen room otherwise, after a drag, the room list or the last-desk question started the move
- **THEN** the view says nothing was moved and sends nothing; a move only ever sends the addresses and source room it started with

#### Scenario: World without the move command

- **WHEN** the person presses `M` on an agent, or drags its desk, and World lacks the move command
- **THEN** the view says moving needs a newer World, moves nothing, and every other action keeps working

### Requirement: Start World starts the World the window reads

Start World SHALL act on the World this window reads: the one it last read on the machine it reads it from, not the nearest World a new look would find. A window that names its own World program SHALL start it only by the start command its layout names, and otherwise SHALL say how to start it instead of restarting the installed World.

#### Scenario: World on another machine stops

- **WHEN** the World this window read on a connected machine stops and the person presses Start World
- **THEN** that machine's World service restarts, even when this computer has a World too

#### Scenario: A window on another World program

- **WHEN** the window's layout names a World program, with or without a start command, and that World is stopped
- **THEN** Start World runs the named start command, or without one the view says to start that World the way the person started it and offers no button
