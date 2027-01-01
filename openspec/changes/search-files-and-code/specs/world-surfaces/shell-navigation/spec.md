## ADDED Requirements

### Requirement: One search finds files and code

The command box SHALL, in every view, find files (**Files**) and lines in files
(**In files**) through the service's file search, on each project's own
connection and runtime generation. It SHALL bound each search's projects,
results and time and say what a bound or a host left out. These groups SHALL
follow every other group, so a shown or selected row does not move. Choosing a
result SHALL open it there in the file viewer, or in Code when Code is in
front, with no index or stored data.

#### Scenario: The project in front

- **WHEN** Code displays a project (chosen, or the one it shows by itself), an
  agent's or a room's window is open, or an agent or a room is selected
- **THEN** only that project is searched and its results carry no project label
- **AND** with none, the projects World shows are searched, each result labelled
  with its project and host

#### Scenario: An agent in its own worktree

- **WHEN** an agent works in a worktree outside its room's folder
- **THEN** that worktree is searched as its own project, through the agent's
  worktree on its connection and generation, never its room's checkout
- **AND** choosing a result opens it in the file viewer beside that agent

#### Scenario: Opening in Code

- **WHEN** Code is in front and the user chooses a result
- **THEN** Code shows that result's project, opens its IDE as Open would if
  none runs, and its workbench opens the file at that line as Open in Code
  does: in place, with unsaved edits and terminals left as they were

#### Scenario: A folder outside git

- **WHEN** a project's folder is not a git repository
- **THEN** its file names and lines are still found, in that plain folder
- **AND** its host is not said to have failed to answer

#### Scenario: Typing cancels the search before

- **WHEN** the user types again before a search answers
- **THEN** that search's answer is never shown

#### Scenario: A function name in Town

- **WHEN** the user presses `/` in Town and types a function's name
- **THEN** the agents and rooms that match show first, and once typing pauses
  the file and line show under **In files** without moving the selected row
- **AND** Enter on that row opens the file at that line in the file viewer

#### Scenario: No matches

- **WHEN** the user types a phrase that matches nothing
- **THEN** the box says **No matches** and lists no command that shares only a
  word with the phrase

#### Scenario: An offline host

- **WHEN** a project World shows is on an offline host
- **THEN** its host is not asked and the box says that project was not searched

#### Scenario: A cut list

- **WHEN** a search finds more files or lines than the box shows
- **THEN** the first ones show and the box says how many it found
