## ADDED Requirements

### Requirement: Apartments on the command line

`herdr-world apartments [--search <text>] [--offset <n>] [--json]` SHALL list residents as World's Apartments does, one bounded page at a time, with the published counts. It SHALL be read-only and SHALL leave out closing reports, session IDs and folders.

#### Scenario: Search residents

- **WHEN** the operator searches for a name
- **THEN** the command lists the same residents the Apartments window finds, and says how many there are when they pass one page
