## ADDED Requirements

### Requirement: Asks without a Herdr connection

When no Herdr connection can show an alert (a herdr-core only setup), the ask
command SHALL record the question, show it in Needs you, report that no alert
was available, succeed and, with `--wait`, wait for the answer. Herdr reporting
that no client saw an alert SHALL still exit `not_delivered`.

#### Scenario: A core-only agent asks and waits

- **WHEN** an agent on a herdr-core host runs `herdr-world ask --wait` and World has no Herdr connection
- **THEN** the question appears in Needs you and the command waits for its answer
