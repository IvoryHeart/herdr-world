## ADDED Requirements

### Requirement: Harness tokens for shared runs

Each person's harness tokens SHALL be in the Vault under a per-harness name, listed in the storage catalog with its owner, identity and limit. A token SHALL leave the service only in the model calls World makes to its provider; no container and no run is given it. The chosen container engine SHALL be a `settings.json` key changed through `world.command`.

#### Scenario: Revoked share

- **WHEN** a share is revoked
- **THEN** its record stays with state revoked and its history, and no token or copied item is kept in World's stores

### Requirement: Share records

World SHALL store its shares and grants (share identity, role, the other person's Tailscale login and node id, scopes, access mode, engine, generation, state, peer port, the other person as their World names them, and the two public keys of a login) in two tables of its own store, listed in the storage catalog. Both SHALL be changed together and only from the revision the change was made from. They SHALL hold no token, private key, address or host name.

#### Scenario: Nothing is trimmed

- **WHEN** shares accumulate over time
- **THEN** every revoked share keeps its row, and World refuses a new share past its limit of active ones rather than removing any

#### Scenario: Two changes at once

- **WHEN** two changes are made from the same revision of a share
- **THEN** one is stored and the other is refused with the share unchanged by it

#### Scenario: A revoked share

- **WHEN** a change would make a revoked share active again, name another person or computer, or lower its generation, or a change would replace a pinned host key or the accepted World
- **THEN** World refuses it

### Requirement: A shared container's kept workspace

A shared container's workspace volume (the engine's named volume `herdr-world-share-<share-id>`, mounted at `/workspace`) SHALL be listed in the storage catalog as a source of record with its owner, identity and limit, and with how a person disposes of it. Removing the container SHALL keep the volume; World SHALL never trim it and SHALL say that it is kept.

#### Scenario: Removing a container

- **WHEN** a person removes a shared container
- **THEN** its volume, with the tasks and drivers files and every copied item, stays, and the catalog says the person deletes it with the container engine; World has no control that deletes it, and World's published inventory lists the kept volume with the command that removes it

#### Scenario: The host key's own volume

- **WHEN** a shared container is removed and the engine keeps its host-key volume `herdr-world-share-<share-id>.key`
- **THEN** the catalog declares that volume separately from the workspace, World says the key is kept, drops the share's host, lists the volume with its removal command, and the next Start removes it before making a new container
