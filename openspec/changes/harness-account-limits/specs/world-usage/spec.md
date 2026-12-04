## ADDED Requirements

### Requirement: Subscription limits through the harness's own login

The usage read SHALL also observe a harness's subscription limits through the
login that harness already holds on the host, with the same account request the
harness makes for its own usage view, for Claude and Codex. The reading SHALL
be one more limit source for that host and harness, ordered with the others by
observation time.

#### Scenario: An account read keeps numbers only

- **WHEN** World reads a harness's limits through its login on a local or SSH host
- **THEN** the host program SHALL return only each window's length, percent
  used and reset time with the observation time and source
- **AND** the credential SHALL be read in memory for that one request on that
  host, sent only to the harness's own endpoint and dropped; World SHALL NOT
  store, cache, log, copy or send a credential, token, cookie, account ID, plan
  name, email or raw provider response, nor put a credential on a command line
  or in an environment variable

#### Scenario: The harness's login stays the harness's

- **WHEN** a login has expired or the endpoint refuses it
- **THEN** World SHALL NOT write the harness's login or settings files or
  refresh or rotate its token
- **AND** the harness's limit SHALL say it needs a sign-in, never zero or full

#### Scenario: A bounded schedule

- **WHEN** usage reads keep asking for a host's limits
- **THEN** World SHALL read each harness's account at most once every five
  minutes per host after a reading, and at most once every fifteen minutes
  after an answer without one, and only while a usage read asks

#### Scenario: Newest reading wins

- **WHEN** an account reading and a status-line or session-log observation
  exist for the same host and harness
- **THEN** the newer observation SHALL be reported with its source, and every
  view and the CLI SHALL show it through the same usage read
