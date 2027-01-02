## ADDED Requirements

### Requirement: A host's topology never waits for its agents' transcripts

World SHALL publish a Herdr host's rooms, tabs and panes without waiting for a
slow reading of its agents' turn times or session activity. Until that reading
ends World SHALL publish the last values it knows for the same terminal and
session, and SHALL read the host again when a later reading changed a turn time.
A host's first read SHALL wait for its agents' turn times.

#### Scenario: A busy host with many agents

- **WHEN** reading every agent's turn times takes seconds and a desk moves meanwhile
- **THEN** World publishes the desk in its new room as soon as the host's lists show it, with its last known turn times, and publishes changed turn times when they are read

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
