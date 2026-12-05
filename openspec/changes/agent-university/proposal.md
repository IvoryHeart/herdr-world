## Why

Agent profiles have no home. They are edited from the town center, Settings,
the launcher and Board, and nothing shows what each harness can be given:
its skills, MCP servers, models and permission modes. Hiring an agent should
feel like taking someone from a place where agents are prepared, not like
filling a form (#1418).

## What Changes

- **A University in Town.** A civic building in the civic row between the
  town center and the library; the library and observatory move right to make
  room, on wide and narrow Towns. Pressing it opens it in place, inside
  Town: the front wall fades and the ground floor becomes the **Hiring hall**.
  It opens in place, not in the place window frame, following a new shared
  rule for every Town place that opens in place.
- **Hiring hall.** Every saved profile stands in the hall as an agent, in
  its Town look drawn as the close-up agent of `town-closeup-agents`, on a
  pool of light in its harness colour. Each agent's name tag is the action: name, harness and
  model, and **Hire**. Hiring asks for a first assignment and a room, then
  starts the agent through the shared launcher, and Town shows it walking
  out through the gate (cap thrown) to its room. A **+ New agent** spot ends
  the row.
- **Colleges upstairs.** **Set up agents** grows the building upward,
  one floor per supported harness installed on that host (claude, codex, kimi,
  grok, pi, omp, muse, agy), showing logged-out and stale states. Each floor is cut away
  into a Library (skills), a Laboratory (MCP servers) and a Lecture hall
  (models, efforts, permission modes, and the profiles of that harness as
  students). Pressing a student opens the profile as a diploma, the profile
  editor.
- **Skills and MCP servers per launch.** A profile may name MCP servers, as it
  names skills. Each harness's skills and servers are marked supported,
  planned or not built per launch, with sources; only supported ones can be
  named, and they are attached through the harness's own per-launch options,
  never by editing its configuration and never as text in a prompt. A launch
  whose host lacks a named item is refused. Only servers the harness already
  has are offered; World does not add servers from its vault.
- **Manage a college's skills and MCP servers.** The Library and Laboratory
  list what the harness has on the host and where each is defined, and turn
  each on or off per agent hired from that college through its profile.
- **Copy a skill to another harness** (the Library's **Copy to <harness>**,
  a World command). It copies that skill's folder to another installed
  harness's user skills folder on the same host, never overwriting and never
  through a link, recorded in history.
- A harness that is not installed has no floor: one Other harnesses list
  below the floors says how to install each; World never runs an installer.
- The town center keeps **New agent** and the Town master and stops offering
  profile editing. The editor is reachable from the University, Settings, the
  Actions menu, the launcher, Board, Desk and the Inspector's profile link.

Step 1 (this change) is design only. No table, column, data file or code
changes until the design is approved and the storage design for World as one
object has settled.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `world-surfaces/town`: the University building, its Hiring hall and its
  colleges, and one rule for places that open in place.
- `world-surfaces/creation-profiles`: `Agent profiles` gains MCP servers, the
  University as the editor's home and attachment without prompt text; new
  requirements for each host's harnesses, per-launch attachment and refusal, and
  copying a skill to another harness.

## Impact

Design and placeholder screens only: `openspec/changes/agent-university/`.
Step 2 touches the Town lots, renderer and places (`web/src/world/town/`,
including `townLots.ts`), the profile editor
(`web/src/world/ProfileEditor.tsx`, `web/src/world/agentProfiles.ts`),
`shared/agentProfile.ts` (an `mcp_servers` list in the profile body),
`server/src/agent/` (per-harness skill and MCP readers replacing the flat
list in `skills.ts`, launch attachment in `profile-launch.ts`) and the launcher RPCs. The `agent_profiles` table keeps
its shape: the profile body is JSON.
