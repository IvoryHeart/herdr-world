## ADDED Requirements

### Requirement: Feature-local CLI declarations

World SHALL discover feature CLI commands from feature folders through a committed
generated index in development, tests and source-free compiled executables.
Existing help bytes, ordered command inventories, arguments, output, exit codes,
verb schemas and policies SHALL remain unchanged when adopting the extension slot.

#### Scenario: A feature declares CLI commands

- **WHEN** a feature adds its CLI declarations and regenerates the index
- **THEN** its commands appear in help and completion and its endpoint handlers
  resolve typed feature APIs without editing the shared router or service root
- **AND** duplicate names, unknown ordering anchors and cycles are refused

#### Scenario: An endpoint uses a feature API

- **WHEN** an authenticated CLI request dispatches to a feature handler
- **THEN** the existing verb admission and actor policy run before that handler
- **AND** API lookup and new effects retain the request's live recheck
- **AND** the extension introduces no startup, stop or storage ownership change
