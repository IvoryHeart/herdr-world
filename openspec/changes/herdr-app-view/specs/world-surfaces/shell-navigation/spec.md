## ADDED Requirements

### Requirement: Links for other computers

`herdr-world open … --print --json` SHALL also list the same link at each address World already listens on for other computers, without a login token. It SHALL list none when World listens on its own computer only, and SHALL NOT change what World listens on.

#### Scenario: World listens on its own computer only

- **WHEN** a caller asks for the link of an element
- **THEN** the answer has the local link and an empty list of network links

### Requirement: Open a place's settings

`herdr-world open settings <place>` SHALL open World's Settings at the page for that place of the town, in the page that saw the owner last. World SHALL own which page belongs to which place, and every place of the town's arrangement SHALL have one. Its link SHALL be Settings' own link to that page, without a login token.

#### Scenario: Settings of the observatory

- **WHEN** a caller runs `herdr-world open settings observatory --print`
- **THEN** it prints a link that opens Settings at the page where the harnesses, whose limits the observatory shows, are set up

#### Scenario: An unknown place

- **WHEN** the place is not one of the town's
- **THEN** the command reports it as not found and lists the places
