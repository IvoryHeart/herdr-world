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

For an agent on the Herdr TUI, `herdr-world open agent … --json` SHALL also give, as `attach`, the program that shows its terminal inside another terminal, qualified by that agent's own connection, and whether it runs on World's computer or on the agent's host. World SHALL NOT run it. The answer SHALL name the terminal and generation it resolved. Every caller that holds World's local token gets it, verified or not.

#### Scenario: An agent in a room of the Herdr TUI

- **WHEN** a caller asks for the link of that agent with `--json`
- **THEN** the answer has `attach` with the program and where it runs, and nothing was started

#### Scenario: An agent on herdr-core

- **WHEN** the agent's terminal is herdr-core's
- **THEN** the answer has no `attach`, for that terminal has an address of its own

#### Scenario: An agent on a Windows host

- **WHEN** the agent's Herdr runs on Windows
- **THEN** the answer has no `attach`

#### Scenario: A caller World cannot verify

- **WHEN** a process with World's local token, but in no terminal World can verify, asks for an agent's link
- **THEN** no page changes, and the answer has the link and `attach`, which name nothing that user cannot already read

## MODIFIED Requirements

### Requirement: Agents point the owner at a part of World

`herdr-world open <kind> <id>` SHALL show one element of World in the World browser page that saw the owner last, or with `--all` in every open page. It SHALL print a link, in the notification link format and without a login token, that does the same; `--print` SHALL print only the link. It SHALL never change anything. For an unverified caller it SHALL open nothing and print only: the link and, with `--json`, the facts about the element that other requirements name.

#### Scenario: Open an agent's Chat in the page the owner uses

- **WHEN** a verified agent runs `herdr-world open agent Rowan --chat`, and World knows one agent named Rowan
- **THEN** the page that saw the owner last opens Rowan's window on Chat, on Rowan's connection at its runtime generation
- **AND** the command prints the link and exits 0

#### Scenario: A plain open shows the agent's Chat

- **WHEN** an agent runs `herdr-world open agent Rowan` with no `--chat`, `--terminal` or `--files`
- **THEN** Town, Board and Desk open Rowan's window on Chat, or on its terminal when Rowan's harness has no Chat

#### Scenario: An unverified caller gets the link only

- **WHEN** a process World cannot verify runs `herdr-world open view board`
- **THEN** no page changes, and the command prints the link with a line saying it was not opened
