## ADDED Requirements

### Requirement: Usage facts derived once for every view

The shared usage read SHALL carry the derived facts views show: a pace
verdict for each fresh limit window, heavy-run flags for each run, and runs
at once per harness per hour over the last 24 hours. No view SHALL derive
these itself, so Town, Board, a phone and the CLI show the same words.

#### Scenario: Pace verdict for a limit window

- **WHEN** a fresh window reports percent used and its reset
- **THEN** the read gives the even-use percent now and one verdict: reached, early with the projected run-out time, on track, unused with the projected unused percent, too soon to tell, or unknown; a stale or missing window has no verdict

#### Scenario: Heavy-run flags

- **WHEN** a run's calls reach a set multiple of the typical run of its role, or its context is nearly full
- **THEN** the run carries that flag with its numbers, and a run whose tokens are not read carries no token-based flag

#### Scenario: Runs at once

- **WHEN** the read covers the last 24 hours
- **THEN** it gives, per harness and per hour, how many runs were going, split into building, reviewing and other, counting a run in an hour only where its spans touch that hour
