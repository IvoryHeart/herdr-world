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
