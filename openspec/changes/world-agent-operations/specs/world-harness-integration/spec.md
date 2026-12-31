## ADDED Requirements

### Requirement: World skill discovers agent operations first

The installed World skill SHALL say that the World CLI is all an agent needs
to operate an agentic world and to prefer it over runtime CLIs. Its description
SHALL trigger on operating agents, panes, tabs, rooms and runtimes, including
list, inspect, send, wait, start, move, rename, remove, restore and close,
and querying questions and other World facts with the shared grammar.

#### Scenario: An agent discovers its operating skill

- **WHEN** any supported harness lists the installed World skill
- **THEN** its description identifies World as the preferred surface for agent
  operations, rather than describing only asks, results and metadata
- **AND** its body teaches the World verb set, snapshot-qualified targets,
  refusals and reading before repeating an uncertain write
- **AND** it teaches kind-first `ls`/`show`/property `get` for reads, generic
  `set` for properties, `agent rm`/`restore` and channel-derived answer authority
- **AND** it distinguishes agents from panes and teaches no exec passthrough

#### Scenario: Install or refresh on supported harnesses

- **WHEN** the release installs or updates the World skill
- **THEN** every harness with supported skill installation receives the same
  operation guidance through its existing managed-file lifecycle
- **AND** the skill version increases so an existing managed copy is outdated
- **AND** a harness without installation support retains its explicit reason
- **AND** existing shared-folder ownership and user removal choices are preserved

### Requirement: World help points AI agents to the World skill

Top-level `herdr-world --help` SHALL include an "Are you an AI agent?" pointer
to load the installed `herdr-world` skill or read `herdr-world --skill` before
operating agents. This discovery SHALL work without a running World service or
runtime and SHALL agree with the installed skill's supported command guidance.

#### Scenario: Help with no service available

- **WHEN** an agent runs `herdr-world --help` without a running service
- **THEN** help contains the AI-agent pointer, the World skill name and the
  `--skill` command without trying to start a service or contact a runtime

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
- **AND** it uses channel-derived authority, including the explicit grant that
  any verified agent may Bin any agent without a special role
- **AND** reads use kind-first queries, including questions from their asker;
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
  as the routine interface instead of `rm`, `restore` and kind-first queries
- **THEN** the check fails with the guide location and the replacement command
- **AND** `ls`, `show` and property `get` count as covered only through the common
  query implementation

#### Scenario: A guide teaches superseded properties or identity claims

- **WHEN** a guide uses agent rename, a colour flag, root get, `memory`, `@me`,
  repeated kinds, exec passthrough or a caller-supplied `from` as authority
- **THEN** coverage fails with the guide location and the shared grammar or
  channel authority replacement

## MODIFIED Requirements

### Requirement: World skill for every harness

Every integration SHALL install the World skill as `herdr-world/SKILL.md` in the
harness's user skill folder, with Agent Skills frontmatter, the World marker
lines, and as its body the release's `herdr-world --skill` text, which SHALL
cover runtime-neutral agent/pane operations, questions, work results, task
summaries and provenance through the shared kind-first grammar. Released
spellings SHALL migrate with the breaking grammar release.

#### Scenario: Skill folder support and shared ownership

- **WHEN** World installs or uninstalls a harness skill
- **THEN** A harness without a
  documented user skill folder SHALL report `unsupported` with the reason, and
  install SHALL write nothing for it. Harnesses that share a user skill folder
  SHALL share one file, and uninstalling for one of them SHALL name the others
  that lose it.

#### Scenario: Install the skill for Codex
- **WHEN** the operator runs `herdr-world integration install codex`
- **THEN** `herdr-world/SKILL.md` appears in Codex's user skill folder with the
  release's version, and status for `codex`, `pi` and `kimi` shows that path

#### Scenario: Harness without a skill folder
- **WHEN** the operator installs the integration for a harness whose skill
  folder is not documented
- **THEN** World writes nothing and reports `unsupported` with the reason

#### Scenario: Guide changes
- **WHEN** a release changes the `herdr-world --skill` text
- **THEN** the skill version is higher than the previous release's, and
  installed copies report `outdated`
