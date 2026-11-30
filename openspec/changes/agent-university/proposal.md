## Why

Agent profiles have no home. They are edited from the town center, Settings,
the launcher and Board, and nothing shows what each harness can be given:
its skills, MCP servers, models and permission modes. Hiring an agent should
feel like taking someone from a place where agents are prepared, not like
filling a form (#1418).

## What Changes

- **A University in Town.** A civic building near the town center, about the
  size of the Post office and Library. Pressing it opens it in place, inside
  Town: the front wall fades and the ground floor becomes the **Hiring hall**.
  It is the only Town place that does not use the place window frame.
- **Hiring hall.** Every saved profile stands in the hall as an agent, in
  its Town look, at twice Town's sprite size, on a pool of light in its
  harness colour. Each agent's name tag is the action: name, harness and
  model, and **Hire**. Hiring asks for a first assignment and a room, then
  starts the agent through the shared launcher, and Town shows it walking
  out through the gate (cap thrown) to its room. A **+ New agent** spot ends
  the row.
- **Colleges upstairs.** **Up to the colleges** grows the building upward,
  one floor per harness: the Claude college, the Codex college, and one for
  every other harness World supports on that host. Each floor is cut away
  into a Library (skills), a Laboratory (MCP servers) and a Lecture hall
  (models, efforts, permission modes, and the profiles of that harness as
  students). Pressing a student opens the profile as a diploma, the profile
  editor.
- **MCP servers per profile.** A profile may name MCP servers from its
  harness's laboratory, as it already names skills. At launch World attaches
  exactly those through the harness's own per-launch mechanism, never by
  editing the user's harness configuration, and refuses a launch whose host
  lacks one. Only servers the harness already has are offered; World
  does not add servers from its vault.
- **Teach a skill at another college.** A book offers to copy that skill's
  folder to another harness's user skills folder on the same host, after a
  confirmation, never overwriting.
- **Founding a college** means installing a harness. The top floor is a
  building site that shows the harness's own install command, as **Log in**
  does today.
- The town center keeps **New agent** and the Town master. Profile editing
  moves to the University. Settings, the launcher and Board open the same
  editor in the University.

Step 1 (this change) is design only. No table, column, data file or code
changes until the design is approved and the storage design for World as one
object has settled.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `world-surfaces/town`: the University building, its Hiring hall and its
  colleges.
- `world-surfaces/creation-profiles`: harness colleges (skills and MCP servers
  per harness and host), MCP servers on profiles, launch attachment and
  refusal, hiring from the University through the shared launcher.

## Impact

Design, screens and an interactive prototype only:
`openspec/changes/agent-university/`. Step 2 touches the Town renderer and
places (`web/src/world/town/`), the profile editor
(`web/src/world/ProfileEditor.tsx`, `web/src/world/agentProfiles.ts`),
`shared/agentProfile.ts` (an `mcp_servers` list in the profile body),
`server/src/agent/` (MCP discovery beside `skills.ts`, launch attachment in
`profile-launch.ts`) and the launcher RPCs. The `agent_profiles` table keeps
its shape: the profile body is JSON.
