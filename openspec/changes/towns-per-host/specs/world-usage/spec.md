## ADDED Requirements

### Requirement: Usage and limits per host

Usage, cost and subscription limits SHALL be read, kept and shown per host. No total or shared gauge SHALL combine hosts, because a host may use a different account.

#### Scenario: A remote host without Bun or Node

- **WHEN** macbook has Claude and Codex logs and file-kept logins, and none of Bun, Node or Python
- **THEN** macbook's usage and limits are read and shown in macbook's town, and no other host's numbers are added to them

### Requirement: Usage read without installed programs

Reading usage on a host other than World's own SHALL NOT require Bun, Node or Python there. Log files SHALL be listed and read through the host's runtime, as `runtime-federation` requires, from where the last pass stopped, and SHALL be parsed on World's computer.

#### Scenario: Reading from the last position

- **WHEN** buildbox's Codex log has grown since World's last pass
- **THEN** World reads only the new lines, through buildbox's runtime, and parses them on its own computer

### Requirement: Account limits read on their host

Where a World also runs on that host, that World SHALL read its host's limits locally and share only the numbers. Otherwise the account request SHALL run on that host with the token on standard input, never on a command line. Only where the host can't run it SHALL World make it, with the token in memory only. Unread limits SHALL show as not read with the reason (no way to make the request, a locked keychain, an unread keyring), never as zero.

#### Scenario: The token never shows in a process list

- **WHEN** World reads Claude's limits on buildbox
- **THEN** the request runs on buildbox with the token on its standard input, and no process argument on buildbox or on World's computer contains the token

#### Scenario: A locked keychain

- **WHEN** macbook keeps Claude's login in its login keychain and the keychain is locked for the SSH session
- **THEN** macbook's Claude limits read "not read: keychain locked", and its usage from logs is still shown

### Requirement: No status-line tap cache on other hosts

World SHALL NOT keep the Claude status-line tap's lasting cache on any host other than its own computer. On its own computer the tap is unchanged.

#### Scenario: No tap cache on another host

- **WHEN** World starts Claude agents on buildbox
- **THEN** no status-line tap cache file is created or kept on buildbox

### Requirement: Opaque account ids

Where a harness's own answer carries an account identity, World MAY publish it only as an opaque id, never as a name, so that views can note that two hosts share an account. It SHALL NOT combine their limits.

#### Scenario: One account on two hosts

- **WHEN** atlas and macbook each answer with the same account, and World publishes the same opaque id for both
- **THEN** both hosts' limits are still published separately, and the id carries no account name
