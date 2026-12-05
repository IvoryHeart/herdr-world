# world-harness-integration notes

[Contract](spec.md). Navigation and usage guidance; contracts live in OpenSpec.

**Surfaces:**

- Settings Integrations Agents and local harness installation.
- `herdr-world colleges [--connection <id>] [--json]` lists each host's
  colleges as World published them: per harness, skill names with their
  source and MCP servers with transport, scope and state.

**Code:**

- `server/src/features/integrations/`
- `server/src/cli/integration.ts`
- `server/src/cli/integration.test.ts`
- `server/src/integrations/`
- `shared/hostHarnesses.ts` (the D6 table `HARNESS_ATTACH`: per-launch skills, MCP servers and teaching per harness, with reasons)
- `server/src/agent/harness-host.ts`, `server/src/agent/host-harnesses.ts` (the college program run with Bun or Node on the host: reads, per-launch files, sweep, teach)
- `server/src/agent/profile-attach.ts` (a profile's skills and servers as launch options, refusals with next steps)
- `server/src/world/harness-watch.ts` (colleges in `world.snapshot`), `server/src/world/skill-teach.ts` (`skill.teach`)

**Per-launch skills and MCP servers (agent-university D6):** each supported
cell was checked on 2026-12-03 in isolation, with a scratch home, fake servers
and fake skills, never the owner's configuration:

- Claude Code 2.1.335: `--mcp-config <file> --strict-mcp-config` gives only
  the file's servers; skills come through the inline agent definition (other
  skills on the host stay findable).
- Codex 0.173.0: `-c skills.config=[{name,enabled=false},…]` turns off every
  skill not named, and `-c mcp_servers.<name>.enabled=false` every server not
  named.
- Pi 0.87.1: `--no-skills --skill <folder>` loads only the named skills; Pi
  has no MCP support (planned).
- oh-my-pi was not installed where the check ran, so its skills stay planned.
- Kimi, Grok, Muse and Antigravity have no per-launch override (see the
  reasons in `HARNESS_ATTACH`).

The checks used the installed versions, newer than the release walk's
versions (Claude 2.1.328, Codex 0.170.0, `scripts/release-walk/contract.py`),
which were not checked separately.

**Launch files (D7):** a Claude launch's MCP file and a long Herdr TUI
launch's script (past 1024 bytes on macOS, 4096 elsewhere; a Codex launch
turning off many skills) are mode 0600 in World's 0700 launch folder under the
host's cache. The script deletes itself and runs the harness with every
option; World types only `sh '<script>'` once the new shell is ready, then
names the agent Herdr detects (`agent.rename`). A launch's read is complete
(no listing limits); Codex past even that is refused. Files are tied to their
terminal and swept when it ends, also without a browser (HarnessWatch's
`claimed`/`invalidated`), and an unclaimed file after ten minutes.

**Pitfalls:**

- Installation is explicit and runtime/host specific.
- Never run `claude mcp list` on real configuration: it starts every server.
  World reads Claude's files on the host and prints only names, transports,
  scopes and states.
- World never edits a harness's configuration or home; teaching a skill
  (D12) is the one copy, into a user skill folder, never over an existing one.
