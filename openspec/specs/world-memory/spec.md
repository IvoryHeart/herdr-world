# World memory

## Purpose
Inspect and explicitly manage harness memory on its owning connection without
persisting its contents in World or inventing proof that a harness loaded it.

## Requirements

### Requirement: One bounded memory model

World SHALL expose sources, Markdown entries, supported harness adapters,
project/agent associations, sizes, modification times, age hints and load evidence
through one model for TUI and core connections.

#### Scenario: One bounded memory model acceptance rules

- **WHEN** World discovers or presents memory sources and their Library readers
- **THEN** Missing sources SHALL be visible;
  unsupported harnesses and incomplete discovery SHALL be explicit in the API.
  Only observed agents with a registered memory adapter SHALL contribute sources;
  empty projects and unsupported harnesses SHALL NOT synthesize sources. New
  adapters SHALL cite maker documentation for their default paths and loading
  semantics. Supported harnesses with missing files SHALL retain missing candidates.

#### Scenario: Shared project memory
- **WHEN** two live agents have the same project memory directory
- **THEN** the source has one identity with both agent associations and its project associations

#### Scenario: Bounded observation
- **WHEN** discovery or search exceeds a count, byte or depth limit
- **THEN** it stops and marks the result truncated without mutating any files

#### Scenario: Documented OpenCode instructions
- **WHEN** a project's observed agent uses OpenCode
- **THEN** its project `AGENTS.md` and owning-host user instructions are described as startup candidates through the same CLI/API model

#### Scenario: No supported reader
- **WHEN** a project has only unsupported harnesses, only shells, or no agents
- **THEN** it contributes no memory sources even when instruction files exist on disk

### Requirement: Files belong to their connection
Every call SHALL require an immutable connection ID and observed generation and
SHALL read fresh topology and files only through that connection's host access.
Retired, disconnected, unknown or unsupported hosts SHALL refuse without fallback.
World SHALL NOT persist memory contents, execute them or follow symlinks.

#### Scenario: Generation changes
- **WHEN** a request uses a retired generation or the generation retires in flight
- **THEN** the request refuses and cannot return a successful read or mutation receipt

### Requirement: Explicit revision-checked management
Browse, literal search and reads SHALL be read-only. Create/update SHALL require
an explicit user action. Update/delete SHALL require a matching revision; create
SHALL require absence. Delete SHALL additionally require confirmation. Mutations
SHALL affect only regular Markdown files in a discovered source, preserve existing
permissions and use atomic file replacement. Conflicts SHALL leave current data
unchanged. An uncertain transport outcome SHALL NOT be retried automatically.

#### Scenario: Concurrent edit
- **WHEN** an external editor changes an entry after World read it
- **THEN** update or deletion with the old revision refuses and preserves the external edit

#### Scenario: Delete without confirmation
- **WHEN** a caller deletes without confirmed=true
- **THEN** admission or the service refuses before filesystem mutation

#### Scenario: Browse-only rule format
- **WHEN** a Cursor or oh-my-pi rule uses `.mdc`
- **THEN** World can list, read and search it with the existing file/byte/connection protections, but refuses management outside the existing `.md` boundary

### Requirement: Shared CLI and API contract
World SHALL expose list/search/read/create/update/delete through authenticated
local CLI and same-origin RPC using the same service and limits. API documentation
SHALL describe each call, data, examples and refusal handling for downstream UI.

#### Scenario: CLI acceptance
- **WHEN** a user explicitly creates, searches, reads, updates and confirms deleting a memory
- **THEN** the owning host's file changes accordingly and stale revisions refuse

### Requirement: Library in the browser

World SHALL present memory as one Library dialog, opened from Town's library
building, the town center ring, Board's hub and an agent's settings, with the
same components for TUI and core connections.

#### Scenario: Library in the browser acceptance rules

