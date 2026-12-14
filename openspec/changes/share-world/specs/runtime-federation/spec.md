## ADDED Requirements

### Requirement: A shared container is a host in both Worlds

A host profile MAY carry a share: its share id and this World's role (sharer or recipient). The share SHALL be published with the host's group in `host_grouping` so every view reads it. Two Worlds SHALL match a shared container's runtime by the share's identity, not by the SSH destination each uses. Each World's connection to pair-box SHALL keep its own immutable connection ID and generation and SHALL NOT fall back to another connection.

#### Scenario: Different addresses, one shared host

- **WHEN** Dev A reaches pair-box locally and Dev B reaches it through Dev A's World
- **THEN** both Worlds recognize the same shared runtime by the share's identity, and each keeps its own connection ID and generation

#### Scenario: The host group publishes its share

- **WHEN** World derives the host grouping and a host is a shared container
- **THEN** the host group and its Town building carry the share (share id, this World's role, access mode, engine) under the snapshot's one revision; the owner's own container is `owner`, and the access mode is the one the container was started with, kept in its connection profile and set as its `herdr-world.access` label by the same start

#### Scenario: The share was revoked

- **WHEN** Dev A revoked the share and Dev B's World has learned of it
- **THEN** Dev B's host stays, says that Dev A no longer shares it, opens nothing, and is removed when Dev B leaves the share

#### Scenario: The shared host is offline

- **WHEN** pair-box's placement stops or the sharer's machine sleeps
- **THEN** the shared host is stale and non-actionable in both Worlds, and their other hosts stay live
