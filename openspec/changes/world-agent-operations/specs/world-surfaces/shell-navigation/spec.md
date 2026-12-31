## ADDED Requirements

### Requirement: Palette and CLI share World commands

World's Cmd+K palette SHALL accept the CLI's kind-first grammar without the
program name. Both clients SHALL submit the same command text to one World
service parser and execution call. The palette SHALL NOT implement a second
parser, target resolver or mutation path.

#### Scenario: Run the same command in either client

- **WHEN** a caller enters `agent ls`, `agent show builder` or `question answer`
  with its arguments in Cmd+K or after `herdr-world` in the terminal
- **THEN** the service parses and executes the same grammar and returns the
  same selected World facts or qualified command outcome
- **AND** mutations use `world.command`, history and source observation rules
- **AND** typing or completing a command causes no mutation

### Requirement: Help and completion come from World

Command completion and connected CLI help SHALL use World's published kinds,
verbs, property schemas, capabilities and names. Unavailable operations SHALL
carry reasons. Offline top-level help SHALL retain the AI-agent skill pointer
without inventing live capabilities or starting a service.

#### Scenario: World publishes another kind or action

- **WHEN** a new kind, property or action appears in World's catalog
- **THEN** both palette completion and CLI help reflect that same declaration
- **AND** no separate client command inventory is needed

### Requirement: Command results open as World things

World command results SHALL include structured list/entity/file/text results,
qualified references and revision, with plain text available. The palette SHALL
show clickable lists, open selected World things and use the file viewer for
files, without keeping another copy of World facts.

#### Scenario: Inspect an agent or file from the palette

- **WHEN** the owner executes `agent show builder` or inspects a published file
- **THEN** the palette opens the qualified agent or file in its World viewer
- **AND** a list result lets the owner click an item to open it
- **AND** stale references revalidate rather than opening a reused entity
- **AND** plain text remains available

### Requirement: Palette authority and search keep their context

Palette commands SHALL use the signed-in owner device's authority. Terminal
commands SHALL retain their verified-agent or unverified channel identity and
require device approval for owner-only actions. Text not starting with a
published kind SHALL remain search; malformed known-kind commands SHALL report
command errors instead of becoming search or native effects.

#### Scenario: Answer as owner from the palette

- **WHEN** the signed-in owner executes `question answer q-example TEXT`
- **THEN** the owner action uses that device's authority directly
- **AND** a terminal invocation cannot acquire that authority from command text

#### Scenario: Search or invalid command

- **WHEN** input does not start with a published kind
- **THEN** existing World search and result navigation remain available
- **AND** `agent INVALID` instead reports the shared grammar error with no effect
