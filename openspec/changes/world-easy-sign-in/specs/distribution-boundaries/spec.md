## MODIFIED Requirements

### Requirement: Private managed-service access output

Managed-service installation SHALL NOT print the generated login token or
tokenized URLs. It SHALL print World's plain local and available LAN URLs,
how to sign in (`herdr-world open`, `herdr-world pair`) and the recovery-key
file's path, and SHALL say when the service listens on the network.
Service log files SHALL be owner-only before the service starts.
Commands that exist to print a sign-in link (`herdr-world url`,
`herdr-world plugin url`, `herdr-world auth rotate`) are outside this rule.

#### Scenario: Interactive installation

- **WHEN** a person runs `herdr-world service install` with stdout attached to a TTY
- **THEN** generated-token access output includes plain local and available
  LAN URLs, the sign-in commands and the recovery-key file path, without the
  token or a token query parameter

#### Scenario: Non-interactive installation or repair

- **WHEN** service installation, a Homebrew post-install finish or a service
  self-repair runs with stdout not attached to a TTY
- **THEN** generated-token access output is the same as for an interactive
  installation, without the token or a token query parameter

#### Scenario: Service listens on the network

- **WHEN** installation finishes and the service listens on the network
- **THEN** the output says so plainly, says that every device must sign in,
  and says how to keep World on this computer only

#### Scenario: Log creation and repair

- **WHEN** installation or reinstallation prepares service log files (macOS
  launchd, Windows task)
- **THEN** stdout and stderr logs are owner-only (`0600`) before the service
  manager starts the service
- **AND** existing log contents are preserved while their permissions are tightened

#### Scenario: Standalone installer finish

- **WHEN** the standalone installer has installed and started the service
- **THEN** it says "Starting World..." and runs `herdr-world open`, trying
  again for up to 30 seconds while World starts, which opens a signed-in
  browser when a screen is present or prints the address and a 6-digit code
  otherwise; its last lines say how to run `herdr-world open`, and when
  `herdr-world` is not on this terminal's PATH they give the exact
  `export PATH=…` line to paste and the full path to run it now
