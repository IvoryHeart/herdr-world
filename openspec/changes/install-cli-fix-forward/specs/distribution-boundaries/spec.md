## ADDED Requirements

### Requirement: Rollback keeps World able to start

`herdr-world rollback` SHALL check which World data schema the previous
executable reads before restoring it, answering releases that cannot report it
from a frozen table. When World's data is newer, including the managed service's
data folder whatever the calling shell names, rollback SHALL refuse, change
nothing and name both schemas and the upgrade snapshot with how to restore it.

#### Scenario: Rolling back after a newer World started

- **WHEN** World 0.4.1 has started on the data and the previous executable is 0.4.0
- **THEN** rollback refuses with both schemas, leaves the executable and data
  unchanged and names the schema 19 snapshot to restore
- **AND** after that snapshot is restored, rollback proceeds

#### Scenario: The calling shell names another data folder

- **WHEN** the managed service's data is schema 20, the calling shell's
  `HERDR_WORLD_DATA_DIR` names a schema 19 or empty folder and the previous
  executable is 0.4.0
- **THEN** rollback refuses for the service's data and changes nothing
