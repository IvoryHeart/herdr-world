## ADDED Requirements

### Requirement: Usage facts derived once for every view

The shared usage read SHALL carry the derived facts views show: the pace of
each limit window, each run's item, fixer round and flags, runs at once
per harness and for every harness together per hour over the last 24
hours, and, on a read of runs, each grouping's groups (day, agent, project,
room) with the runs that join them and the group's own facts. No view SHALL
derive these itself, so every view and the CLI that shows one shows the
same words.

#### Scenario: Pace of a limit window

- **WHEN** a window reports percent used and its reset
- **THEN** the read gives where even use would be now and one verdict: reached, early with the projected run-out time, on track, unused with the projected unused percent, too soon to tell, or unknown; a reading too old or without a reset time is unknown, never another verdict

#### Scenario: Run flags

- **WHEN** a fixer run is its item's second or later fixer round, or a run's calls reach a set multiple of the typical run of the same role and harness, or its context is nearly full
- **THEN** the run carries that flag with its numbers, and a run whose calls are not read carries no calls flag

#### Scenario: Runs at once

- **WHEN** the read covers the last 24 hours
- **THEN** it gives, per harness and per hour, the most runs going at the same moment in that hour, split into building, reviewing and checking, and other or unknown role, where a run is going during its spans
- **AND** it gives, per hour, the most runs of every harness going at the same moment, which is never the harnesses' own peaks added when they were not at the same moment

#### Scenario: Groups of runs

- **WHEN** a read of runs is grouped by agent and an agent opened a pull request its session is linked to
- **THEN** the agent's group lists that agent's runs and counts the pull request opened, though no run carries it, and a group the service has no facts for is unknown, never zero

#### Scenario: The week's runs summed

- **WHEN** a read of runs has runs whose tokens were read and runs whose tokens were not
- **THEN** the read itself gives the number of runs and their read tokens summed as partly read, and tokens unknown when no run's tokens were read, never zero
