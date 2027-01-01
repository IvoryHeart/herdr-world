## MODIFIED Requirements

### Requirement: Private managed-service access output

Managed-service installation SHALL NOT print the generated login token or
tokenized URLs. It SHALL print World's plain local and available LAN URLs,
how to sign in (`herdr-world open`, `herdr-world pair`) and the recovery-key
file's path. Service log files SHALL be owner-only before the service starts.
Commands that exist to print a sign-in link (`herdr-world url`,
`herdr-world plugin url`, `herdr-world auth rotate`) are outside this rule.

#### Scenario: Interactive installation

- **WHEN** a person runs `herdr-world service install` with stdout attached to a TTY
- **THEN** generated-token access output includes plain local and available LAN
  URLs, the sign-in commands and where the recovery key is kept, without the
  token or a token query parameter

#### Scenario: Non-interactive installation or repair

- **WHEN** service installation, a Homebrew post-install finish or a service
  self-repair runs with stdout not attached to a TTY
- **THEN** the access output is the same as with a terminal, without the token
  or a token query parameter

#### Scenario: Log creation and repair

- **WHEN** installation or reinstallation prepares service log files (macOS
  launchd, Windows task)
- **THEN** stdout and stderr logs are owner-only (`0600`) before the service
  manager starts the service
- **AND** existing log contents are preserved while their permissions are tightened

#### Scenario: Standalone installer finish

- **WHEN** the standalone installer has installed and started the service
- **THEN** it runs `herdr-world open`, which opens a signed-in browser when a
  screen is present or prints the address and a 6-digit code otherwise
