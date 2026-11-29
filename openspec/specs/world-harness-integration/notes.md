# world-harness-integration notes

[Contract](spec.md). Navigation and usage guidance; contracts live in OpenSpec.

**Surfaces:**

- Settings Integrations Agents and local harness installation.

**Code:**

- `server/src/cli/world-skill.ts`
- `server/src/cli/town-master-skill.ts`
- `server/src/cli/world.ts`
- `server/src/cli/world-agents.ts`
- `server/src/features/integrations/`
- `server/src/cli/integration.ts`
- `server/src/cli/integration-paths.ts`
- `server/src/cli/integration.test.ts`
- `server/src/cli/integration-bundle.test.ts`
- `server/src/world/world-cli.ts`
- `server/src/world/world-cli-actor.ts`
- `server/src/world/world-cli-service.ts`
- `server/src/service/world-service.ts`
- `server/src/agent/terminal-settings.ts`
- `server/src/verbs/cli.ts`
- `server/src/storage/catalog.ts`
- `web/src/worldIntegrations.ts`
- `web/src/components/WorldIntegrationRow.tsx`
- `server/src/integrations/`

**Pitfalls:**

- Installation is explicit and runtime/host specific.

## Usage reference

World skill v13 includes runtime-neutral `runtime ls`, `agent ls` and verified
`agent read`, `send`, `wait` and `start`, qualified targets and explicit refusal reasons. Reinstall or sync
an outdated integration to refresh its guide. Native runtime manuals remain
optional documentation pointers; World agent reads use typed service ports.

Every supported harness also receives `town-master/SKILL.md` (v1), beside
`herdr-world/SKILL.md`. It loads when the agent holds the Town master role or the
owner asks it to oversee, coordinate or run the Town. It covers census,
inspection, steering, delegation, event waits and reporting, with `runtime ls`
as its live capability source. The guide contains no helper scripts.

`herdr-world whoami` shows `town_master: true|false`; JSON callers read
`result.town_master`. True requires the verified caller's exact connection and
terminal to match World's resolved role. Only the owner assigns the seat in the
browser; coordinating work grants no seat or additional permissions.

Settings → Integrations → Agents and `integration status` show both guide names,
versions, states and paths. Install/Update refreshes both; Remove/Uninstall
removes both managed files and preserves other files. A missing sibling makes
an existing integration outdated. An unmanaged guide refuses the whole change
before either guide or the Claude tap is modified. Codex, Pi and Kimi share
both guides and the existing removal preference; removing any one affects all
three. See the [integration guide](../../../docs/harness-integrations.md).
