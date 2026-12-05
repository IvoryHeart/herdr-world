## ADDED Requirements

### Requirement: One published at-work count

World SHALL derive on the service how many agents of each harness are at
work: agents published `working`, counted by their published harness. Usage
runs SHALL NOT count, and agents on a stale host SHALL NOT count.
`world.snapshot` SHALL publish each host's count; `world.usage.analytics`
SHALL return their sum over the hosts it covers as `at_work`, a map from
harness to a positive count.

#### Scenario: Every view shows the one count

- **WHEN** two Claude Code agents and one Codex agent are published `working`
- **THEN** the closed Observatory's lit windows, the open boards' "N at work"
  and the `herdr-world usage` "At work now" line SHALL all say Claude Code 2
  and Codex 1, and no view SHALL count agents at work itself

#### Scenario: An agent between turns with a live run

- **WHEN** an agent finished its turn, so it is no longer published `working`,
  while its usage run answered in the last ten minutes
- **THEN** it SHALL NOT be at work in any view or in the usage read

#### Scenario: A host goes stale

- **WHEN** the host of an agent at work goes stale
- **THEN** its agents SHALL leave the count in every view and in the next
  usage read

#### Scenario: No agent at work

- **WHEN** no agent is published `working`
- **THEN** `at_work` SHALL be empty, no Observatory window SHALL be lit for
  work, and the CLI SHALL print "At work now: none"
