## ADDED Requirements

### Requirement: Town master and FirstMate operate through World

The Town master and FirstMate operational guides SHALL teach World verbs for
all agent operations. A runtime CLI SHALL appear as an operational fallback
only for a specific missing World capability, accompanied by a tracking issue
and reason. A role or installed skill SHALL NOT confer extra command authority.

#### Scenario: Routine agent coordination

- **WHEN** an agent follows the Town master or FirstMate guide to list, read,
  send, wait, start, move, rename, remove, restore or close an agent
- **THEN** it uses `herdr-world` on snapshot-qualified targets without selecting
  a native runtime CLI
- **AND** it retains the existing owner, role and destructive-action restrictions
- **AND** reads use the common `get` path, including questions from their asker;
  soft removal uses `agent rm` and `agent restore`

#### Scenario: A temporary missing World operation

- **WHEN** a guide must describe a runtime CLI operation World cannot perform yet
- **THEN** it names that exact operation as a fallback and links its gap issue
- **AND** the exception does not authorize runtime CLIs for operations World
  already supports

### Requirement: Agent guide operation coverage is checked

A repository test SHALL enumerate every agent operation used by the Town master
and FirstMate guides and check that each has a World CLI implementation or a
recorded gap issue. The check SHALL fail on an unrecorded runtime CLI fallback,
an undocumented guide operation or a claimed World verb with no implementation.

#### Scenario: A guide introduces a native close command

- **WHEN** a guide adds a native tab, pane or terminal close operation without
  a matching recorded gap
- **THEN** the coverage check fails and names the guide and operation
- **AND** an unrelated gap issue does not satisfy it

#### Scenario: The operation inventory drifts

- **WHEN** a guide adds a new agent operation without a checked World verb or
  operation-specific gap, or an advertised World verb loses its handler
- **THEN** the coverage check fails
- **AND** tests prove failure by introducing an unrecorded fallback and a
  missing World handler as negative controls

#### Scenario: A guide teaches the superseded CLI shape

- **WHEN** a guide teaches `agent bin`, `agent unbin` or a separate `agent read`
  as the routine interface instead of `rm`, `restore` and the query path
- **THEN** the check fails with the guide location and the replacement command
- **AND** `ls` and `show` conveniences count as covered only through the common
  query implementation
