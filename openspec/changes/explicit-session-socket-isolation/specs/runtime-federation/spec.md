## ADDED Requirements

### Requirement: Explicit startup session isolation

When `--session` or `HERDR_SESSION` selects a session, World SHALL refuse startup
before runtime acquisition if an effective inherited `HERDR_SOCKET_PATH` or
`HERDR_CLIENT_SOCKET_PATH` differs from that session's resolved endpoint. World
SHALL print one diagnostic naming the conflicting variables and how to clear
them. Explicit socket flags SHALL retain precedence; without an explicit session,
inherited sockets SHALL retain their existing behavior.

#### Scenario: Preview started from a live pane

- **WHEN** World starts with `--session preview-example` and an inherited live control or render socket
- **THEN** it exits with status 2 and a diagnostic, without starting a listener or connecting to either runtime

#### Scenario: Session selected through the environment

- **WHEN** `HERDR_SESSION` selects a synthetic session and an inherited socket points elsewhere
- **THEN** World refuses startup with the same diagnostic and no runtime connection

#### Scenario: Matching inherited endpoints

- **WHEN** an explicit session's inherited sockets match its resolved endpoints or are absent
- **THEN** World accepts those startup settings and selects that session's endpoints

#### Scenario: Deliberate socket override

- **WHEN** an explicit socket flag supersedes an inherited socket
- **THEN** the flag selects that endpoint and the superseded variable does not cause a conflict

#### Scenario: Socket selection without a session

- **WHEN** startup has inherited socket settings and no explicit session
- **THEN** World continues to select the inherited endpoints

### Requirement: Explicit CLI instance selection without service settings

When its service settings file is absent, the agent CLI SHALL refuse before any
World HTTP request unless `HERDR_WORLD_URL` explicitly selects a loopback World.
The diagnostic SHALL name the missing settings and how to select an instance.
An explicit URL SHALL retain existing CLI token lookup. The isolated runtime
kit's exec environment SHALL supply its observed World URL and data folder,
without inheriting a World URL or token.

#### Scenario: Preview CLI has a token but no service settings

- **WHEN** an agent CLI command has no service settings and no explicit World URL, even with a CLI token or a data-folder signing secret
- **THEN** it fails with a diagnostic before sending any World request, and an ask reports confirmed non-recording

#### Scenario: Preview CLI selects its World explicitly

- **WHEN** the CLI has an explicit loopback World URL and an explicit CLI token or that instance's data-folder signing secret
- **THEN** it sends only to that URL even when the service settings file is absent

#### Scenario: Configured service remains selected

- **WHEN** the CLI has an existing service settings file and no explicit World URL
- **THEN** it continues to use the configured service address and existing CLI token lookup

#### Scenario: Runtime kit wrapper selects its own World

- **WHEN** a command runs through the isolated runtime kit's exec wrapper after World startup
- **THEN** its World URL uses the kit's observed port and its data folder supplies the token, regardless of inherited World URL or token variables
