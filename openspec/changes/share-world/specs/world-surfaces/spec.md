## ADDED Requirements

### Requirement: The shared host in Town and the World view

A shared host SHALL appear in both Worlds as its own building in Town and its own island in the World view, marked as shared, with the other person's name, the access mode, each agent's owner, each task's owner and the current driver. In the World view it SHALL be reached by a ferry rather than a bridge. Starting, offline and revoked states SHALL look different. Every mark SHALL come from the published snapshot; no view derives it.

#### Scenario: Dev B's view

- **WHEN** Dev B opens the World view after accepting the share
- **THEN** pair-box is an island reached by a ferry, its characters are tagged Dev A or Dev B, and the same marks appear in Town and in `herdr-world ls`

#### Scenario: The owner's own shared container

- **WHEN** Dev A has started pair-box in the `shared-account` mode on their own computer
- **THEN** World publishes one share on pair-box's host group (its share id, `owner` as this World's role, its access mode and engine), and the Hosts list, navigator, Desk, Board, Town and `herdr-world ls` each show "Shared" with the mode, derived by none of them
- **AND** the mark's tooltip says "trusted teammates only" for `shared-account`, and no other host carries a share

#### Scenario: A malformed share is not shown

- **WHEN** a published share names a role or access mode World does not know
- **THEN** the replica drops that share and keeps the host, and no view shows a mark for it
