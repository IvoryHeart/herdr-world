## ADDED Requirements

### Requirement: Published Desk columns
World SHALL derive Desk's entire column rule on the service from turn metadata, reviewed marks, observations, questions and pins. The web Desk and ls SHALL read its column, reviewed state, order and since time.

#### Scenario: One World in both views
- **WHEN** agents need attention, finish, work, become quiet or are reviewed
- **THEN** web Desk and ls list the same agents in the same columns and order, including pinned quiet agents and reviewed idle stops
- **AND** browser receipt availability does not derive a second column
