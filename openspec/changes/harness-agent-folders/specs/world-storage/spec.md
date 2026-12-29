## ADDED Requirements

### Requirement: Harness folder retention

Discovery SHALL be generation-bound in memory with eight folders per harness and a 24 hour grace period after use. The local status-line cache SHALL contain one bounded numeric record per folder.

#### Scenario: Harness folder retention

- **WHEN** a custom configuration writes a tap reading
- **THEN** its keyed file SHALL leave the default cache unchanged.
