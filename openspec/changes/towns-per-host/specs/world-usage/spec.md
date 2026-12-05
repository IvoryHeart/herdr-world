## ADDED Requirements

### Requirement: Limits through the host's own World

Where a World also runs on a host and this World can reach it, that host's World SHALL read its own host's usage limits locally and share only the numbers. This World SHALL NOT make an account request for that host, and SHALL publish the numbers under that host only. Elsewhere, limits SHALL be read as `usage-remote-runtime-read` requires.

#### Scenario: The host's own World reads its limits

- **WHEN** a World also runs on macbook and this World can reach it
- **THEN** macbook's World reads macbook's account limits locally, only the numbers reach this World, and they are shown in the Observatory's macbook section only

### Requirement: Opaque account ids

Where a harness's own answer carries an account identity, World MAY publish it only as an opaque id, never as a name, so that views can note that two hosts share an account. It SHALL NOT combine their limits.

#### Scenario: One account on two hosts

- **WHEN** atlas and macbook each answer with the same account, and World publishes the same opaque id for both
- **THEN** both hosts' limits are still published separately, and the id carries no account name
