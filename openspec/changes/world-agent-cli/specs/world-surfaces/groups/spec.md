## MODIFIED Requirements

### Requirement: Agent relations

World SHALL show terminal relations with their source, currentness and system
of record. Native spawns and manual Teams SHALL stay within one connection.
Verified World agent starts MAY capture a caller-parent on another connection
in the existing spawn store using exact terminal references. These captures
SHALL be display data only, granting no native layout, input or kill authority.

#### Scenario: Agent relations acceptance rules

- **WHEN** World reads, edits or projects Groups
- **THEN** A native spawn is the child pane's Herdr metadata token `spawned_by`
  (the parent pane) or `spawned_by_terminal` (the parent terminal, which wins),
  written by any tool. Herdr is its record while the token lives; World's saved
  claim, recorded only from a live snapshot of that connection's current runtime,
  is the record after the token is cleared. A verified World agent start records
  its caller-parent claim directly in World after launch, including across runtime
  connections. Manual Teams remain joined/left through World and SHALL NOT cross
  connections. Evidence is current only while both terminals are present in current
  snapshots, otherwise stale. A complete current pane list proving either terminal
  closed removes its claim/member. Herdr remains the record for native layout;
  relation display never creates cross-connection native authority.

#### Scenario: An agent spawns another

- **WHEN** a pane carries `spawned_by` naming another pane on its connection
- **THEN** Town walls the two desks in and connects them, Board strings their cards,
  and the child takes its parent's colour

#### Scenario: A verified World caller starts a child on another runtime

- **WHEN** agent start confirms a child on another connection and World captures
  its verified caller's parent terminal reference
- **THEN** Town and Board derive the same parent/child relation from World,
  retaining each endpoint's connection identity and marking unavailable evidence stale

#### Scenario: Group desks by hand

- **WHEN** the user joins one desk to another's team in Town or Board
- **THEN** World saves the group and shows both as one team in every view

#### Scenario: A relation's host is offline

- **WHEN** a connection holding either related terminal is cached after a failure
- **THEN** the relation is kept and shown as stale

#### Scenario: A Team across connections

- **WHEN** a client asks to group terminals of two connections manually
- **THEN** the service refuses and saves nothing

#### Scenario: Herdr restarts

- **WHEN** a complete current snapshot no longer lists a saved claim's terminals
- **THEN** World drops the claim, and a new stamp makes a new one
