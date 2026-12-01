## MODIFIED Requirements

### Requirement: Library in the browser

World SHALL present memory as one Library that opens in place inside Town's
library building (Town Library), from that building and its sign, the town
center ring, Board's hub, an agent's settings, the Inspector's Memory link,
Settings and the command box, with the same components for TUI and core
connections.

#### Scenario: Library in the browser acceptance rules

- **WHEN** World discovers or presents memory sources and their Library readers
- **THEN** It SHALL show readers (a host, a
  project or an agent, with an agent's candidate load), shelves per source with
  size, age, staleness and sharing, and one open entry read fresh from its host.
  Contents SHALL live only in the open Library; only catalog metadata may be
  cached, for counts. Every call SHALL name the Library's chosen connection and
  generation. The Library's memory (its project and agent choices and memory
  shelves) and its memory counts SHALL appear only where an observed harness has
  an adapter; unsupported harnesses SHALL NOT appear with zero memory counts. A
  host without one SHALL appear (host choice, entry points, Town sign) only
  while agents made something there, showing only that (world-artefacts).
  Visibility SHALL depend on adapter support rather than the presence or count
  of files. A missing, non-refused source within the managed `.md` format SHALL
  offer explicit creation of its first entry. Browse-only rule formats SHALL NOT
  offer ineffective creation. Entry points outside Town SHALL switch to Town and
  open the Library at their host and reader.

#### Scenario: Fresh project memory
- **WHEN** a project's memory folder does not exist yet
- **THEN** its shelf offers to add the first note, and creating it makes the folder

#### Scenario: Unsupported-only host
- **WHEN** a live host has no agent whose harness has a memory adapter
- **THEN** its memory is not read, and it has no Library host choice, Town sign, Town/Board Library entry or Settings Library entry unless agents made something there

#### Scenario: Mixed project readers
- **WHEN** a supported and an unsupported agent share a project
- **THEN** the project and supported agent have Library entries, while the unsupported agent has none and is never presented as zero memories

#### Scenario: Open an agent's memory from its settings
- **WHEN** the user opens Memory from Builder's settings on Board
- **THEN** World switches to Town, opens the Library on Builder's host and shows what Builder reads

## ADDED Requirements

### Requirement: Agents' reading lists by kind

The memory catalog SHALL give each observed agent with an adapter its counts of
instruction, rule and memory files it would load next (at start or when
needed), derived on the service from sources, agent associations and
per-harness load, so every view shows the same counts.

#### Scenario: Counts for one agent
- **WHEN** Builder (claude, project world) would load ~/.claude/CLAUDE.md, CLAUDE.md, AGENTS.md, two user rules, three project rules and four memory entries
- **THEN** the catalog reports Builder with Instructions 3, Rules 5 and Memory 4, and each count lists exactly those files

#### Scenario: Hidden and refused files
- **WHEN** a file is hidden by another file or refused
- **THEN** it is listed with that badge and is not counted as loaded

### Requirement: Past readers

The Library SHALL list as Past readers the agents that no longer run on the
chosen host and whose harness has a memory adapter, taken from Apartments
residents, newest first. A past agent's own notes SHALL be discovered with the
same adapters and limits, only while its host is connected.

#### Scenario: A past agent's notes
- **WHEN** Porter (claude) has stopped and its agent-memory folder still exists on a connected host
- **THEN** Porter is listed under Past readers and its notes appear dimmed on Agents' own notes, editable as any note

#### Scenario: Unsupported past agent
- **WHEN** a stopped agent's harness has no memory adapter
- **THEN** it is not listed under Past readers
