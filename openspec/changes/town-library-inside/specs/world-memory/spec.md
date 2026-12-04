## MODIFIED Requirements

### Requirement: Library in the browser

World SHALL present memory as one Library that opens in place inside Town's
library building (Town Library), from that building and its sign, the town
center ring, Board's hub, an agent window's settings, Settings (and its search
in the command box) and, on its Made by agents board, the "Made" summaries on
Desk, Town and Chat, with the same components for TUI and core connections.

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
- **WHEN** the user opens Memory from the settings of Builder's agent window over Board
- **THEN** World switches to Town, opens the Library on Builder's host and shows what Builder reads

## ADDED Requirements

### Requirement: Agents' reading lists by kind

The memory catalog SHALL give each observed agent with an adapter its counts of
instruction, rule and memory files its harness would load next (at start or
when needed), derived on the service from each source's kind and agents and
each entry's load for that harness, so every view shows the same counts.
Files hidden by another file, empty or refused SHALL be listed with that badge
and SHALL NOT be counted.

#### Scenario: Counts for one agent
- **WHEN** Builder (claude, project world) would load ~/.claude/CLAUDE.md, CLAUDE.md, two user rules, three project rules and four project memory entries
- **THEN** the catalog reports Builder with Instructions 2, Rules 5 and Memory 4, and each count lists exactly those files

#### Scenario: Hidden fallback
- **WHEN** world also has AGENTS.md beside its CLAUDE.md
- **THEN** Builder's Instructions list shows AGENTS.md as hidden by CLAUDE.md and the count stays 2

#### Scenario: A missing source

Each agent's reading list SHALL also name the sources its harness would read
that have no file yet (its missing sources).

- **WHEN** Docs-writer (claude, project docs-site) has no CLAUDE.md or AGENTS.md in its project
- **THEN** its reading list names that instructions source as missing, and the Library offers Create for it

### Requirement: Things to fix

The memory catalog SHALL list, read-only in its reply, the things to fix on
its host, derived on the service from the catalog alone: a project whose live agents read no
instructions, a file hidden by another for a harness, an empty file, and a
file unchanged in 30 days. Each SHALL name its project, source and files, the
agents it affects and their harness, so every view shows the same list. No
new fact SHALL be read from any source to derive it.

#### Scenario: A project with no instructions
- **WHEN** no agent in docs-site has an instructions file to read
- **THEN** the catalog's things to fix name docs-site with no instructions, the agents it affects and the file to create

#### Scenario: An old file
- **WHEN** release.md in web-app's memory has not changed in 40 days
- **THEN** the catalog's things to fix list the files not changed in 30 days, release.md among them

### Requirement: Past readers

The Library SHALL list as Past readers, in the Visitors' book at the end of
its reading room, the Apartments residents of the chosen connected host whose harness has a memory
adapter and that no longer run, newest first, derived on the service. A past reader SHALL NOT contribute sources: choosing
one SHALL show only shelves the catalog already holds for its harness (the
user-scope ones and, while live agents keep its project in the catalog, that
project's).

#### Scenario: A past reader's project is still live
- **WHEN** Porter (claude) has stopped and Builder (claude) still runs in Porter's project
- **THEN** Porter is listed in the Visitors' book, and choosing it stamps its card Past reader and lights the user and project shelves with their Claude load badges, editable as any file

#### Scenario: A past reader's project is gone
- **WHEN** Porter (claude) has stopped and no agent with memory runs in its project
- **THEN** choosing Porter shows only the user shelves, says its project's shelves show again when an agent with memory runs there, and reads nothing from that project

#### Scenario: Unsupported past agent
- **WHEN** a stopped agent's harness has no memory adapter
- **THEN** it is not listed in the Visitors' book
