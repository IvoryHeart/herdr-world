## ADDED Requirements

### Requirement: Runtime adapters own agent operation translation

World SHALL define agent and pane operations independently of runtime names. Each
runtime integration SHALL implement its own typed operation translation and
declare support. Shared CLI resolution and command admission SHALL use those
declarations, with no raw runtime CLI or arbitrary native RPC escape hatch.

#### Scenario: The same verb reaches different runtimes

- **WHEN** an agent selects a Herdr TUI agent and then a herdr-core agent for
  the same supported World verb
- **THEN** the CLI spelling and World command contract stay the same
- **AND** each runtime's adapter translates the operation only on the selected
  connection and generation

#### Scenario: A runtime lacks an operation

- **WHEN** a selected runtime does not support the requested agent operation
- **THEN** World returns an explicit unsupported result before sending an effect
- **AND** listing capabilities distinguishes unavailable support from stale or
  unknown runtime state
- **AND** World does not choose a different runtime to complete the operation

#### Scenario: Another runtime integration is registered

- **WHEN** another runtime declares support for World agent operations
- **THEN** it can participate through its adapter without adding a runtime name
  to the agent verb grammar or shared routing policy
- **AND** unsupported terminal operations remain explicit for entities without
  terminals, rather than fabricating pane identities

#### Scenario: Harness support is incomplete

- **WHEN** a runtime cannot perform an operation for a harness in World's registry
- **THEN** World reports that harness's operation as planned or unsupported with
  a reason before creating or modifying its agent
- **AND** availability is not inferred from a fixed list of harnesses in CLI code

#### Scenario: Foreign actor or headless source

- **WHEN** a source adapter publishes an agent without a terminal
- **THEN** World uses its source-qualified identity and declared work actions
- **AND** terminal actions do not appear as supported for that agent
- **AND** discovery, help and completion share its published descriptor, including
  property schemas and unavailable-action reasons
