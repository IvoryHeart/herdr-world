## ADDED Requirements

### Requirement: Crews are durable Groups

World SHALL support Crew as a stored Group kind linked by group ID to its crew
definition and running state. Crew members SHALL use stable World references
to agents, people, programs or other crews, across connections. Crew membership
SHALL persist until explicitly changed and SHALL NOT inherit Team pruning,
magnetic layout or Pod role exclusivity. Crew cycles SHALL be refused.

#### Scenario: Member disappears from a runtime
- **WHEN** a complete runtime observation no longer contains a Crew member's agent
- **THEN** its membership remains and its availability is unknown or away without
  changing a Duty, assuming death or binding a replacement occupant
- **AND** a member crew contributes only its published interface and permitted
  records; it grants no access to its private members or mandate

#### Scenario: Group and crew creation are one operation
- **WHEN** a crew is created or linked to its Group
- **THEN** the Group and crew link commit atomically, enforce 500 Groups and 32
  members and preserve one identity; a stale or invalid request creates neither
- **AND** deleting or removing a Group cannot bypass crew pause, retention or
  outstanding-run guards, and never deletes member agents

### Requirement: Crew access through Groups

Actions → Groups SHALL add a Crew filter and open the shared crew detail on
desktop and phone. Existing Team/Pod commands and projected Room/Desk semantics
SHALL remain intact; creating a running crew SHALL use the crew command path.
Town, Board and Desk SHALL open the same crew rather than a second roster.

#### Scenario: A crew spans runtimes
- **WHEN** members on two connections and a pane-less program share one crew
- **THEN** Groups, Town, Board, Desk and the CLI show one roster from World with
  qualified availability, work and waits, and the phone supports detail and Back
- **AND** a foreign read-only crew opens in the same detail with unsupported
  controls disabled and their source's reason visible

#### Scenario: Crew detail without a speaker
- **WHEN** an authorized manager opens a crew with no speaker through Groups,
  Town, Board, Desk, phone or CLI
- **THEN** the same permitted log and Records explain what happened, alongside
  work and waits, with no required speaker or automatic contact
- **AND** an absent speaker is distinct from an unreported outside speaker;
  selecting a member for explicit contact remains available when supported
