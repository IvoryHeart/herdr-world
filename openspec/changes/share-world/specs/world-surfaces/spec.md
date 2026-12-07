## ADDED Requirements

### Requirement: The shared host in Town and the World view

A shared host SHALL appear in both Worlds as its own building in Town and its own island in the World view, marked as shared, with the other person's name, the access mode, each agent's owner, each task's owner and the current driver. In the World view it SHALL be reached by a ferry rather than a bridge. Starting, offline and revoked states SHALL look different. Every mark SHALL come from the published snapshot; no view derives it.

#### Scenario: Dev B's view

- **WHEN** Dev B opens the World view after accepting the share
- **THEN** pair-box is an island reached by a ferry, its characters are tagged Dev A or Dev B, and the same marks appear in Town and in `herdr-world ls`
