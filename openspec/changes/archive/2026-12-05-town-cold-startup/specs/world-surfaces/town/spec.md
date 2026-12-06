## ADDED Requirements

### Requirement: Cold Town startup admission

Cold Town SHALL submit its first scene frame before starting automatic background source, Shipyard or full Apartments reads. Hidden workspace content SHALL mount when shown. Regression protection SHALL count pre-frame requests and loaded bytes without asserting elapsed time.

#### Scenario: Cold Town with slow integrations

- **WHEN** a cold browser opens Town while source and repository reads are slow
- **THEN** Town submits its first frame before those reads start and accepts its town-center interaction without waiting for their replies
- **AND** every shared store continues to acquire and publish its normal observations after that frame

#### Scenario: Leave Town before it renders

- **WHEN** a browser chooses another view before Town's first draw or Town cannot initialize its renderer
- **THEN** background acquisition is released and the chosen surface retains its normal reads

#### Scenario: Reveal hidden workspace content

- **WHEN** the user reveals the workspace navigator or opens a terminal or dialog
- **THEN** the existing surface mounts on demand with the same controls and qualified source ownership
