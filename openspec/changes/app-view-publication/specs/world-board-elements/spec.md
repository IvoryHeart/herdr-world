## ADDED Requirements

### Requirement: Shared element definitions and Board read
One data-only definition per kind SHALL live in shared/elements with source, identity, fields and actions, replacing Board's registry. board show SHALL read the published Board without mutation.

#### Scenario: Read a populated Board
- **WHEN** board show --json completes
- **THEN** it returns positions, folds, notes, strings, drawings, placed elements and zones under the published Board revision
- **AND** reading does not fetch element sources or perform agent actions
