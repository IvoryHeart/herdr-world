## ADDED Requirements

### Requirement: Private managed-service access output

Managed-service installation SHALL print the generated login token and tokenized
URLs only when stdout is an interactive terminal. Service log files SHALL be
created owner-only before the service starts.

#### Scenario: Interactive installation

- **WHEN** a person runs `herdr-world service install` with stdout attached to a TTY
- **THEN** generated-token access output includes the login token, token-file path
  and tokenized local and available LAN URLs

#### Scenario: Non-interactive installation or repair

- **WHEN** service installation or self-repair runs with stdout not attached to a TTY
- **THEN** generated-token access output includes the token-file path and plain
  local and available LAN URLs without the token or a token query parameter

#### Scenario: Log creation and repair

- **WHEN** installation or reinstallation prepares macOS service log files
- **THEN** stdout and stderr logs have mode `0600` before launchd bootstrap
- **AND** existing log contents are preserved while their permissions are tightened
