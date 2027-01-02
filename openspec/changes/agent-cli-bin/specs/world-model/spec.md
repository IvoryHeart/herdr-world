## ADDED Requirements

### Requirement: Agent bin commands through World

`herdr-world agent bin TARGET...` and `agent unbin TARGET...` SHALL use the same `world.command` as the web Bin, qualified by connection ID and runtime generation, with each accepted command recorded in history. Unknown agents, stale hosts and changed generations SHALL be refused. Both runtimes and every harness SHALL use their existing admission rules.

#### Scenario: Retire several agents

- **WHEN** a caller names one to 64 pane targets on its connection or `--connection ID`, including two finished agents and an unknown pane
- **THEN** each valid agent enters the existing bin and each accepted command is recorded
- **AND** the CLI prints Done for each held agent and Not done for the unknown pane, and exits 3

#### Scenario: Protect the caller and an unanswered question

- **WHEN** a caller bins its own pane or an agent with an open question
- **THEN** that target is refused unless the caller supplied `--force`
- **AND** other targets are still handled independently
- **AND** force never bypasses identity, generation, pin or runtime close confirmation checks

#### Scenario: Runtime identity changes

- **WHEN** a target host disconnects, changes generation, or the pane closes or moves before admission
- **THEN** World refuses that target and never sends its close on another connection

#### Scenario: Core children require confirmation

- **WHEN** a herdr-core target would also end child terminals not confirmed by the CLI
- **THEN** the CLI reports Not done and directs the caller to the web Bin's existing confirmation
- **AND** `--force` does not bypass that confirmation

### Requirement: One published bin holding

World SHALL publish its existing in-memory bin entries, closing entries, outcomes and bus state as `bin` in `world.snapshot` and `ls --json`. Town, Board and Desk SHALL read that holding through the shared browser replica. Binning SHALL retain the existing Town journey and Apartments retirement; unbin SHALL put a held agent back before its durable close begins. Restart SHALL drop reversible holding without closing agents.

#### Scenario: One snapshot across surfaces

- **WHEN** the CLI bins an agent
- **THEN** one World publication shows it held in Town, Board, Desk, another browser and `ls --json`
- **AND** it uses the same bus journey and Apartments retirement as the web Bin

#### Scenario: Put a rider back

- **WHEN** the CLI unbins a held agent before the close is committed
- **THEN** the same agent leaves the holding in every view, with history recording the command
- **AND** no terminal closes

#### Scenario: Closing has begun

- **WHEN** unbin names an agent whose durable close already began
- **THEN** World refuses it without affecting another agent

#### Scenario: Structured CLI output

- **WHEN** the caller supplies `--json`
- **THEN** the result lists each target's Done/Not done outcome and refusal reason as structured fields
