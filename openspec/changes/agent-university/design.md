## Context

Profiles today (`shared/agentProfile.ts`, stored as JSON bodies in
`agent_profiles`) hold a harness, model, effort, permission, role, skills, tools,
brief and look. `launchPlan()` maps them at start: an inline Claude Code
subagent definition (its `skills` field loads the named skills), Codex options
with the role as developer instructions, and for any other kind no options.
Codex and other kinds only get the sentence "Use these skills when they apply"
in text. Skills are discovered per host as one flat list
(`server/src/agent/skills.ts` scans `.agents/skills`, `.claude/skills`,
`~/.agents/skills`, `~/.claude/skills`, `~/.codex/skills`). MCP servers are not
modelled. Profile editing lives in Settings, the Actions menu, the launcher,
Board and the town center's menu.

Screens in `screens/` show the intended look and flow with sample data. The art
is placeholder in today's Town style (see Art below). Their source,
[`docs/design/town-university/prototype.html`](../../../docs/design/town-university/prototype.html),
is a clickable mock: one self-contained file with no network requests. Where it
and this design differ, the design wins.

| Screen | What it shows |
|---|---|
| `1-placement.svg` | The civic row in tiles, wide and narrow Town, and what moves |
| `2-hiring-hall.webp` | The Hiring hall: agents, name tags with **Hire**, the hire card |
| `3-colleges.webp` | The colleges (now opened by **Set up agents**): one floor per harness, with installed, logged-out and not-installed floors (placeholder: a not-installed harness now has no floor, only an Other harnesses entry) |
| `4-college-floor.webp` | A college floor: Library, Laboratory and Lecture hall |
| `4b-planned-floor.webp` | A floor with MCP planned and no model mapping (omp), above a not-installed floor (placeholder: now the Other harnesses band) and below a logged-out one |
| `5-diploma.webp` | A profile as a diploma, docked beside its college |
| `6-hire-refused.webp` | A hire refused before it starts, with the next steps |
| `7-phone-hall.webp` | Phone layout |

## Goals / Non-Goals

**Goals:** one place in Town to hire, create, edit, copy and retire profiles;
show what each harness can be given on each host; attach only what a harness can
attach natively, per launch, never as text in a prompt; one launch path.

**Non-goals:** building it in this step; data changes before the World storage
design settles; a skills or MCP marketplace or registry browsing; new
harnesses.

## Decisions

### D1. The University opens in place, in two levels

Pressing the University or its sign does not open a place window. Town's camera
settles on the building at hall level and its front wall fades to show the
Hiring hall. The building does not grow at this level.

