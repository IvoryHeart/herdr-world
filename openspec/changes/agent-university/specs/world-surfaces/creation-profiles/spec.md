## MODIFIED Requirements

### Requirement: Agent profiles

The World service SHALL keep agent profiles: a name, an agent kind (the
harness), an optional model, reasoning effort and permission mode, a role,
skills, MCP servers, tools, a starting brief, whether to send the brief once
the agent is ready, an optional home room, an optional terminal colour and a
Town look (skin, hair and its style, outfit, shirt and trouser colours,
accessory).

#### Scenario: Agent profiles acceptance rules

- **WHEN** World configures profiles or prepares, dispatches and completes creation
- **THEN** Profiles SHALL be bounded, validated and revisioned, committed through the
  instance SQLite single writer as specified by Durable World-owned agent profiles
  in [World storage](../../world-storage/spec.md), and shared by every authenticated
  browser of the service. Legacy JSON is an import source, not the live store. A profile SHALL NOT hold credentials: text that looks like a key
  or token SHALL be refused. Skills and MCP servers SHALL be names only. World SHALL seed editable starter profiles (Reviewer,
  Builder, Designer, FirstMate) once; deleting one SHALL NOT bring it back.

  The profile editor SHALL be the Town University's diploma, reachable from the
  University, World settings, the Actions menu, the launcher, Board, Desk and
  an agent's profile link in the Inspector; outside Town it SHALL open as a
  window. The town center SHALL keep New agent but SHALL NOT offer profile
  editing. The editor SHALL show a live preview of the look with Town's sprites
  and the exact launch the profile maps to.

  At launch World SHALL map a profile to its harness's own configuration: for
  Claude Code an inline subagent definition (description, prompt, tools, model,
  skills) selected as the session's agent, and its permission mode; for Codex
  its model, approval policy, sandbox (writable when the tools include Edit or
  Write), reasoning effort and the role as developer instructions; for any
  other kind no model, effort or permission options, with the role sent ahead
  of the first prompt. Skills and MCP servers SHALL be attached only as
  specified by Skills and MCP servers attached per launch, and SHALL NOT be
  named in a first prompt or developer instructions instead. An empty choice
  SHALL leave the harness's default.

  Profile definitions SHALL stay per World. A launched terminal's profile
  assignment SHALL live in Herdr metadata and end with that terminal, as
  specified by Per-terminal settings live with the terminal in the current
  world-surfaces spec. Every World on that Herdr SHALL read the assignment,
  resolving its ID against its own profiles; a missing profile SHALL show
  the recorded name with the default look.

#### Scenario: Edit a starter

- **WHEN** the user changes the Builder starter's model and saves
- **THEN** every browser of the service shows the change and Builder is still marked as a starter

#### Scenario: A credential in a profile

- **WHEN** the user saves a profile whose role contains an API key
- **THEN** the service refuses the profile and nothing is written

#### Scenario: Launch a Codex profile

- **WHEN** the user starts the Reviewer profile (Codex, high effort, read-only tools)
- **THEN** Codex starts with its approval policy, a read-only sandbox, high reasoning effort and the role as developer instructions, and no skill or server name appears in its instructions

#### Scenario: Retire a profile with running agents

- **WHEN** the user removes a profile while two agents launched from it are running
- **THEN** the profile leaves the University and every hiring list, and both agents keep running with what they were launched with

## ADDED Requirements

### Requirement: Harnesses on each host

For each supported harness on each ready host, World SHALL derive its
readiness and state, the models or efforts and permission modes World maps
for it, the skills and MCP servers it can read there, and what it can attach
per launch. World SHALL publish them as that host's harnesses for every view
and the CLI and SHALL NOT mix hosts. The University SHALL show each as a
college.

#### Scenario: Host harnesses acceptance rules

- **WHEN** World derives a host's harnesses
- **THEN** discovery SHALL run on the host, read-only, bounded and cached,
  through the runtimes' own APIs (herdr-core's `file.read`, and
  `machine.exec` with an argv only for what no file holds; on a Herdr TUI
  host, `integration.list` for what is installed and, without herdr-core,
  plain commands per file over its SSH), needing neither Bun nor Node, from
  each harness's own folders, files or list command, and only for
  capabilities the harness can attach. Only a skill's folder name and source,
  and an MCP server's name, transport, scope and state SHALL be published;
  commands, arguments, environment values, headers, URLs and skill contents
  SHALL NOT. A skill in a folder several harnesses read SHALL appear under
  each of them, marked shared. A host that cannot be read SHALL show its last
  result as stale and offer no actions from it. A harness's state (ready,
  logged out, not installed or unknown) SHALL be derived once from its
  readiness and published; every view and the CLI SHALL show that state, and
  its name and colour SHALL come from World's one harness table, never
  derived again in a view. The service, the CLI and their messages SHALL say
  harness; a view SHALL name it from its own mapping of the published
  harness.

#### Scenario: A host with neither Bun nor Node

- **WHEN** a remote host has its runtime and standard tools but neither Bun nor Node
- **THEN** World reads its harnesses' skills and MCP servers and starts a Claude agent with its per-launch file, as on any other host

#### Scenario: A harness file that cannot be read

- **WHEN** a profile names Claude skills and servers and the host's `~/.claude.json` is there but cannot be read
- **THEN** the agent starts without them, with a note that World could not read the host's harness files, and the start is never refused as missing

#### Scenario: Secrets never reach a view

- **WHEN** a Claude MCP server is configured with a token in its environment
- **THEN** the University lists the server's name, transport, scope and state, and the token never reaches a browser, the CLI, the published World object, a store or a log

#### Scenario: Claude servers that cannot be re-declared

- **WHEN** Claude has a plugin MCP server and a claude.ai connector
- **THEN** the harness lists both as not attachable and no profile can name them

