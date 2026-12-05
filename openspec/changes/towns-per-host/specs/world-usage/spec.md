## ADDED Requirements

### Requirement: Usage and limits per host without installed programs

Usage, cost and subscription limits SHALL be read, kept and shown per host. No total or shared gauge SHALL combine hosts, because a host may use a different account. Reading them on a host other than World's own SHALL NOT require Bun, Node or Python there. Log files SHALL be listed and read through the host's runtime, as `runtime-federation` requires, from where the last pass stopped, and parsed on World's computer.

An account-limit request that uses a harness's sign-in token SHALL run on that host. The token SHALL reach the request on its standard input, never on a command line, and only the answer SHALL come back. Only where the host can't run the request SHALL World make it from its own computer, holding the token in memory only and never storing, logging or publishing it. A host whose limits can't be read SHALL show them as not read, with the reason, never as zero. Reasons include no way to make the request, a login kept in a locked keychain, or a login kept in a keyring World doesn't read.

World SHALL NOT keep the Claude status-line tap's lasting cache on any host other than its own computer. On its own computer the tap is unchanged.

Where the harness's own answer carries an account identity, World MAY publish it only as an opaque id, never as a name, so that views can note that two hosts share an account.

#### Scenario: A remote host without Bun or Node

- **WHEN** macbook has Claude and Codex logs and file-kept logins, and none of Bun, Node or Python
- **THEN** macbook's usage and limits are read and shown in macbook's town, and no other host's numbers are added to them

#### Scenario: The token never shows in a process list

- **WHEN** World reads Claude's limits on buildbox
- **THEN** the request runs on buildbox with the token on its standard input, and no process argument on buildbox or on World's computer contains the token

#### Scenario: A locked keychain

- **WHEN** macbook keeps Claude's login in its login keychain and the keychain is locked for the SSH session
- **THEN** macbook's Claude limits read "not read: keychain locked", and its usage from logs is still shown

#### Scenario: No tap cache on another host

- **WHEN** World starts Claude agents on buildbox
- **THEN** no status-line tap cache file is created or kept on buildbox

#### Scenario: One account on two hosts

- **WHEN** atlas and macbook each answer with the same account, and World publishes the same opaque id for both
- **THEN** both hosts' limits are still published separately, and the id carries no account name