**Set up agents** (phone: **Set up**; the hall's primary action, a filled
button above the lift, or pressing the upper building) grows the building
upward: one floor per installed harness slides out from behind the hall, top
floor first, under the rising roof and clock tower. Back, Escape and the
location path (Town › University › Set up agents › Claude Code › Laboratory)
step out one level at a time, and Close (×) at
the end of the path leaves it at once. Zooming or panning never closes it nor
steps it out (#1665, replacing the zoom-out fold): the camera moves freely
while the place stays open. The rest of Town stays visible and
dimmed.

Why: hiring is frequent and configuring is rare, so hiring takes the fewest
presses and the least motion (decided 2026-11-29, replacing the place-window
proposals of #1422). It opens in place, not in the place window frame of
`town-place-windows`.

The mechanics are not the University's own. This change adds **Places that
open in place** to the Town spec: the front wall fades, the first level does
not grow, a second level grows upward, the rest of Town dims, Back, Escape and
the location path step out one level at a time, and every action has a
focusable control. The Library, Observatory, Post office, Apartments,
Warehouse and Shipyard designs of 2026-11-30 can reference it rather than
restate it. For the University the first level is the Hiring hall and the
second the colleges.

### D2. Placement in the civic row

The post office, the town center, the library and the observatory form one
civic row on the first street (`townPostLot.ts`, `townLibraryLot.ts`,
`townObservatoryLot.ts`). The University stands **between the town center and
the library** (`screens/1-placement.svg`):

- Lot: 2 tiles of lawn after the center's east wing, then 16 tiles wide; 7 rows
  of building and 4 rows of forecourt, its gate on the first street's pavement
  as the center's and library's doors are. The clock tower rises 5 rows above
  the building, into the town's top margin; the margin grows by those rows
  only where it is shorter, which moves nothing.
- What moves: the library and the observatory stand 18 tiles further right
  (`TOWN_UNIVERSITY_ROOM`, 2 + 16). The town grows by 18 columns to hold them,
  as `townLots.ts` already grows for the library and observatory. Rooms, roads,
  the post office, the center and bus stops stay where they are.
- Narrow (phone or portrait) Town: the same order in the civic row right of
  the column, above the side roads, as `town-phone-civic-buildings` requires
  for every civic building; reached by panning right from the home view, its
  sign readable and at least 44 CSS pixels at home zoom, overlapping nothing.
- When open, the floors grow above the building into the sky above the town;
  the camera may go there while the University is open.

### D3. The Hiring hall shows only agents

The ground floor is one plain hall. Each saved profile stands there in its Town
look, drawn as the close-up agent of `town-closeup-agents` at Town's size (about
a quarter of the hall's height, as `screens/2-hiring-hall.webp` stands them), on
a light in its harness colour. Each name
tag is a button: name, `harness · model`, **Hire**. Pressing the tag or the
agent opens a hire card under the hall floor: first assignment, room, **Hire and
start in <room>**, and **Change this agent in <harness>**.
Profiles are in profile order; more than fit one row page with arrows at the
row's ends. A dashed **+ New agent** spot ends the row; it asks for the harness
and opens a new diploma in that college.

- **Before hiring:** the tag shows a warning instead of the model, and **Hire**
  reads **Can't hire**, when World already knows the start would be refused on
  the chosen host (harness not installed or logged out, or a named skill or
  server missing there).
- **Refused:** the hire card shows the reason and the matching next steps:
  **Log in** (the existing login guidance), **Open the college**, **Edit
  agent**. Nothing leaves the hall (`screens/6-hire-refused.webp`).
- **No profiles:** the hall shows only **+ New agent** and the line "No saved
  agents yet".
- **At the 64-profile limit:** **+ New agent** and **Enrol** stay where they
  are and say "64 of 64 saved agents. Remove one from its diploma to add
  another".
- **Hired:** after the launcher confirms the start, Town shows the agent, cap
  on, walk from its spot to the doors, cross the forecourt, throw the cap at the
  gate and walk to its room, at the size it stood in the hall. This replaces
  Town's existing arrival for University starts only; reduced motion follows
  D10.
- **Hired from a college floor** (a diploma's **Graduate and start**): the
  agent rides the lift down and steps out straight to the doors along the
  hall's front edge, without crossing the hall among its agents, who keep
  their size. From the doors it follows the same walk-out.

### D4. A college per supported harness, per host

Each harness in `server/src/agent/chat-harnesses.ts` (claude, codex, kimi, grok,
pi, omp, muse, agy) is one floor for the University's host: the destination host
chosen in the hire card, defaulting to the town's current host. Colleges never
mix hosts. A floor shows its readiness (from the existing readiness probe) and
its capabilities (D6):

- **Installed and logged in:** Library (skills) and Laboratory (MCP
  servers), where the college's skills and servers are managed: each lists
  what the harness has on this host and where each is defined (skill source;
  server scope, transport and state), and per student whether that agent
  gets it. A toggle saves that student's profile through World's profile
  write path; the next start attaches only what is on (D5, D6). World never
  edits the harness's own files here. Then the Lecture hall (models or efforts and permission modes, if World maps any, and
  that harness's profiles as students). **Enrol** is never hidden and never
  moves: it stands at the lectern, the same spot on every floor, wide and on
  a phone. The six seats hold students only; once they are full the Lecture
  hall's card lists every student.
- **Logged out:** the floor is shown with its doors locked and **Log in**.
- **Not installed:** no floor. One **Other harnesses** band below the floors
  lists each with how to install it, from World's harness table: a command to
  copy, its install page, or its documentation. World never runs an
  installer. With every harness installed the band does not appear.
- **Unknown or stale** (probe failed, Windows host, host unreachable): the floor
  shows its last result marked stale and offers no actions.
- **A capability that is planned or not built** (D6): that room is greyed with
  the reason, and the diploma hides that section.

A harness with no model, effort or permission mapping in `launchPlan()` (all but
claude and codex today) has a blackboard reading "Uses <harness>'s own model and
settings", and its diplomas show no rank: the title is "<Name>, <field>" rather
than "Doctor of <field>".

### D5. Where skills and MCP servers come from, per harness

Discovery runs on the host, read-only, bounded and cached, and only for
capabilities marked supported in D6. It goes through the runtimes' own APIs,
never a script World ships, so a host needs neither Bun nor Node, and World
parses everything in the service:

- **herdr-core host:** core's `file.read` reads each harness file, and
  core keeps a launch's per-launch file beside its terminal with
  `terminal.put` (D7), through that core connection and generation. `machine.exec` runs an argv (never a shell line) only for
  what no file holds: an environment value (`printenv HOME`), the system name
  (`uname -s`), a skill folder's listing (`find`) and `codex mcp list --json`.
- **Herdr TUI host:** `integration.list` says which harnesses are installed
  (login state stays the readiness probe's); it is asked only while a browser
  is connected, so a new generation's read with no browser (which sweeps
  per-launch files) calls no runtime and keeps the probe's answer. Herdr has no file API, so where
  World also has a ready herdr-core connection to the same host (the same SSH
  destination, or both on this computer) it reads through that core
  connection's own current lease; otherwise one plain command per file or
  listing (`head -c`, `find`, `printenv`, `uname`, every argument quoted) over
  the connection's SSH, or `sh` on this computer.

A file that is absent is left out; one that is there but cannot be read (no
permission, a folder, too large), or a skill folder that cannot be listed,
fails the whole read rather than pass for absent, and a launch then starts
without its attachments, with a note (D7). Only these fields are published: a skill's folder
name and its source (repository, user, shared, plugin, built in); an MCP
server's name, transport, scope (user, local, project, plugin, connector) and
state. Never a command, argument, environment value, header, URL or a skill's
contents; a definition read for a launch stays in the service's memory for
that launch (D7) and is never published, stored or logged.

| Harness | Skill folders read | MCP servers read from |
|---|---|---|
| `claude` | `<room>/.claude/skills`, `$CLAUDE_CONFIG_DIR` or `~/.claude/skills`, plugin skills [C1] | `~/.claude.json` (user and local scopes) and `<room>/.mcp.json` (project), read through the host's runtime; plugin servers and claude.ai connectors are listed as not attachable. Never `claude mcp list`, which starts servers to check them [C2] |
| `codex` | `.agents/skills` from the room up to the repository root, `<repo>/.codex/skills`, `~/.agents/skills`, `$CODEX_HOME/skills` [X1] | `codex mcp list --json`, which starts no stdio server [X2] |
| `pi` | `.pi/skills` and `.agents/skills` up to the repository root, `~/.pi/agent/skills`, `~/.agents/skills` [P1] | none (planned) |
| `omp` | `omp skill list --json` [O1] | none (planned) |
| `kimi`, `grok`, `muse`, `agy` | none (planned or not built) | none |

A skill in a shared folder (`.agents/skills`, `~/.agents/skills`) appears in
every college that reads that folder, marked "shared". `discoverSkills` becomes
a per-harness reader; the flat list goes.

MCP states shown in the Laboratory: enabled, disabled, needs approval (Claude
project servers not yet approved, from `~/.claude.json`), needs sign-in (Codex
remote servers), not attachable (Claude plugin servers and connectors).

### D6. What each harness can attach, per launch

States, defined once in shared data beside `HARNESS_SPECS`:

- **Supported:** a documented per-launch option attaches the profile's set
  without editing the user's or repository's configuration or replacing the
  harness's home (which would replace its login). Step 2 builds it only after
  checking it with that harness's pinned version in isolation; a failed check
  makes it planned.
- **Planned:** a mechanism exists but cannot give an exact or preloaded set,
  rests on undocumented behaviour, or World has no launch mapping yet.
- **Not built:** no per-launch mechanism; only editing configuration files or
  replacing the harness's home.

A profile can name only what its college supports. Planned and not-built
capabilities are never half-attached: World never writes skill or server names
into a first prompt or developer instructions instead. The sentence "Use these
skills when they apply" in `launchPlan()` is removed for every harness. A profile
that still names something its college cannot attach is refused at hire with
the reason and **Edit agent**.

| Harness | Skills | MCP servers | Registry (harness's own) |
|---|---|---|---|
| `claude` | **Supported, loaded at start:** the inline subagent definition's `skills` field loads the named skills; Claude can still find the user's other skills, which the diploma lists as "also on this host" [C1] | **Supported, only these:** `--mcp-config <file> --strict-mcp-config` (D7) [C2] | **Not built:** plugin marketplaces (`claude plugin`) exist [C3]; World shows the command as text |
| `codex` | **Supported, only these:** `-c skills.config=[{name=…,enabled=false},…]` for every other discovered skill [X1] | **Supported, only these:** `-c mcp_servers.<name>.enabled=true/false`, plus `required=true` for the named ones [X2] | **Not built:** `codex plugin marketplace` exists [X3] |
| `pi` | **Supported, only these:** `--no-skills --skill <path>…` [P1] | **Planned:** none in Pi 0.87; Pi 1.x needs an extension World would ship [P2] | **Not built:** `pi install` packages [P3] |
| `omp` | **Supported, only these:** `--skills <name,…>` [O1] | **Planned:** a `--config` overlay with `enabledServers` is undocumented in combination with imported servers [O2] | **Not built:** `omp plugin` [O3] |
| `kimi` | **Planned:** `--skills-dir` replaces only user and project folders; built-in and plugin skills still load [K1] | **Not built:** only `KIMI_CODE_HOME`, a new home and login [K2] | **Not built:** `/plugins` [K3] |
| `grok` | **Planned:** `--plugin-dir` only adds; disabled skills have no per-launch override [G1] | **Not built:** only `GROK_HOME` [G2] | **Not built:** `grok plugin marketplace` [G1] |
| `muse` | **Not built:** no flag; `--agents` definitions have no skills field [M1] | **Not built:** `settings.json` only [M2] | None documented [M1] |
| `agy` | **Not built:** skills run only as `/<name>` in a session [A1] | **Not built:** global or workspace `mcp_config.json` only [A2] | **Not built:** `/plugin` [A3] |

Pi and omp gain a skills-only launch mapping in step 2. Every planned or not
built cell is its own follow-up. No registry is browsed or installed from
(out of scope, #1418).

Checked on a development host on 2026-11-29: `herdr-world integration status`
lists each harness's user skill folder from World's integration registry
(claude `~/.claude/skills`; codex, pi and kimi share `~/.agents/skills`; agy
`~/.gemini/config/skills`; grok `~/.grok/skills`; omp "no documented skill
folder"; muse is not in the registry), and Herdr's harness list matches the
eight colleges. Harness sources were read on 2026-11-26 for #1418; they are
listed under Sources.

### D7. Claude MCP servers: a per-launch file built on the host

Claude's `--strict-mcp-config` uses only the servers in `--mcp-config`, so the
file must hold the chosen servers' full definitions, including any inline
secrets. World therefore:

- reads Claude's own files from the host (D5) and takes the named
  definitions in the service's memory; definitions never reach a browser,
  the published World object, a store, a log or a command line;
- **on a herdr-core host** (towns-per-host D4), hands them to core with
  `terminal.put`, which keeps the file in the terminal's own folder and
  removes it with the terminal, so World writes nothing there itself. Core
  keeps a file only for a live terminal, so the launch starts first, waiting
  without echo for one line; World then types the file's path, which stands
  in for the placeholder in Claude's `--mcp-config`. If core cannot keep the
  file or take the path, World ends the terminal and the launch fails with
  the reason; a core without `terminal.put` starts the agent without its
  servers, with a note to update hc there;
- **on a Herdr TUI host,** writes them through `dd`'s standard input to a
  new file in `~/.cache/herdr-world/launch/` (folder mode 0700, file mode
  0600) with a random name, deletes it when its terminal ends, and at service
  start and on each host connection deletes its own files whose terminal no
  longer exists;
- uses a file because Herdr TUI types the argv into a shell, whose line limit
  inline JSON exceeds.

The same limit applies to any long launch. Codex's `-c skills.config=[…]`
lists every *other* skill discovered on the host (D6), and Pi's `--skill
<path>…` one path per named skill; on a host with many skills either line can
pass the limit. World measures the launch command before starting it. Past the
limit it writes the command to a per-launch script in the same folder, with the
same modes, deletion and sweep, and the typed line only runs that script, so no
option is cut short or dropped. The script holds option names and paths, never
a definition or secret. If the script cannot be written, the launch is refused
with the reason and the host, and no agent starts. Codex 0.172.0 has no
option to read `-c` overrides from a file (`codex --help`), so a script is the
only way that keeps Codex's home and configuration untouched.

Plugin servers and claude.ai connectors cannot be re-declared this way: they
are listed as not attachable, and a strict launch does not have them.

Codex needs no file (D6). If step 2's check shows that `--agent` honours a
definition's list of already-configured server names together with
`--strict-mcp-config`, World passes names instead and no copy is made.

### D8. One launch path, every entry point

The Hiring hall, the town center's **New agent**, Board, Spaces, Desk and the
Actions menu all call `launcher.start` with the profile. The profile editor
(the diploma) is reachable from the University, Settings, the Actions menu, the
launcher, Board, Desk and the Inspector's profile link
(`web/src/world/AgentProfileLink.tsx`); from outside Town it opens as a window,
from Town it opens the University. The town center keeps **New agent** and the
Town master and stops offering profile editing. The CLI reads each host's
harnesses with `herdr-world harnesses` (task 2.9) and edits profiles once
`agent-profiles` task 3.1 lands. This replaces #1063's planned Profiles
settings page as the main home.

A start never fails because the host's harness files cannot be read (any
host, Windows too): the agent starts without the profile's skills and
servers, and the start's outcome carries a plain note naming what was skipped
and why ("Scout started on <host> without its skills (gamma): World could not
read this host's harness files."), which the browser shows. A start whose
profile names no skill or server (the ordinary **New agent**) never reads
them. A named item the host lacks, or one that needs sign-in or approval, is
still refused before start (D6).

### D9. Profile lifecycle

- **Create:** **+ New agent** in the hall, or **Enrol** in a Lecture hall.
- **Edit:** the diploma. Saves through World's profile write path and reaches
  every view.
- **Copy:** **Duplicate** on the diploma.
- **Retire:** **Remove** on the diploma, confirmed in place. Running agents
  keep running with what they were launched with. Starters, once removed, stay
  removed.

### D10. Phone, reduced motion and accessibility

- **Phone:** the hall fills the width; name tags show the name and **Hire**;
  cards are bottom sheets and move the hall above them; college plaques sit on
  each floor's front edge.
- **Reduced motion:** the building opens and grows without animation, and a
  hired agent appears at its desk with a still highlight. This covers the
  canvas, not only CSS.
- **Keyboard and screen readers:** every canvas action has a focusable DOM
  control with an accessible name, pinned over its object: the sign; each
  agent's name tag, **+ New agent** and **Set up agents** in the hall; each
  floor's plaque and Other harnesses; in a floor, each skill, server, seat and the lift. Tab order:
  hall (tags left to right, **+ New agent**, **Set up agents**), then
  floors from the hall upward, each floor's rooms left to right. Enter
  activates; Escape steps out one level.

### D11. One World object

The University is a view. A host's harnesses, skills and MCP servers are
harness-file facts (the "Harness settings, status line, skills, memory files" row of
`openspec/specs/world-model/sources.md`, which step 2 extends with MCP servers); the
service derives them per host and publishes them in `world.snapshot` for every
view and the CLI as `harnesses`. "College" is the University's own name for
a published harness: the service, the CLI and their messages say harness, and
the view maps World's harness to its college. Profiles are World-owned and change through World's profile
write path (`world-one-object` step 12). The open level, camera, open card and
hire-card drafts are per-browser presentation.

### D12. Copy a skill to another harness

Revised 2026-12-05: the Library manages a college's skills and servers per
agent (D4), and each skill in it has one **Copy to…** button (never
"Teach", never one button per harness). It opens a chooser listing every
other harness World publishes for that host, by its harness name: each one
World would copy the skill to (installed, so its published state is ready or
logged out; not reading the same folder; no skill of that name) can be
chosen, and every other one carries a short note saying why not (not
installed, reads the same shared folder, already has a skill of that name,
or copying planned). Choosing one and confirming sends the command; a toast
names the harness and folder it went to, and World re-reads the host so the
next snapshot lists it in that harness's Library. World reads every harness
with a user skill folder in its table (D6) on each host, so whatever the
chooser offers is listed after the copy. Nothing in the Library names a
harness itself: the list and names come from World's published harnesses
and its harness table.
On a remote host the copy runs through that host's runtime API (herdr-core's
file and argv calls, or the Herdr TUI host's own commands over SSH), with the
same rules. A skill whose folder is a symbolic link or holds one is refused
whole, so World never follows a link out of the folder.

Decided 2026-11-29 (#1522). A book offered **Teach at <college>** for each other
college on the same host that does not already read the skill. Teaching copies
the skill folder into the destination harness's user skill folder from World's
integration registry (`herdr-world integration status`, D6): `~/.claude/skills`
for claude, `~/.agents/skills` for codex, pi and kimi (shared, so teaching
between those three is never offered), `~/.gemini/config/skills` for agy,
`~/.grok/skills` for grok. omp (no documented skill folder) and muse (not in
the registry) are shown as planned for teaching, with that reason. After a confirmation naming the
source and destination, the copy is a World command: it never overwrites an
existing folder, copies no symbolic link (a link in the skill folder is
left out, so nothing outside it is followed), and is
recorded in `ledger_changes` as a `skill.teach` entry. Only the signed-in
browser user can teach. The copy runs as argv steps through the host's
runtime as in D5 (`cp -RP` into a temporary folder, its links removed, then
`mv`), never a script.

### D13. Rendering and art

Floors, the tower and the hall are pre-rendered layers, redrawn only when their
facts change; agents and lights are drawn each frame. Labels and controls are
DOM elements pinned to world positions, created only for the open level. Text
uses Town's bundled fonts (Pixelify Sans, JetBrains Mono) with local fallbacks.

**Art:** the screens and the prototype are placeholder art in today's Town
style; their hall agents are today's Town sprites enlarged, which is only a
stand-in. The inside (hall, floors, agents) follows the style guide's "Town art
at every zoom" (`docs/design/style-guide.md`, #1534): drawn for each zoom,
never as enlarged Town pixels, with agents as the close-up agent of
`town-closeup-agents`. The exterior in the civic row stays in today's Town
style, as every building's exterior does; final exterior art follows #1117's
decision for all Town buildings. The University counts against Town's frame
budget and the web asset budget.

### Presses compared with today

Today's counts are from #1422's assessment of the current flows.

| Task | Today | University |
|---|---|---|
| Hire from a profile, room known | 3 | 3: University, name tag, **Hire and start** |
| Hire into another room, or with a task | 4 + typing | 4 + typing |
| Edit one field of a profile | 4–5 | 3: University, name tag, **Change this agent** |
| Attach a skill or MCP server | 6 | 4: as Edit, then the item |
| Create a profile | 4 | 3: University, **+ New agent**, harness |
| See what a harness offers | not possible | 3: University, **Set up agents**, the floor |

## Storage

No change in this step. For the World storage design:

| Record | Change | Why |
|---|---|---|
| `agent_profiles` body | adds `mcp_servers: string[]`, at most 32 names matching `[A-Za-z0-9][A-Za-z0-9_-]{0,63}` (safe TOML keys); `skills` keeps its shape | the body is validated JSON; the table, its 64-profile limit and its identity stay |
| launch receipt (new, needs approval) | per launched terminal: profile ID and name, harness, model, effort, permission, and the skill and server names given or refused; bounded, removed with its terminal | the existing assignment holds only `profile_id` and `profile_name`, the profile store's revision is one counter for all profiles, and old bodies are not kept, so nothing today records what an agent was given |
| `ledger_changes` | a `skill.teach` entry per teach (D12) | existing store and bound |
| each host's harnesses (the University's colleges) | none stored | read from each host; in-memory cache only |

Until the launch receipt exists, an agent's window and the Inspector show the
profile it was started from as it is now, with "This profile may have changed
since this agent started".

## Security

- MCP servers and skills run code. Only the signed-in browser user can attach
  them to a profile, teach a skill or hire. Agents cannot change profiles until
  the profile CLI (`agent-profiles` task 3.1) exists, and then only through
  Needs you.
- Profiles hold names only; key-like text is refused, as today. A profile names
  only servers its harness already has; World never adds servers from the
  integration vault (decided 2026-11-29: some servers suit only one harness).
- MCP server definitions and their secrets travel only between the host and
  the service's memory: read from the harness's own files for one launch and
  handed to the host through core's `terminal.put` or a command's standard
  input (D7). None reaches a
  browser, the published World object, a store, a log or a command line. Host
  paths never reach a browser.
  The per-launch file's path (D7) and Pi's skill folder paths (D6) may appear
  in the launch command; neither holds a definition or a secret.
- The Claude per-launch file (D7) holds copies of the chosen definitions,
  including inline secrets, on the host only: on a herdr-core host in the
  terminal's own folder, removed by core with the terminal; on a Herdr TUI
  host mode 0600 in a 0700 folder, deleted with its terminal, and swept at
  service start and host connection.
- An agent's window and the Inspector show what it was given (see Storage).

## Risks / Trade-offs

- **Claude skills are not exclusive** without dropping the user's settings;
  accepted, with "also on this host" on the diploma.
- **Most colleges attach little at first.** That is the harnesses' own launch
  options as of 2026-11-26; each planned cell is a follow-up.
- **A copied secret on the host** (D7) for a terminal's life; owner-only and
  swept. Step 2's check may remove the copy.
- **Opening in place, not in a place window.** Back, Escape, the location path
  and keyboard controls keep it navigable, as Places that open in place
  requires.

## Sources

Read on 2026-11-26 for #1418 (documentation, or `--help` on a development host):

- C1 https://code.claude.com/docs/en/sub-agents, https://code.claude.com/docs/en/skills
- C2 https://code.claude.com/docs/en/mcp; `claude --help` 2.1.332 (`--mcp-config`, `--strict-mcp-config`)
- C3 https://code.claude.com/docs/en/plugin-marketplaces
- X1 https://learn.chatgpt.com/docs/build-skills; Codex 0.172.0 `codex-rs/config/src/skills_config.rs`, `codex-rs/ext/skills/src/host_roots.rs`
- X2 https://learn.chatgpt.com/docs/extend/mcp?surface=cli; Codex 0.172.0 `codex-rs/config/src/mcp_types.rs`, `codex-rs/cli/src/mcp_cmd.rs`
- X3 `codex plugin marketplace --help` (0.172.0)
- P1 `pi --help` 0.87.1; Pi's bundled `docs/skills.md`
- P2 https://github.com/earendil-works/pi `packages/coding-agent/docs/mcp.md`
- P3 https://pi.dev/packages
- O1 https://github.com/can1357/oh-my-pi `docs/skills.md`, `docs/cli-reference.md`
- O2 the same repository's `docs/mcp-config.md`
- O3 the same repository's `docs/marketplace.md`
- K1 https://moonshotai.github.io/kimi-code/en/customization/skills.html, https://moonshotai.github.io/kimi-code/en/reference/kimi-command.html
- K2 https://moonshotai.github.io/kimi-code/en/customization/mcp.html
- K3 https://moonshotai.github.io/kimi-code/en/customization/plugins.html
- G1 https://docs.x.ai/build/features/skills-plugins-marketplaces, https://docs.x.ai/build/cli/reference
- G2 https://docs.x.ai/build/features/mcp-servers
- M1 https://dev.meta.ai/docs/muse-code/extending, https://dev.meta.ai/docs/muse-code/agents
- M2 https://dev.meta.ai/docs/muse-code/configuration
- A1 https://antigravity.google/docs/skills; `agy --help` 1.5.3
- A2 https://antigravity.google/docs/mcp?tab=cli
- A3 https://antigravity.google/docs/plugins?tab=cli
