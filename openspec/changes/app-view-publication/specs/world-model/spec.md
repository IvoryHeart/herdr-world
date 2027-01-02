## ADDED Requirements

### Requirement: Versioned private CLI publication
World SHALL publish contract_version 1 and its revision in ls. Additive fields SHALL retain the version; removing fields or changing their meaning SHALL increment it.

#### Scenario: Read the desktop view
- **WHEN** ls --json completes
- **THEN** it includes parent relations, teams, room pull requests, Desk columns and per-agent open-terminal and move-desk actions with id, label and why
- **AND** request, report, question text and terminal lines are absent

### Requirement: Held revision read
World SHALL let ls wait for a revision change with an injected deadline of at most 30 seconds and no polling reads.

#### Scenario: Changes while a reader waits
- **WHEN** ls --after REVISION is waiting and several changes occur
- **THEN** one complete answer contains the newest published revision
- **AND** no-change timeout returns unchanged true
- **AND** disconnect or service shutdown releases the wait and its deadline, including calls through hc exec
