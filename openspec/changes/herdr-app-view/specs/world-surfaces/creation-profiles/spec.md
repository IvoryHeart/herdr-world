## ADDED Requirements

### Requirement: Saved agents on the command line

`herdr-world profiles [--json]` SHALL list the saved agents with the name, look, harness and options World publishes. It SHALL be read-only and SHALL leave out their role and instructions.

#### Scenario: List saved agents

- **WHEN** the operator runs `herdr-world profiles --json`
- **THEN** every saved agent is listed without its role or instructions, and nothing starts
