## ADDED Requirements

### Requirement: Share records and harness tokens

World SHALL store its shares and grants (share identity, role, the other person's Tailscale login and node id, scopes, access mode, engine, generation, state, peer port) in two tables of its own store, changed together and only from the revision the change was made from, with no token, key, address or host name in them, and each person's harness tokens in the Vault under a per-harness name, each listed in the storage catalog with its owner, identity and limit. The chosen container engine SHALL be a `settings.json` key changed through `world.command`. Tokens SHALL never leave the service except into a run's environment.

#### Scenario: Revoked share

- **WHEN** a share is revoked
- **THEN** its record stays with state revoked and its history, and no token or copied item is kept in World's stores

#### Scenario: Nothing is trimmed

- **WHEN** shares accumulate over time
- **THEN** every revoked share keeps its row, and World refuses a new share past its limit of active ones rather than removing any

#### Scenario: Two changes at once

- **WHEN** two changes are made from the same revision of a share
- **THEN** one is stored and the other is refused with the share unchanged by it

#### Scenario: A revoked share

- **WHEN** a change would make a revoked share active again, name another person or computer, or lower its generation
- **THEN** World refuses it
