## ADDED Requirements

### Requirement: Harness colleges

For each supported harness on each ready host, World SHALL derive a college:
whether the harness is installed and logged in, its models or efforts and
permission modes, the skills available to it, and the MCP servers it has.

#### Scenario: Harness colleges acceptance rules

- **WHEN** World derives colleges for a host
- **THEN** skills SHALL be discovered as today, and MCP servers through the
  harness's own list command or, failing that, its own configuration files
  in user and repository scope. Only a server's name, scope, transport and
  status SHALL leave the host; commands, arguments, environment values and
  headers SHALL NOT. Discovery SHALL be read-only, bounded and cached; a host
  that cannot be read SHALL show its last result as stale and offer no actions
  from it. Colleges SHALL be published in the World object for every view and
  the CLI, and SHALL NOT mix hosts.

#### Scenario: Secrets stay on the host

- **WHEN** a Claude MCP server is configured with a token in its environment
- **THEN** the college lists the server's name, scope, transport and status, and the token never leaves the host

### Requirement: Teach a skill at another college

The user SHALL be able to copy a skill from one harness's college to another
harness's college on the same host.

#### Scenario: Teach a skill acceptance rules

- **WHEN** the user confirms teaching a skill to another college
- **THEN** World SHALL copy the skill folder into the destination harness's
  user skills folder on that host, through a recorded World command. It SHALL
  NOT overwrite an existing folder of that name or follow links outside the
  source folder. It SHALL refuse with the reason when the destination harness
  has no user skills folder, marking that harness planned for teaching. Only
  the signed-in browser user SHALL be able to teach.

#### Scenario: Teach code-review to Codex

- **WHEN** the user teaches code-review from the Claude college to the Codex college on a host where Codex lacks it
- **THEN** the folder is copied into Codex's user skills folder and the Codex library shows code-review after the next discovery

#### Scenario: The destination already has the skill

- **WHEN** the Codex user skills folder already has a code-review folder
- **THEN** World refuses and leaves both folders unchanged

### Requirement: MCP servers on profiles

A profile SHALL be able to name MCP servers, as it names skills: a bounded
list of server names from its harness's college. Only servers the harness
already has configured or available on the host SHALL be named; World SHALL
NOT add servers from the integration vault to a launch. At launch World SHALL attach
exactly the named skills and servers through the harness's own per-launch
mechanism, without editing the user's harness configuration.

#### Scenario: MCP servers on profiles acceptance rules

- **WHEN** World launches a profile that names skills or MCP servers
- **THEN** World SHALL resolve the names on the destination host. A launch
  whose host lacks a named skill or server, or where a named server needs
  sign-in, SHALL be refused with the missing names, the host and the
  harness's own guidance; World SHALL NOT start the agent without them.
  Credentials SHALL NOT be stored in profiles or put on a command line. A
  per-launch file SHALL be readable only by the user and removed when its
  terminal ends. A harness whose per-launch MCP option is not confirmed
  SHALL be marked planned: its profiles SHALL NOT name servers. Agents
  already running SHALL keep what they were launched with when the profile
  changes. The agent's window and the Inspector SHALL show the profile and
  revision it was launched from, its skills and servers, and anything refused.

#### Scenario: Only the chosen servers

- **WHEN** the Builder profile names github and playwright and the host's Claude also has linear
- **THEN** Builder starts with github and playwright available and linear unavailable, and the user's Claude configuration files are unchanged

#### Scenario: A missing server

- **WHEN** the Reviewer profile names github and the destination host's Codex has no github server
- **THEN** the launch is refused, naming github and the host, and no agent starts

#### Scenario: A harness without a per-launch MCP option

- **WHEN** a profile's harness is marked planned for MCP attachment
- **THEN** its editor shows the harness's servers read-only and offers no server to name

### Requirement: The University is the home for profiles

Profiles SHALL be created, edited, copied and retired in the Town University.
Settings, the launcher and Board SHALL open the same profile editor; the town
center SHALL keep New agent and the Town master but stop offering profile
editing. Hiring from the University, the town center, Board, Spaces and
Actions SHALL use the one shared launch path.

#### Scenario: Retire a profile with running agents

- **WHEN** the user removes a profile while two agents launched from it are running
- **THEN** the profile leaves the University and both agents keep running with what they were launched with
