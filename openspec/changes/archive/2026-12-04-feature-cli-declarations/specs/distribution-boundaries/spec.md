## ADDED Requirements

### Requirement: Feature-local CLI declarations

World SHALL discover feature CLI commands from feature folders through a committed
generated index in development, tests and source-free compiled executables.
Existing help bytes, ordered command inventories, arguments, output, exit codes,
verb schemas and policies SHALL remain unchanged when adopting the extension slot.

#### Scenario: A feature declares CLI commands

- **WHEN** a feature adds its CLI declarations and regenerates the index
- **THEN** its commands appear in help and completion and its endpoint handlers
  resolve typed feature APIs without editing the shared router or service root
- **AND** duplicate names, unknown ordering anchors and cycles are refused

#### Scenario: An endpoint uses a feature API

- **WHEN** an authenticated CLI request dispatches to a feature handler
- **THEN** the existing verb admission and actor policy run before that handler
- **AND** API lookup and new effects retain the request's live recheck
- **AND** the extension introduces no startup, stop or storage ownership change

#### Scenario: Existing CLI features adopt declarations

- **WHEN** Memory and usage move their CLI implementations into their feature folders
- **THEN** full help, every command's help and ordered client/endpoint inventories
  match the captured baseline, including arguments, streams and exit codes
- **AND** the hand-recorded policy baseline stays byte-identical

### Requirement: Feature-local Town hosts

World SHALL discover Town panel or sign hosts through the existing committed web
feature index. Hosts SHALL display the shared World object without a view-owned
copy, additional source derivation or a write path around World.

#### Scenario: A feature adds a Town panel

- **WHEN** a feature declares a Town host in its own folder and regenerates the index
- **THEN** Town renders that host without a feature-specific edit to TownView or FeatureHosts
- **AND** hosts receive the same World objects, ordered by order then id, without a DOM wrapper

#### Scenario: The Town Master adopts the Town slot

- **WHEN** the existing Town Master figure and greeting panel move into their feature folder
- **THEN** their placement, toggling, shared greeting state and unmount cleanup remain identical
- **AND** canvas draw order and frame budgets remain unchanged and Town goldens have zero changed pixels

#### Scenario: The runtime setup panel adopts the Town slot

- **WHEN** the existing local runtime setup panel moves into its feature folder
- **THEN** its original aggregate-World readiness/error gate and position before the greeting figure are unchanged
- **AND** setup confirmation, greeting hold and error recovery retain their existing behavior

#### Scenario: Combined finish-line feature

- **WHEN** a synthetic feature supplies API, CLI and Town declarations
- **THEN** only generated indexes change outside its feature folders
- **AND** its API and CLI dispatch, Town mount and source-free executable discovery succeed
