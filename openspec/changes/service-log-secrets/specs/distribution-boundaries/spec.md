## ADDED Requirements

### Requirement: Private managed-service access output

Managed-service installation SHALL print the generated login token and
tokenized URLs only when stdout is an interactive terminal. Service log files
SHALL be owner-only before the service starts. Commands that exist to print a
sign-in link (`herdr-world url`, `herdr-world plugin url`, `herdr-world auth
rotate`) are outside this rule.

#### Scenario: Interactive installation

- **WHEN** a person runs `herdr-world service install` with stdout attached to a TTY
- **THEN** generated-token access output includes the login token, token-file path
  and tokenized local and available LAN URLs

#### Scenario: Non-interactive installation or repair

- **WHEN** service installation, a Homebrew post-install finish or a service
  self-repair runs with stdout not attached to a TTY
- **THEN** generated-token access output includes the token-file path, plain
  local and available LAN URLs and how to get a sign-in link, without the token
  or a token query parameter

#### Scenario: Log creation and repair

- **WHEN** installation or reinstallation prepares service log files (macOS
  launchd, Windows task)
- **THEN** stdout and stderr logs are owner-only (`0600`) before the service
  manager starts the service
- **AND** existing log contents are preserved while their permissions are tightened
