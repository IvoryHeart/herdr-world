## ADDED Requirements

### Requirement: Read a command's host at once after its acknowledgement

After a runtime acknowledges a World command, World SHALL read that connection at
once and SHALL publish the command's outcome from the first read that began after
the acknowledgement, without waiting for any other host's observation.

#### Scenario: A read was already running

- **WHEN** a runtime acknowledges a command while a read that began earlier is still running on that connection
- **THEN** World discards that read's value for the command and starts the next read as soon as it ends, without waiting for a view to ask for one

#### Scenario: Another host is slow

- **WHEN** a command settles while an aggregate reply still waits for another host
- **THEN** World sends that reply with the command's outcome, and the unfinished host keeps its last current observation and is marked unfinished
