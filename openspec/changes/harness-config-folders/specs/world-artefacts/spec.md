## ADDED Requirements

### Requirement: Harness internal files

World SHALL exclude harness session storage from artefact discovery across configurations.

#### Scenario: Harness internal files with multiple folders

- **WHEN** a transcript under a marked sibling appears in file evidence
- **THEN** the transcript SHALL NOT appear on the shelf.
