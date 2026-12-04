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
- **AND** every reading for that host and harness observed before that answer,
  from any source, SHALL be stale with that reason until a newer observation
  arrives

#### Scenario: Needs a sign-in is a published flag

- **WHEN** the usage read reports a host's limit for any harness
- **THEN** the limit SHALL carry `needs_sign_in`, true exactly when that
  harness's login on that host must sign in again and the reading is stale or
  missing because of it
- **AND** Town, Board and the CLI SHALL decide "needs a sign-in" from that flag
  alone, never from the words of `reason`

#### Scenario: A failed refresh keeps old account numbers stale

- **WHEN** an account read succeeded and a later account read for the same
  host and harness fails (a refused rate, the network, or the host read)
- **THEN** the kept account numbers SHALL be reported stale until a newer
  observation from any source supersedes them

#### Scenario: A login World does not read is not a sign-out

- **WHEN** the harness keeps its login where World does not read it (Codex set
  to its system keyring or to memory only)
- **THEN** World SHALL NOT read that store or claim the harness is signed out
- **AND** the limit SHALL carry a fixed reason, and be `unsupported` when no
  other source has a reading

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
