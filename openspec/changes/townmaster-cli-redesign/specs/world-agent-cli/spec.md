## ADDED Requirements

### Requirement: Runtime-neutral agent discovery and targeting

World SHALL expose `runtime ls` and `agent ls` under the existing discovery
visibility policy. It SHALL report connection identity, runtime kind, state,
version when known and supported operations, and return a canonical #1647
agent URI as the default target for each identified agent in human and JSON
output. A `--connection` filter SHALL select its exact immutable ID.

#### Scenario: Partial census across runtimes

- **WHEN** a verified caller lists agents across local and linked runtimes and one connection cannot be observed
- **THEN** World SHALL return the available census, identify incomplete coverage and mark any cached rows stale and non-actionable

#### Scenario: Short target collides or cannot be verified

- **WHEN** a caller submits a bare name or address that matches several actionable agents, or cannot be checked across actionable connections
- **THEN** World SHALL refuse with canonical candidates for ambiguity or an incomplete-inventory reason, without choosing a route

#### Scenario: Agent moves after resolution

- **WHEN** a new call names the URI of an agent with a committed new placement while an older call still holds its previous binding
- **THEN** World SHALL resolve the new call to the current binding and SHALL NOT rebind the older call

### Requirement: Verified agent inspection and steering

World SHALL require verified caller authority for agent read, wait, send
and start, with separate owner authorization for owner commands. World SHALL
apply the same rules to verified agents whether or not they hold the Town
master seat, subject to destination and route policy. It SHALL use typed
runtime operations fenced by connection, generation and occupant where
applicable, plus #1647's relay fences on linked routes.

#### Scenario: Screen read and event wait

- **WHEN** an authorized caller reads an actionable target or waits for runtime-backed readiness, settled state, exact idle or done, or literal new output
- **THEN** World SHALL return bounded visible screen text for a read, or wait on native events until match, timeout or retirement, releasing wait resources on completion

#### Scenario: Blocked or self send

- **WHEN** a verified caller tries to send to a blocked target or their own terminal
- **THEN** World SHALL refuse before the native send and identify the reason

#### Scenario: Bound route disappears

- **WHEN** a linked agent's recorded steering route retires while direct observation remains available
- **THEN** World SHALL refuse further dispatch and SHALL NOT use direct observation as another write or wait route

#### Scenario: Native send may have happened

- **WHEN** a native send can have taken effect but its reply is lost or no longer authoritative
- **THEN** World SHALL record an uncertain outcome in the existing attempt history and SHALL NOT replay the send

### Requirement: One agent launch through World

The CLI and World views SHALL use the same launcher and runtime admission.
CLI launches SHALL accept a qualified room with optional `--cwd` or a `--connection`
with exactly one of `--project` and `--cwd`, and a harness or saved profile plus a task.
World SHALL verify the selected runtime's support before creating a desk,
record the attempt before possible effects and return the child URI on
confirmed launch, without waiting for readiness or task progress.

#### Scenario: Verified linked delegation

- **WHEN** a verified agent starts a child on a permitted linked connection and the caller has the required native parent reach
- **THEN** World SHALL launch once with the task in the harness arguments, bind the child's URI, and project the verified caller-parent relation from the World source

#### Scenario: Destination disallows linked delegation

- **WHEN** the destination forbids the caller's remote start or the caller cannot be the required native parent
- **THEN** World SHALL refuse before creating a child and SHALL NOT substitute World's line terminal

#### Scenario: Launch reply lost

- **WHEN** World cannot confirm whether a launch took effect
- **THEN** it SHALL report uncertainty without relaunching, and a linked launch SHALL reconcile only on a uniquely observed matching launch identity

### Requirement: Verified child report to its parent

World SHALL offer a typed parent-report operation for an agent-started
child. World SHALL select the verified native parent from the recorded
launch and use the existing bound runtime routes. A remote report SHALL
require authenticated evidence from the currently bound reporting process.

#### Scenario: Report verified on linked route

- **WHEN** a linked child submits a report with verified launch, process and route evidence and the recorded parent is still an actionable recipient
- **THEN** World SHALL record the report once, attempt one typed delivery, and distinguish runtime acceptance from uncertain or refused delivery

#### Scenario: Report or parent cannot be verified

- **WHEN** a remote signal lacks authenticated report evidence, the route retires, or the recorded parent binding is no longer valid before dispatch
- **THEN** World SHALL refuse with the reason and SHALL NOT deliver the report through another route or to another occupant
