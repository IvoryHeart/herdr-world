## MODIFIED Requirements

### Requirement: Chat source links use the admitted Inspector worktree

In Town, Board, Desk and Spaces, local source references in an agent
conversation SHALL open in the file viewer of that Inspector's room at the
referenced line or Markdown heading, and the Inspector SHALL keep Chat shown.

#### Scenario: Chat source links use the admitted Inspector worktree acceptance rules

- **WHEN** World presents Chat or prepares conversation input
- **THEN** Supported references SHALL
  include absolute paths with an optional line number, root-level filenames,
  complete inline-code paths (including spaces) and Markdown file links. Escaped
  filename delimiters SHALL remain filename content; version-number prose SHALL
  NOT become automatic source links. Automatic basename recognition SHALL require
  both a known source/document format and a filename context (inline code, a line
  location or a standard document name). A code command or list of references
  SHALL retain individual source-path links and line locations rather than become
  one combined filename. Automatic recognition of a spaced inline-code filename
  SHALL require a qualified path prefix; explicit Markdown links SHALL remain
  available for ambiguous names or unrecognized automatic formats. Relative references SHALL resolve from the working folder recorded for that
  message in its harness transcript, including the turn context or recorded native
  session folder when the message has no folder field. The recorded folder SHALL
  identify the exact path on the originating host even when the selected agent
  worktree differs. Unknown message folders SHALL make relative links explicitly
  unavailable; current pane folders and later turns SHALL NOT supply a fallback. HTTP and HTTPS links SHALL remain web links. Inspectors without an
  admitted agent-worktree integration, including Spaces, SHALL retain ordinary
  Markdown navigation and SHALL NOT offer a nonfunctional worktree chooser.

  Source navigation SHALL preserve the originating connection, runtime generation,
  pane/session and the shared Files/Changes worktree binding. Relative references
  SHALL NOT use a workspace default or infer another checkout. References resolved
  from native message folders and explicit absolute references SHALL retain the
  originating host's existing Files read authority. Opening a recorded path SHALL
  NOT change the selected worktree; Files SHALL identify the actual file location.
  Source navigation SHALL NOT change another Inspector or accept
  a delayed result from a replaced binding. Missing or stale
  bindings and unresolved local paths SHALL show an explicit unavailable or
  choose-worktree state, without browser navigation to a local-path URL.

#### Scenario: Open a source reference on desktop or phone

- **WHEN** a user activates a local source link with a line in Chat
- **THEN** the file viewer beside that Inspector shows the file at that line
  using its admitted agent worktree, including when opening the same file at
  another line, and the Inspector keeps Chat shown

#### Scenario: Source link cannot use its originating worktree

- **WHEN** the binding is stale or belongs to another host, generation or session,
  or the message folder or file location cannot be resolved
- **THEN** no fallback file read or browser navigation occurs, and the Inspector
  offers an explicit unavailable notice or worktree choice

#### Scenario: Refresh equivalent evidence while a source read is pending

- **WHEN** opening Files refreshes worktree evidence with identical connection,
  runtime, subject, revision, candidate and root values before the read completes
- **THEN** the successful read still reveals its requested line, genuine binding
  replacements continue to retire old work, and notices follow their binding

#### Scenario: Code lists and executable-led commands preserve source items

- **WHEN** inline code contains comma/semicolon-separated references, mixed
  qualified paths and basenames, or a command led by an executable directly in
  `bin`, `sbin` or `.bin` at any relative or absolute installation prefix, or in
  virtualenv `Scripts`
- **THEN** each source item retains its own file link and line location, including
  lists without spaces after commas; a single qualified filename containing
  spaces or a literal comma remains whole when it is unambiguous; spaced names
  directly in these executable directories remain available as explicit Markdown links

#### Scenario: Older messages survive folder changes and history paging

- **WHEN** an agent starts in one folder, writes a relative source reference in
  another, then changes folder again and the older message is loaded
- **THEN** the reference retains its own recorded folder and location in Desk
  Chat, Town and Board message consumers, even with a different worktree selected;
  an unknown folder produces an unavailable notice without a fallback read

#### Scenario: Native session folders supply missing message folders

- **WHEN** a Pi, OMP, Grok or Antigravity message has a relative source reference
  without its own folder, and its native session records a working folder
- **THEN** all message consumers resolve the reference from that recorded session
  folder on the originating host; missing or invalid native folder evidence
  remains unavailable, including Kimi records without a native working folder

#### Scenario: Older recorded folder differs from the current worktree

- **WHEN** an older message records a folder outside the currently selected
  worktree and its relative source link is activated
- **THEN** the exact recorded host path opens in the same Inspector without a
  worktree chooser; the selected worktree and qualified host binding stay intact,
  and the file preview identifies the actual repository or worktree

#### Scenario: A worktree choice cannot supply a missing message folder

- **WHEN** a relative link has no usable native message folder
- **THEN** Chat explains the missing folder and offers no worktree chooser for
  that failure; changing the selected worktree cannot invent message evidence
