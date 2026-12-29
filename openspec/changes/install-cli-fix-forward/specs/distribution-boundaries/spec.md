## ADDED Requirements

### Requirement: Rollback keeps World able to start

`herdr-world rollback` SHALL check which World data schema the previous
executable reads before restoring it. When World's data is newer, rollback
SHALL refuse, change nothing and say so plainly, naming both schemas and the
snapshot World kept at the upgrade, with how to restore it. Releases that cannot
report their schema SHALL be answered from a frozen table.

#### Scenario: Rolling back after a newer World started

- **WHEN** World 0.4.1 has started on the data and the previous executable is 0.4.0
- **THEN** rollback refuses with both schemas, leaves the executable and data
  unchanged and names the schema 19 snapshot to restore
- **AND** after that snapshot is restored, rollback proceeds