- **WHEN** World discovers or presents memory sources and their Library readers
- **THEN** It SHALL show readers (a host, a
  project or an agent, with an agent's candidate load), shelves per source with
  size, age, staleness and sharing, and one open entry read fresh from its host.
  Contents SHALL live only in the dialog; only catalog metadata may be cached, for
  counts. Every call SHALL name the Library's chosen connection and generation.
  The Library's memory (its project and agent choices and memory shelves) and
  its memory counts SHALL appear only where an observed harness has an adapter;
  unsupported harnesses SHALL NOT appear with zero memory counts. A host
  without one SHALL appear (host choice, entry points, Town sign) only while
  agents made something there, showing only that (world-artefacts). Visibility SHALL depend on adapter
  support rather than the presence or count of files. A missing, non-refused
  source within the managed `.md` format SHALL offer explicit creation of its
  first entry. Browse-only rule formats SHALL NOT offer ineffective creation.

#### Scenario: Fresh project memory
- **WHEN** a project's memory folder does not exist yet
- **THEN** its shelf offers to add the first note, and creating it makes the folder

#### Scenario: Unsupported-only host
- **WHEN** a live host has no agent whose harness has a memory adapter
- **THEN** its memory is not read, and it has no Library host choice, Town sign, Town/Board Library entry or Settings Library entry unless agents made something there

#### Scenario: Mixed project readers
- **WHEN** a supported and an unsupported agent share a project
- **THEN** the project and supported agent have Library entries, while the unsupported agent has none and is never presented as zero memories

### Requirement: Library keeps its host and reader
The Library's chosen host SHALL be explicit (the opener's or the user's pick). If its
connection disappears the Library SHALL show that host's memory as unavailable
and SHALL NOT substitute another host or carry its reader over to one, even
when the other host uses the same native agent ID. A host, generation or reader change SHALL retire catalog, search
and entry replies still in flight.

#### Scenario: Named host disconnects
- **WHEN** the Library shows host A's agent and host A disconnects while host B, with the same agent ID, stays
- **THEN** the Library says host A's memory is unavailable, does not read host B, and opens host B only on an explicit choice with all readers

#### Scenario: Search overtaken
- **WHEN** a search is under way and the reader or host changes
- **THEN** its matches never show and Search is available again

### Requirement: Library saves reconcile uncertain outcomes
Library saves SHALL use the revision the draft was started from. After an uncertain
outcome the Library SHALL read the entry again and adopt the new revision only if
the host holds exactly the draft; otherwise the draft SHALL stay on its original
revision, so a further save refuses if anyone else changed the file.

#### Scenario: Uncertain save over an external edit
- **WHEN** a save's outcome is uncertain and another editor changed the file
- **THEN** the draft stays, a second save sends the original revision and refuses, and Load latest shows the external text

### Requirement: Explicit discovery and search limits

Memory discovery SHALL stop at 32 projects, 128 agents, 256 sources, 512 entries,
four directory levels and 256 KiB per file. Literal case-insensitive search SHALL
scan at most 2 MiB and return at most 100 results. Partial results SHALL report
`truncated` and count skipped reads. Every host request SHALL have a 15-second
deadline.

#### Scenario: A host exceeds the scan budget

- **WHEN** discovery or search reaches one of its count, depth, byte or time bounds
- **THEN** it stops with explicit partial/refusal evidence rather than claiming complete coverage

### Requirement: Supported host and file boundary

Memory access SHALL require Python 3 on a Unix host. Windows, symlinks, hardlinks,
special files, binary files, non-UTF-8 data and non-Markdown entries SHALL refuse.
Cursor and oh-my-pi `.mdc` rules SHALL remain readable and searchable under the
same protections, with editing limited to `.md`.

#### Scenario: Browse a rule that cannot be edited

- **WHEN** the user opens a supported `.mdc` rule
- **THEN** read and search work under the ordinary limits and management is refused

### Requirement: CLI mutation intent

CLI writes SHALL require `--user-action`; update and delete SHALL require a current
read revision, and delete SHALL also require `--yes`. A conflict SHALL preserve
the current file. An unknown write outcome SHALL require a fresh read and SHALL
NOT be retried automatically.

#### Scenario: A script omits user intent

- **WHEN** a CLI mutation lacks `--user-action`, or deletion lacks `--yes`
- **THEN** the command refuses without changing a file
