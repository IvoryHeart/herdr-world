## Context

Profiles today (`shared/agentProfile.ts`, stored in `agent_profiles`) hold a
harness, model, effort, permission, role, skills, tools, brief and look. The
launcher maps them to each harness at start (`launchPlan`): an inline Claude
Code subagent definition with skills, or Codex options with the role and skills
as developer instructions. Skills are discovered per host from the repository
and the user's harness folders (`server/src/agent/skills.ts`). MCP servers are
not modelled at all. Editing lives in Settings, the launcher, Board and the
town center's menu.

This design comes with an interactive prototype and screens in `screens/`.
Open `screens/prototype.html` in a browser (sample data, no World needed):

| Screen | What it shows |
|---|---|
| `1-town.webp` | The University at rest on its block, between the Post office and Library |
| `2-hiring-hall.webp` | The Hiring hall: agents on light pools, name tags with **Hire**, the hire card |
| `3-colleges-night.webp` | **Up to the colleges**: one floor per harness, plaques, night lighting |
| `4-college-floor.webp` | A college floor: Library (skills), Laboratory (MCP), Lecture hall (models, students) |
| `5-diploma.webp` | A profile as a diploma, docked beside its college; chosen skills and servers glow |
| `6-phone-hall.webp`, `7-phone-colleges.webp` | Phone layouts |

Useful prototype links: `?stage=hire`, `?view=campus`, `?view=claude`,
`?view=codex.2&dip=reviewer`, `?sky=night`.

## Goals / Non-Goals

**Goals:** one place in Town to hire, create, edit, copy and retire profiles;
show what each harness can be given on each host; attach skills and MCP servers
at launch through each harness's own mechanism; one launch path everywhere.

**Non-goals:** building it in this step; data changes before the World storage
design settles; a skills or MCP marketplace; new harnesses.

## Decisions

### D1. The University opens in place, in two levels

Pressing the University (or its sign) does not open a place window. Town's
camera settles on the building at hall level, and the front wall fades to show
the Hiring hall. The building does not grow at this level, so Town stays calm.

**Up to the colleges** (a sign above the hall, the lift, or pressing the upper
building) grows the building upward: the roof and clock tower rise and one floor
per harness slides out from behind the hall, top floor first. Zooming out folds
it back to the hall, and further out back to Town. Escape and the location path
(Town › University › Colleges › College of Claude › Lecture hall) step back one
level.

Why: hiring is frequent and configuring is rare, so the frequent job takes one
press and the least motion. Opening in place keeps Town visible; the rest of
Town dims while the building is open. This is the one exception to the place
window frame of `town-place-windows`.

### D2. The Hiring hall shows only agents

The ground floor is one plain hall (windows, panelling, chandeliers) with no
other furniture, so nothing competes with the agents. Each saved profile stands
there in its Town look at twice Town's sprite size, on a pool of light in its
harness colour. Each name tag is a button: name, `harness · model`, **Hire**.
Pressing the tag or the agent opens a hire card under the hall floor with the
first assignment, the room, **Hire and start in <room>** and **Change this agent
in the College of <harness>**. A dashed **+ New agent** spot ends the row; it
asks for the harness, then opens a new diploma in that college. The hall holds
one row; more profiles than fit are paged with the row's arrows.

On hire, World calls the shared launcher (D6). Town then shows the agent shrink
to Town size as it crosses the hall, put on a cap at the doors, walk to the gate,
throw the cap, and walk to the chosen room, where it sits at its desk. The other
agents in the hall step down to Town size while someone walks through. The walk
is presentation only and follows the launcher's confirmed start, as Town's
existing arrival does. A failed or uncertain start shows the launcher's outcome
on the hire card and nobody leaves the hall.

### D3. A college per harness, per host

Each harness World supports on the selected host is one floor:

- **Library** (skills): one book per skill discovered for that harness on the
  host (D4). Books not available to the harness are shown off the shelf.
- **Laboratory** (MCP servers): one machine per server the harness has on the
  host, with status lights: connected, needs sign-in, not responding, off.
- **Lecture hall**: a blackboard with the harness's models or efforts and its
  permission modes, and the profiles of that harness seated as students. A
  free seat offers **Enrol**.
