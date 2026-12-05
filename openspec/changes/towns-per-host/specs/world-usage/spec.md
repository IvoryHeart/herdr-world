## ADDED Requirements

### Requirement: Usage and limits per host without installed programs

Usage, cost and subscription limits SHALL be read, kept and shown per host. No total or shared gauge SHALL combine hosts, because a host may use a different account. Reading them on a host other than World's own SHALL NOT require Bun, Node or Python there. Log files SHALL be listed and read through the host's runtime (D3 of `towns-per-host`), from where the last pass stopped, and parsed on World's computer. An account-limit request that uses a harness's sign-in token SHALL run on that host, with only the limit numbers returned. A host that lacks what that request needs SHALL show its limits as not read, with the reason, never as zero. World SHALL NOT keep the Claude status-line tap's lasting cache on a host other than its own. Where the harness's own answer carries an account identity, World MAY publish it only as an opaque id, so views can note that two hosts share an account.

#### Scenario: A remote host without Bun or Node

- **WHEN** macbook has Claude and Codex logs and logins, and none of Bun, Node or Python
- **THEN** macbook's usage and limits are read and shown in macbook's town, and no other host's numbers are added to them

#### Scenario: Limits that can't be read

- **WHEN** a host has no way to make the account request
- **THEN** that host's limits read "not read on this host" with the reason, and its usage from logs is still shown