### Requirement: Skills and MCP servers attached per launch

For each supported harness World SHALL record whether its skills and its MCP
servers are supported, planned or not built per launch, with the reason. A
profile SHALL name only skills and servers its college supports and that its
harness already has on the host; World SHALL NOT add servers from the
integration vault.

#### Scenario: Attachment acceptance rules

- **WHEN** World launches a profile that names skills or MCP servers
- **THEN** World SHALL resolve the names on the destination host and attach
  them through the harness's own per-launch options, without editing the
  user's or the repository's configuration or replacing the harness's home.
  Where the harness can exclude others, only the named ones SHALL be
  available; where it cannot, the named ones SHALL be loaded and the editor
  SHALL list the others as also on the host. A capability SHALL be marked
  supported only after it is checked with that harness's pinned version. A
  launch whose host lacks a named item, whose named server needs sign-in or
  approval, or whose profile names something its college cannot attach SHALL
  be refused with the names, the host and the next step; World SHALL NOT start
  the agent without them. A host whose harness files cannot be read at all
  (any host, Windows too), including a harness file or skill folder that is
  there but cannot be read, which SHALL never count as absent, SHALL NOT fail
  the start: the agent SHALL start
  without the profile's skills and servers, with a plain note naming what was
  skipped and why, and a start naming none SHALL NOT read them. An MCP server
  definition or secret SHALL travel only between the host and the service's
  memory, reaching the host through core's `terminal.put` or a command's input, and SHALL NOT reach a
  browser, the published World object, a store or a log or be put on a
  command line, and no host path SHALL reach a browser; the path of a per-launch file and a harness's skill folder
  paths MAY appear in the launch command. A launch command longer than the
  terminal's line limit SHALL run from a per-launch file rather than be cut
  short. On a herdr-core host core SHALL keep the per-launch file beside its
  terminal (`terminal.put`) and remove it with the terminal; World SHALL write
  nothing else there. On a Herdr TUI host a per-launch file SHALL be readable
  only by the user in a folder only the user can open, deleted when its
  terminal ends, and swept at service start and host connection. The agent's window and the Inspector SHALL show what it was
  given once the launch receipt is stored; until then they SHALL show the
  current profile marked as possibly changed since the start.

#### Scenario: Only the chosen servers on Claude

- **WHEN** the Builder profile names github and playwright and the host's Claude also has linear
- **THEN** Builder starts with github and playwright and without linear, and the user's Claude configuration files are unchanged

#### Scenario: Claude servers on a herdr-core host

- **WHEN** the Builder profile names github and is hired on a herdr-core host
- **THEN** core keeps Builder's per-launch file beside its terminal and removes it with the terminal, World writes no file there itself, and neither the definition nor the file's content appears on the command line or in the start's message
- **AND WHEN** that host's core has no `terminal.put`, Builder starts without github, and the start says to update hc there

#### Scenario: A missing server

- **WHEN** the Reviewer profile names github and the destination host's Codex has no github server
- **THEN** the launch is refused, naming github and the host, and no agent starts

#### Scenario: Harness files that cannot be read

- **WHEN** the Scout profile names the gamma skill and World cannot read the destination host's harness files
- **THEN** Scout starts without gamma, and the start says "Scout started on <host> without its skills (gamma): World could not read this host's harness files."

#### Scenario: New agent reads no harness files

- **WHEN** the user starts a Pi agent from New agent without a profile
- **THEN** it starts without World reading the host's harness files

#### Scenario: A planned capability

- **WHEN** a profile's harness has MCP attachment marked planned
- **THEN** its editor shows the reason instead of a server list, and no server name is sent to the agent in any form

### Requirement: Copy a skill to another harness

World SHALL offer one **Copy to…** button on each skill in a college's
Library, opening a chooser of every other harness World publishes for that
host. Confirming a choice sends a World command that copies the skill folder
into that harness's user skill folder on the same host. Only a harness
installed there, not reading the same folder and without a skill of that
name SHALL be choosable; every other one SHALL be listed with a short note
saying why not.

#### Scenario: Copy acceptance rules

- **WHEN** World receives a command copying a skill to another harness
- **THEN** World SHALL copy the skill folder as that World command, recorded
  in history as `skill.teach`, and re-read the host. It SHALL NOT overwrite
  an existing skill of that name, SHALL refuse a skill whose folder is or
  holds a symbolic link, and SHALL refuse a harness that is not installed or
  reads the same shared folder. A harness without a user skill folder in the
  registry SHALL refuse it as planned. World SHALL read the skills of every
  harness with a user skill folder in its registry, so a copied skill is
  listed in its Library. Only the signed-in browser user SHALL be able to
  copy, on local and remote hosts alike.

#### Scenario: Copy code-review to Claude

- **WHEN** the user presses Copy to… on code-review in the Codex Library on a host where Claude lacks it, chooses Claude Code and confirms
- **THEN** the folder is copied into Claude's user skill folder, a toast names Claude Code and that folder, and the Claude Library shows code-review after World republishes

#### Scenario: Many harnesses in the chooser

- **WHEN** Claude Code's Library skill review is on a host where Codex, Kimi Code, Grok and Antigravity are installed and none has review
- **THEN** Copy to… lists all four as choices; for a Kimi Code shared skill, Codex is listed with the note that it reads the same shared folder, and cannot be chosen

#### Scenario: The destination already has the skill

- **WHEN** Claude's user skill folder already has a code-review folder
- **THEN** the chooser lists Claude Code with the note that it already has a skill named code-review, and it cannot be chosen, and a command World receives anyway is refused, leaving both folders unchanged

#### Scenario: A linked skill

- **WHEN** a skill's folder is a symbolic link or holds one
- **THEN** World refuses to copy it and copies nothing
