# world-harness-integration notes

[Contract](spec.md). Navigation and usage guidance; contracts live in OpenSpec.

**Surfaces:**

- Planned CLI-first skill wording, operation discovery and AI-agent help pointer:
  [world-agent-operations](../../changes/world-agent-operations/proposal.md).
  Its revised grammar teaches kind-first queries, generic properties, distinct
  panes/agents, channel authority and `agent rm`/`agent restore`. This capability
  owns Town master/FirstMate operational guides and their coverage check; the
  scripted greeting remains in world-surfaces/town-master.
  The current guide is unchanged until the ordered runtime prerequisites land.

- Settings Integrations Agents and local harness installation.
- `herdr-world harnesses [--connection <id>] [--json]` lists each host's
  harnesses as World published them (`harnesses` in `world.snapshot`): per
  harness, skill names with their source and MCP servers with transport,
  scope and state. The service, CLI and their messages say harness; the
  University's view names each a college.
- A host needs neither Bun nor Node: World reads harness files with plain
  POSIX `sh` and standard tools over the host's own connection (SSH for a
  remote TUI or herdr-core host) and parses them in the service.
- A start never fails because a host's harness files cannot be read (any
  host, Windows too): the agent starts without the profile's skills and
  servers, and the start's outcome carries a note that the browser shows.
  The ordinary New agent start never reads them.

**Code:**

- `server/src/cli/world-skill.ts`, `server/src/cli/integration.ts` and
  `server/src/cli/integration.test.ts` own managed skill wording/versioning.
  The active tasks reconcile #1508's Town master skill and add guide coverage
  against `server/src/world/world-cli.ts` and published action declarations;
  the implementing stage must record the check and public FirstMate source paths.

- `server/src/world/harness-watch.ts`, `server/src/agent/harness-inventory.ts`, `harness-readiness.ts`, `shared/hostHarnesses.ts` and `server/src/cli/world.ts` report each folder's sign-in using its harness command. Unreadable status stays unknown. Live agents can supply additional folders without a Settings list.
- `server/src/cli/integration-preferences.ts` keeps harness-wide removals effective for newly discovered folders. An explicit selected install records its exception by key. `server/src/agent/harness-inventory.ts` counts shared and built-in skills once.

- `server/src/agent/harness-folders.ts` and `server/src/agent/harness-folders.test.ts` resolve registry locations, profiles and marked siblings locally and over either runtime. `server/src/agent/harness-inventory.ts` and `server/src/agent/claude-codex-homes.ts` keep configurations distinct for skills and servers.
- `server/src/cli/integration-paths.ts`, `server/src/cli/integration-sync.ts`, `server/src/cli/integration-preferences.ts`, `server/src/integrations/http.ts`, `server/src/herdr/upgrade.ts`, `server/src/herdr/integration-versions.ts` and `server/src/herdr/upgrade.test.ts` cover status, selection and refresh. Use `integration status` to get keys for `--folder` ([guide](../../../docs/harness-integrations.md)).

- `server/src/features/integrations/`
- `server/src/cli/integration.ts`
- `server/src/cli/integration.test.ts`
- `server/src/integrations/`
- `shared/harnessRegistry.ts` (World's one harness registry: per harness its probe, skill folder, MCP add command, per-launch skills and MCP servers (the D6 table) and options, with reasons; see the [World model notes](../world-model/notes.md), Harnesses), `shared/hostHarnesses.ts` (the published per-host list: `harnessState`, `harnessStatusText`, `harnessSupports`, `parseWorldHarnesses`, hire checks and Copy to's `skillCopyTargets`)
- `server/src/agent/harness-access.ts` (`HarnessRunner`: a host's harness files through its runtime; herdr-core `file.read`/`file.write` and argv `machine.exec`, or one quoted command per fact on a Herdr TUI host; an absent file is null, an unreadable one throws), `server/src/herdr-core/client.ts` (`hostFiles`), `server/src/agent/harness-host.ts` (reads, per-launch files, claim, sweep and teach as argv steps, parsed in World), `server/src/agent/host-harnesses.ts` (`tuiHarnessRunner`, `sameHostCoreRunner`: a TUI host read through a ready core connection on the same host, `hostHarnessKinds`: the registry's harnesses and the runtime's kinds, `withHerdrIntegrations`: Herdr's `integration.list` where the probe could not tell, `readHostHarnesses`)
- Tests: `server/src/agent/harness-host.test.ts` with `harness-host.fixture.ts` (`shHost`: a scratch host with standard tools and no Bun or Node, read as a Herdr TUI host's commands or through core's file API; unreadable files and folders), `server/src/agent/profile-attach.test.ts` (an unreadable `.claude.json` starts with a note), `server/src/rpc/launcher-attach.test.ts`, `server/src/rpc/core.test.ts` (reads through the fake core's `file.read`/`machine.exec`; a refused or missing file API starts with a note; New agent never reads) and `server/src/world/harness-watch.test.ts` (own connection and generation; a TUI host through same-host core; `integration.list`; `fresh()`), `server/src/agent/harness-registry.test.ts` (registry flags, made-up harnesses, Herdr's merge) and `server/src/rpc/launcher-probe.test.ts` (the launcher reads World's published list)
- `server/src/agent/profile-attach.ts` (a profile's skills and servers as launch options, refusals with next steps)
- `server/src/world/harness-watch.ts` (`harnesses` in `world.snapshot`), `server/src/world/skill-teach.ts` (`skill.teach`, the University's Copy to…, into the registry's `skills.folder`)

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
- World never edits a harness's configuration or home; **Copy to** (D12,
  the `skill.teach` command) is the one copy, into an installed harness's
  user skill folder, never over an existing one and never from a skill
  folder that is or holds a symbolic link.
