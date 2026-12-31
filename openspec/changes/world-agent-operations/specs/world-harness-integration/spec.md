## ADDED Requirements

### Requirement: World skill discovers agent operations first

The installed World skill SHALL say that the World CLI is all an agent needs
to operate an agentic world and to prefer it over runtime CLIs. Its description
SHALL trigger on operating agents, panes, tabs, rooms and runtimes, including
list, inspect, send, wait, start, move, rename, remove, restore and close,
and querying questions and other World facts.

#### Scenario: An agent discovers its operating skill

- **WHEN** any supported harness lists the installed World skill
- **THEN** its description identifies World as the preferred surface for agent
  operations, rather than describing only asks, results and metadata
- **AND** its body teaches the World verb set, snapshot-qualified targets,
  refusals and reading before repeating an uncertain write
- **AND** it teaches `get` for reads, per-thing actions, `agent rm` for the Bin,
  `agent restore` for return and `question answer` under existing authority

#### Scenario: Install or refresh on supported harnesses

- **WHEN** the release installs or updates the World skill
- **THEN** every harness with supported skill installation receives the same
  operation guidance through its existing managed-file lifecycle
- **AND** the skill version increases so an existing managed copy is outdated
- **AND** a harness without installation support retains its explicit reason
- **AND** existing shared-folder ownership and user removal choices are preserved

### Requirement: World help points AI agents to the World skill

Top-level `herdr-world --help` SHALL include an "Are you an AI agent?" pointer
to load the installed `herdr-world` skill or read `herdr-world --skill` before
operating agents. This discovery SHALL work without a running World service or
runtime and SHALL agree with the installed skill's supported command guidance.

#### Scenario: Help with no service available

- **WHEN** an agent runs `herdr-world --help` without a running service
- **THEN** help contains the AI-agent pointer, the World skill name and the
  `--skill` command without trying to start a service or contact a runtime
