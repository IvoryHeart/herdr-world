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

### Requirement: Show a Herdr TUI terminal outside the browser

For an agent on the Herdr TUI, `herdr-world open agent … --json` SHALL also give, as `attach`, the program that shows its terminal inside another terminal, qualified by that agent's own connection, and whether it runs on World's computer or on the agent's host. World SHALL NOT run it. The field SHALL be absent for a herdr-core terminal, which has its own address, and for a Windows host.

#### Scenario: An agent in a room of the Herdr TUI

- **WHEN** a caller asks for the link of that agent with `--json`
- **THEN** the answer has `attach` with the program and where it runs, and nothing was started

#### Scenario: An agent on herdr-core

- **WHEN** the agent's terminal is herdr-core's
- **THEN** the answer has no `attach`
