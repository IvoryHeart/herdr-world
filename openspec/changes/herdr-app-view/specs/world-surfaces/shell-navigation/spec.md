## ADDED Requirements

### Requirement: Links for other computers

`herdr-world open … --print --json` SHALL also list the same link at each address World already listens on for other computers, without a login token. It SHALL list none when World listens on its own computer only, and SHALL NOT change what World listens on.

#### Scenario: World listens on its own computer only

- **WHEN** a caller asks for the link of an element
- **THEN** the answer has the local link and an empty list of network links
