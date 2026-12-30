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

### Requirement: Herdr app panel

World SHALL offer the places of the Herdr app view as one block for a window with the person's own layout, as a mod with a name of its own. It SHALL be the view's own files, differing only in that name and in where the block first stands, and every rule of the Herdr app view about World's facts SHALL hold for it. It SHALL never change the person's layout.

#### Scenario: Go from place to place

- **WHEN** the person presses a building in the panel's bar, a building in its Town or one of its counts
- **THEN** that place shows inside the panel, and only it and World's counts are read

#### Scenario: Open an agent that has a tab

- **WHEN** the person clicks an agent whose terminal is in one of the window's tabs
- **THEN** that tab comes up with the keyboard, and no second view of the terminal opens

#### Scenario: Open an agent that has none

- **WHEN** the person clicks an agent whose terminal is in no tab
- **THEN** it opens live in one window over the layout, in place of the one before it, and closing that window leaves the agent running and no helper behind

#### Scenario: The layout has blocks with the view's names

- **WHEN** the person's layout has blocks named as World's layout names its own
- **THEN** the panel leaves them as they are

#### Scenario: A narrow block, at any zoom

- **WHEN** the panel is 400 pixels wide, whatever the app's zoom
- **THEN** every place fits that width, with what stood side by side on top of each other

#### Scenario: Files that differ

- **WHEN** a file of the panel differs from the view's other than in the name and first place
- **THEN** the repository's tests fail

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