- A pennant and a plaque name the college with counts.

A harness not installed on the host is a boarded floor with its install
command; one logged out has locked doors with **Log in**, using the existing
readiness and login guidance. The top floor is a building site:
**Found a college** lists supported harnesses not yet installed and shows each
one's own install command in a small tab. World never runs an installer by
itself.

The host is the University's host filter: the destination host chosen in the
hire card, defaulting to the town's current host. Colleges never mix hosts.

### D4. Discovery stays on the host, names only leave it

Skills keep using `discoverSkills`. MCP servers are discovered the same way,
per harness, on the host where the room lives: the harness's own list command
where it has one (`claude mcp list`, `codex mcp list`), otherwise its own
configuration files (user scope and the repository's project scope). Only the
server name, its scope, its transport and a status leave the host. Commands,
arguments, environment values and headers never do. Discovery is read-only,
bounded in time and cached in memory per host. A host that cannot be read shows
its last result as stale, and offers no actions from it.

### D5. Profiles name MCP servers; launch attaches exactly those

The profile body gains `mcp_servers`: a list of server names, bounded like
`skills`. The diploma lets a profile pick servers from its harness's laboratory,
as it picks skills from the library.

A profile names only servers its harness already has configured or available
on the host; World does not add servers from the integration vault, because
some servers only suit one harness. At launch World resolves the names on the
destination host and passes them
through the harness's own per-launch options, leaving the user's configuration
files untouched:

- **Claude Code:** only the chosen servers are allowed for this session,
  through Claude's per-launch MCP options (`--mcp-config` with
  `--strict-mcp-config`, or server selection in the inline agent definition).
  World writes any per-launch file into its own runtime folder, readable only
  by the user, and removes it when the terminal ends.
- **Codex:** per-launch `-c mcp_servers.<name>.…` overrides that enable the
  chosen servers and disable the rest.
Every supported harness (`server/src/agent/chat-harnesses.ts`) gets a
college. Attachment per harness:

| Harness | Skills at launch | MCP servers at launch |
|---|---|---|
| Claude Code (`claude`) | inline subagent definition (existing) | supported: per-launch MCP options above |
| Codex (`codex`) | developer instructions (existing) | supported: per-launch `-c` overrides above |
| Kimi (`kimi`), Grok (`grok`), Pi (`pi`), Oh My Pi (`omp`), Muse (`muse`), Antigravity (`agy`) | named ahead of the first prompt (existing) | planned: a per-launch option is not yet confirmed for that harness |

For a harness marked planned, its laboratory shows the servers discovered for
it, read-only, with "Attaching at launch is not supported yet for <harness>".
Its diplomas cannot name servers, so a hire never pretends to attach them.

The exact flags are confirmed against each harness's pinned version in step 2
before they are specified, and recorded in `world-harness-integration`; a
harness moves from planned to supported only with that record.

A launch SHALL be refused, with the missing names and the host, when a named
skill or server is not available for that harness on that host. World never
launches silently without it. A server that needs sign-in refuses the same way,
with the harness's own sign-in guidance.

### D6. One launch path

The Hiring hall, the town center's **New agent**, Board, Spaces and Actions all
call `launcher.start` with the profile. The University adds only Town's walk out
of the gate; other entry points keep their existing arrival. Agents already
running keep what they were launched with when a profile changes.

### D7. Profile lifecycle

- **Create:** **+ New agent** in the hall, or **Enrol** at a free seat. A new
  student walks in from the lift and the diploma opens.
- **Edit:** the diploma (D8). Changes save through World's profile RPCs and
  reach every view. The town center stops offering profile editing.
- **Copy:** **Duplicate** on the diploma.
- **Retire:** **Remove** on the diploma, confirmed in the diploma itself. The
  student leaves by the lift. Running agents keep running. Starter profiles,
  once removed, stay removed (existing rule).

### D8. The diploma is the profile editor

The diploma is the same editor as `ProfileEditor`, presented as a parchment
docked beside its college (right side on wide screens, bottom sheet on
phones). It holds the name, the field (a label used in the title), the model
or effort, the permission mode, skills from the library, MCP servers from the
laboratory, tools, the role, the look and the brief. The model or effort gives
the diploma's rank (Bachelor, Master, Doctor), shown on the student's gown.
While it is open, the chosen books and machines glow in that college. Settings,
the launcher and Board open the same editor. Settings may show it as a window;
reaching it from Town opens the University instead. This replaces #1063's
planned Profiles settings page as the main home.

