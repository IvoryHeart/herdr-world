## ADDED Requirements

### Requirement: Agents point the owner at a part of World

`herdr-world open <kind> <id>` SHALL show one element of World in the World browser page that saw the owner last, or with `--all` in every open page. It SHALL print a link, in the notification link format and without a login token, that does the same; `--print` SHALL print only the link. It SHALL never change anything, and an unverified caller SHALL get the link only.

#### Scenario: Open an agent's Chat in the page the owner uses

- **WHEN** a verified agent runs `herdr-world open agent Rowan --chat`, and World knows one agent named Rowan
- **THEN** the page that saw the owner last opens Rowan's window on Chat, on Rowan's connection at its runtime generation
- **AND** the command prints the link and exits 0

#### Scenario: An unverified caller gets the link only

- **WHEN** a process World cannot verify runs `herdr-world open view board`
- **THEN** no page changes, and the command prints the link with a line saying it was not opened

### Requirement: Open resolves through World

`open` SHALL resolve its id through the service's published World object, its questions and each host's Library. It SHALL accept these kinds, registered in one place beside the search kinds:

- an agent (`--chat`, `--terminal` or `--files`);
- a room;
- a question;
- a Library entry;
- a view.

It SHALL accept World names, `pane:`, `tab:` and `workspace:` IDs, ask IDs, and memory entry and artefact IDs.

#### Scenario: A room opens by its name

- **WHEN** an agent runs `herdr-world open room Lighthouse`, and World knows one room named Lighthouse
- **THEN** the page that saw the owner last opens that room's Inspector

### Requirement: Open refuses what it cannot name

`open` SHALL refuse:

- an unknown id: exit 4;
- an ambiguous id: exit 3, listing its matches;
- an element on an offline host: exit 3.

#### Scenario: An ambiguous or unknown id is refused

- **WHEN** two agents on different hosts are named Juniper and an agent runs `herdr-world open agent Juniper`
- **THEN** the command exits 3, lists both with their `pane:` ID and `--connection`, and opens nothing
- **AND** an id World does not know exits 4

### Requirement: Each view shows an opened element as search does

A page SHALL show an opened element through the path that choosing it in World's search takes, so both land in the same place. A view that can't show the kind SHALL say so.

#### Scenario: A view that cannot show the kind says so

- **WHEN** Spaces receives a question to open
- **THEN** it shows a notice that Spaces has no Needs you, and opens nothing
