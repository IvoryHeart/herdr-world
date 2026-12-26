## ADDED Requirements

### Requirement: Login secrets stay out of logs

World SHALL NOT write a login token, token URL or configured password to
output that is not a terminal.

#### Scenario: Service install without a terminal

- **WHEN** `herdr-world service install` runs with output that is not a
  terminal (a service manager, Homebrew or a service self-repair)
- **THEN** it SHALL print the token file's path and the plain URLs, and SHALL
  NOT print the login token or a URL carrying it

#### Scenario: Service install in a terminal

- **WHEN** a person runs `herdr-world service install` in a terminal
- **THEN** it SHALL print the login token and the URLs that sign in with it

#### Scenario: Service log files

- **WHEN** `herdr-world service install` writes a service definition that names
  log files
- **THEN** those files SHALL be readable and writable by their owner only,
  including files left by an older install, and their contents SHALL be kept
