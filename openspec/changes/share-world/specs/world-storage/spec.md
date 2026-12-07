## ADDED Requirements

### Requirement: Share records and harness tokens

World SHALL store its shares and grants (share id, role, other person, scopes, access mode, placement, engine, generation, state) in its own store, and each person's harness tokens in the Vault under a per-harness name, each listed in the storage catalog with its owner, identity and limit. The chosen container engine SHALL be a `settings.json` key changed through `world.command`. Tokens SHALL never leave the service except into a run's environment.

#### Scenario: Revoked share

- **WHEN** a share is revoked
- **THEN** its record stays with state revoked and its history, and no token or copied item is kept in World's stores
