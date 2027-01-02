## ADDED Requirements

### Requirement: Explicit foreground service start

World SHALL support and document `herdr-world service run [environment-file]` as foreground server startup. Omitting the file SHALL retain the inherited environment. Bare `herdr-world` SHALL continue starting the server without new output in this release.

#### Scenario: Foreground startup

- **WHEN** a user runs `service run` with no file
- **THEN** World starts the server using the existing environment and configuration precedence
- **AND** supplying a file retains the existing explicit-file loading behavior

#### Scenario: Generated platform definitions and rollback

- **WHEN** World installs a Unix user service
- **THEN** its definition starts with `service run`, passing an empty compatibility file supported by the previous release
- **AND** systemd's EnvironmentFile or launchd's shell loads the real environment exactly once with unchanged precedence, listen address, port and sign-in settings
- **AND** Windows retains its existing `service run` task arguments
- **AND** replacing the executable with the previous release still starts the server from the new definition

### Requirement: Service start migration on installed updates

Script, global npm, Homebrew and Herdr plugin updates SHALL migrate untouched World-generated service definitions through installation. Migration SHALL preserve environment, credentials and data, leave stopped services stopped and honor service opt-out. Personal or edited definitions SHALL remain unchanged.

#### Scenario: Running managed update

- **WHEN** an update replaces an installed executable whose generated service still uses bare startup
- **THEN** installation rewrites the start to `service run` and the service answers at its existing address with the same sign-in settings
- **AND** restarting the service or user session retains the explicit start

#### Scenario: Stopped service update

- **WHEN** installation updates an inactive generated service
- **THEN** its definition migrates without starting or enabling the service

#### Scenario: Personal service definition

- **WHEN** an update finds an unmarked service or a marked definition with hand edits
- **THEN** it preserves the complete definition
- **AND** `service status`, `service status --json` and `doctor` report whether the definition uses explicit, bare or custom startup
- **AND** old startup diagnostics give the replacement start line without changing the file

#### Scenario: Structured start diagnostics

- **WHEN** a user requests `service status --json`
- **THEN** the result includes installed/active state, definition path, `startMode` (`service-run`, `bare`, `custom` or `missing`), and the recognized start command and migration hint when applicable
