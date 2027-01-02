## MODIFIED Requirements

### Requirement: One listener per data folder
Each running World listener SHALL own its data folder exclusively: the default
platform folder, or `HERDR_WORLD_DATA_DIR` when set.

#### Scenario: Listener lock and management access

- **WHEN** World starts or manages a listener for a data folder
- **THEN** Its signing key SHALL be the
  single session signing secret in the folder's vault. A listener started on a folder another
  running listener holds SHALL stop before loading signing state, naming the
  holder's process and port. A folder whose holder no longer runs SHALL be taken
  over. Management commands and the agent CLI SHALL NOT take the folder. Tests
  SHALL NOT use the user's data folder. After binding, the holder SHALL atomically
  record its actual host, port and TLS setting in the instance lock, including the
  chosen port for an ephemeral bind. Local connection management MAY read that
  address without taking the folder's lock or changing its signing state.

#### Scenario: A second instance shares a folder
- **WHEN** a World listener starts on a data folder a running World holds
- **THEN** it exits naming that World and leaves the folder's files unchanged

#### Scenario: Separate folders on one home
- **WHEN** two listeners run with different `HERDR_WORLD_DATA_DIR` folders
- **THEN** each keeps its own sessions across restarts and credential changes
