## ADDED Requirements

### Requirement: Foreground harness configuration

World SHALL publish harness_folder as an opaque key or null per live seat. It SHALL inspect only the matching foreground harness, on its connection and generation, under the same user and a stable process start. Only registered folder variables may leave the bounded host read. Process data SHALL never be logged or persisted.

#### Scenario: Foreground harness configuration

- **WHEN** a process changes during a read or a variable is ambiguous
- **THEN** no key SHALL be inferred from that environment. A fenced native record or held rollout may provide a key.