### D9. Phone and reduced motion

On a phone the hall fills the width, name tags shrink to the name and
**Hire**, and cards are bottom sheets that move the hall above them. The colleges
show plaques on each floor's front edge. With reduced motion, the building
opens and grows without animation, and a hired agent appears at its desk with
a still highlight, as Town's arrival already does.

### D10. One World object

The University is a view. The facts it shows come from the World object:

- Colleges, skills and MCP servers are harness-file facts (the `Harness
  settings, status line, skills, memory files` row of
  `world-one-object/sources.md`). The service derives them per host and
  publishes them in `world.snapshot`; step 2 adds MCP servers to that row.
  Town never runs discovery itself, and Desk, Board and the CLI read the same
  facts.
- Profiles are World-owned facts in `agent_profiles`. Edits go through World's
  profile write path (`world-one-object` step 12), not around it.
- Which level is open, the camera, the open card and drafts in the hire card
  are per-browser presentation, not World facts.

### D12. Teach a skill at another college

A book in one college's library offers **Teach at <college>** for each other
college on the same host that lacks that skill. After a confirmation on the
card that names the source folder and the destination, World copies the skill
folder into the destination harness's user skills folder on that host
(`~/.claude/skills`, `~/.codex/skills`, and the matching folder of each other
harness). It never overwrites an existing folder of the same name, never
follows links outside the source folder, and refuses with the reason when the
destination harness has no user skills folder (that harness is marked planned
for teaching). The copy is a World command recorded in history; the next
discovery shows the book on the new shelf. Only the signed-in browser user can
teach; agents cannot.

### D11. Rendering

Floors, the tower and the hall are pre-rendered layers in Town's pixel style,
redrawn only when their facts change; agents and lights are drawn each frame.
Labels and cards are DOM elements pinned to world positions, created only for
the open level. The University counts against Town's frame budget and the web
asset budget like any other Town art.

## Storage

No change in this step. Step 2 needs:

| Record | Change | Why it fits |
|---|---|---|
| `agent_profiles` body | adds `mcp_servers: string[]`, at most 32 names of at most 64 characters, the same bound as `skills` | the body is a validated JSON document; the 64-profile limit and the table shape stay |
| colleges | none stored | skills and MCP servers are read from each host (D4); only an in-memory cache |
| launch receipt | the profile ID and revision in the terminal's Herdr metadata (existing assignment) | Herdr metadata values are short; a full receipt of what an agent was given needs a store and waits for the World storage design |

Teaching a skill (D12) stores nothing in World: the skill folders on the host
are the source of record.

## Security

- MCP servers and skills run code. Only the signed-in browser user can attach
  them to a profile, teach a skill to another harness or hire. An agent cannot change profiles until the profile
  CLI (`agent-profiles` task 3.1) exists, and then only through Needs you.
- Profiles never hold secrets; the existing refusal of key-like text stays.
  Server credentials stay in the harness's own configuration or World's
  integration vault, and are never put on a command line.
- Per-launch files live in World's runtime folder, readable only by the user,
  and are removed when their terminal ends.
- What an agent was given is shown on its window and in the Inspector: the
  profile and revision, its skills and MCP servers, and anything refused.

## Risks / Trade-offs

- **Harness flags drift.** MCP per-launch options differ by harness version.
  Mitigation: confirm against pinned versions, refuse rather than guess.
- **Discovery cost.** `mcp list` commands may start servers to check them.
  Mitigation: read configuration files when the command is slow; bounded and
  cached.
- **Exception to place windows.** The University opens in Town, unlike other
  places. Accepted: it is the place where Town itself is the interface. Back,
  Escape and the location path keep it navigable.
- **Art cost.** The tower, floors and animations are new art. The prototype's
  drawing code is the reference.

## Resolved questions

- **Teach this skill at another college** ships (D12).
- A profile names only servers its harness already has configured or available
  on the host. World does not add servers from the integration vault to a
  launch, because some MCP servers only suit one harness (D5).
