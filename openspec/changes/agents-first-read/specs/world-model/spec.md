## MODIFIED Requirements

### Requirement: One agent status

The service SHALL map each runtime's status word to one of five states once per
read and publish it on every pane. An agent on a host World can no longer read
SHALL be `unknown`. A finished, unreviewed agent SHALL be `done` on every
runtime, in its row and its room's counts. Every list SHALL order agents
blocked, done, working, idle, unknown, and a room or tab SHALL show its most
urgent agent. No view SHALL map a runtime word or rank statuses itself.

#### Scenario: Status in every view
- **WHEN** a runtime reports a status in its own word, in any case
- **THEN** Town, Desk, Board, Spaces and the CLI show the same state for that agent

#### Scenario: A host goes stale
- **WHEN** World can no longer read a host
- **THEN** its cached agents show `unknown` in every view and the CLI until it answers

#### Scenario: A finished agent its runtime reports idle
- **WHEN** a herdr-core or Herdr TUI agent is in the published finished set and its runtime reports it idle
- **THEN** World publishes it `done`, and Town, Board (its room card counts and agent labels), Spaces and the CLI show done until it is reviewed, then idle
