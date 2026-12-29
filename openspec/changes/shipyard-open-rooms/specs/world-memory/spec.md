## ADDED Requirements

### Requirement: Library projects are World's projects

The memory catalog SHALL take its projects from World's one project finder
(world-shipyard, `Lanes from open projects`): a repository, its linked
worktrees included, or a plain folder, with the name every view shows. A room
SHALL NOT be a project.

#### Scenario: Agents and rooms

- **WHEN** World lists memory for a connection
- **THEN** each agent's project SHALL be its own working folder's, each room's
  project SHALL be given by the room's ID, and agents of several rooms in one
  repository SHALL share one project. Sources SHALL still come from each
  agent's own folder. The Library's chips, tables, cases, cards and made things
  SHALL show those project names and SHALL NOT replace them with room names.

#### Scenario: A room renamed or numbered

- **WHEN** a room on a repository is labelled `widgets 42`, or is renamed while the Library is open
- **THEN** the Library names its project by the repository, `widgets`, throughout

#### Scenario: A past reader in a linked worktree

- **WHEN** a departed agent worked in a worktree outside its repository's main folder and a live agent still works there
- **THEN** its project and that project's files SHALL be the live agent's

#### Scenario: A count needs no projects

- **WHEN** World refreshes a host's Library count in the background, searches, or reads or edits a file without a project filter
- **THEN** it SHALL ask the host for no project

#### Scenario: Filters

- **WHEN** a list or search names a room
- **THEN** it SHALL hold what agents in that room read; a project filter SHALL
  hold that project's sources, and an unknown room or project SHALL be refused
