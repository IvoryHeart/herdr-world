# Sources of record

Every source World reads, the facts it owns, how World learns them and how a change
gets back to it. For each: World derives, views display, changes go back through
World. Paths are under `server/src/` unless they start with `shared/` or `web/`.

"Owns" means the source decides the value. When World and a source disagree about a
fact the source owns, the source wins and World corrects itself at the next
observation. World never owns a copy of a runtime fact.

## 1. Runtimes

| Source | Facts it owns | How World learns them | Changes go back through |
|---|---|---|---|
| Herdr TUI | Workspaces (name, order, cwd), tabs (name, order), panes (cwd, layout, process), agent kind and status, `agent_session`, pane metadata tokens, focus | `workspace/tab/pane/agent.list` in `adapters/herdr-runtime.ts`, batched by `adapters/runtime-ports.ts`; event subscription in `connections/runtime.ts` (`DEFAULT_EVENTS`), agent status in `connections/agent-status-subscription.ts`; cached 15 s in `world/snapshot.ts` | Runtime verbs: rename, create, close, move, split, `launcher.start`; World verbs that call the runtime (`world.command` room, tab and agent renames and desk and agent placement, worktree verbs) |
| herdr-core | Terminals (address, argv, pid, state, cwd), shared app document spaces/tabs/names/membership, shared labels `herdr.seen` and `herdr.pinned`, World's own labels (`herdr-world.summary`, `herdr-world.spawned-by`) | Event stream with baseline and `missed` into `herdr-core/mirror.ts`; local document observation in `herdr-core/app-layout.ts`; projected by `herdr-core/topology.ts` | `world.core.launch`, `world.core.kill`, `world.core.input`, `world.core.seen`, `world.core.favourite`; versioned `doc.set` intents via `herdr-core/app-layout-edit.ts` |
| Shared container (share-world) | The share's tasks file `/workspace/state/share/tasks.json` (versioned JSON, at most 64 tasks and 512 KiB): each task's id, title, body, owner, offer, helpers, branch `share/<task-id>`, worktree `/workspace/tasks/<task-id>` and its one run (who, whether as help, its core terminal). The container owns it, so it is not in World's storage catalog; both Worlds read the same file | Read through the container's core host (`run` via `<engine> exec`, a fixed script under a shared `flock`) by `share/tasks/watch.ts` every 20 s while a browser is connected, two reads at a time; a failed read keeps the last list marked unavailable and non-actionable; published as `share_tasks` with this World's person | `world.command` on `share_tasks` (create) and `share_task` (offer, accept, decline, withdraw, help, remove) in `share/tasks/commands.ts`, and `world.core.launch` with `share_task` (`share/tasks/runs.ts`); each write re-reads the file, applies `shared/shareTaskRules.ts` and writes with compare-and-swap on the file's digest through a fixed script with the values on stdin (`share/state-file.ts`, `share/tasks/file.ts`); a run is cleared once its terminal is gone from the container's core |
| Shared container's drivers (share-world) | The share's drivers file `/workspace/state/share/drivers.json` (versioned JSON, at most 64 terminals and 256 KiB): each terminal's one driver with their scopes, whose agent run it is and the lease the driver's World renews, and the agreement an agent's owner gave. The container owns it, so it is not in World's storage catalog; both Worlds read the same file. It coordinates Worlds and is no security boundary | Read like the tasks file by `share/drivers/watch.ts`, which also renews and releases this World's own locks; published as `share_drivers` without the lease; a lock lapses by this World's own sight of it, never by comparing clocks | `world.command` on `share_driver` (take, release, agree, withdraw) in `share/drivers/commands.ts`, applying `shared/shareDriverRules.ts` with compare-and-swap (`share/state-file.ts`); World's own input into the container asks `share/drivers/gate.ts` first |
| Container engine: shared containers and image (share-world) | Which shared containers exist on this computer's Docker or Podman, each by its immutable engine id, name, state and status, whether the shared image is built and whether a build is running. The engine owns them; World lists only its own, found by the `herdr-world.share` label, and keeps no table of them (the kept workspace volumes are in the storage catalog) | `world.containers.list` by the person's look, after every start, stop, remove, start again and image build, and a bounded watch (`containers/inventory.ts`, every 30 s through the scheduler) only while World has a shared container or active share, an image is being built or a view looked in the last two minutes; published as `share_containers` | `world.containers.*` verbs that name the container by name and engine id (a container made again under the name is refused) |

Not owned by the runtime: profile assignment and Town Master are World's
(single-model decision). Pane tokens `world_profile` and `world_master` are mirrors
World writes. Core rooms, tabs, names and membership come from the shared `herdr-app` document,
read by `herdr-core/app-layout.ts` and edited by versioned intents in
`herdr-core/app-layout-edit.ts`. Explicit renames use `world.command`;
launches/moves use the qualified World core command service. `core_topology`
retains legacy import, migration/provenance and checkout metadata (§6), with
no layout authority.

Terminal input (keys, text, paste) and terminal output are terminal I/O, not facts.
They stay on the qualified terminal relay and are outside this design.

## 2. Git and forges

| Source | Facts it owns | How World learns them | Changes go back through |
|---|---|---|---|
| Repositories and worktrees (`git`, local or over SSH) | Branch, ahead/behind, status, diffs, commits, worktree list | Polled, 20 s cache (`workspace/status.ts`); on demand for diffs and history (`workspace/git-diff.ts`, `git-history.ts`); worktrees (`agent/worktree-git.ts`, `herdr-core/worktrees.ts`) | `git.file_action`, `git.repo_action`, `git.pull`, `worktree.*`, `world.core.worktree.*`; auto-sync (`workspace/auto-sync.ts`) |
| Pull requests (`gh`/`glab` per checkout) | PR, checks, review state for a branch | On demand (`workspace/pull-request.ts`) | Read only from views; merge/close/ready through `source:github.pull-request.*` |
| GitHub Sources (`gh api graphql`) | PRs to review or authored, assigned issues | 60 s (`sources/service.ts`) | `source:github.pull-request.*` verbs (`sources/actions.ts`) |
| Shipyard (`gh api`) | Default-branch head, releases, tags, workflow runs | 60 s, forced at most every 5 s (`shipyard/github.ts`) | Read only |

## 3. Harness files

| Source | Facts it owns | How World learns them | Changes go back through |
|---|---|---|---|
| Transcripts (Claude Code `projects/*.jsonl`, Codex `sessions/`, others) | Conversation content, turns, history, past sessions | File watches (`agent/conversation-watch.ts`, `agent/codex-session-watch.ts`); census every 15 min (`world/apartment-census.ts`) | Read only; eviction is a World record (`world.apartments.evict`) |
| Running-session records (Claude `sessions/<pid>.json`, Codex thread locks, `/proc`) | Which conversation a process is running | Read for a Claude or Codex agent on a Herdr TUI or herdr-core connection by one reader (the runtime names only the process in front, `world/runtime-fronts.ts`), ahead of Herdr's report, on a listing that shows it changed and otherwise at most every 5 s (`world/process-conversations.ts`, `agent/process-session.ts`); launch arguments only where nothing else names one. Chat reads the published conversation on both runtimes (`agent/published-conversation.ts`). Published as each World agent's conversation with its source or reason | Read only |
| Harness settings, status line, skills, memory files | Status line, memory and rules files | On demand (`usage/claude-tap.ts`, `memory/adapters.ts`) | `world.integration.install`, `world.memory.*` |
| Each host's harnesses (the University's colleges): each harness's skill folders and MCP server configuration (Claude `~/.claude.json` and `.mcp.json`, `codex mcp list --json`, Pi's and the shared `~/.agents/skills`) | Each harness's state on each host (ready, logged out, not installed or unknown, from its readiness), its skills (folder name and source) and MCP servers (name, transport, scope, state); no definition is published, stored or logged | Read through each connection's own runtime (herdr-core `file.read` and argv `machine.exec`; a Herdr TUI host's `integration.list` and, without herdr-core there, plain commands over its SSH; no Bun or Node) when its generation appears and every 5 min while a browser is open (`world/harness-watch.ts`, `agent/harness-host.ts`); published as `harnesses` | The Library's Copy to copies a skill into another installed harness's user skill folder through that host's runtime, never over a name or through a link (`world.command` `skill.teach`, `world/skill-teach.ts`); servers are installed with the harness's own commands |
| Usage (transcripts, status-line tap, Prometheus) | Tokens, context, cost, plan limits | Collected every 20 s (`usage/service.ts`); Prometheus every 30 s (`world/observability.ts`) | Read only |
| Harness binaries and login | Installed, logged in | On demand (`agent/harness-readiness.ts`) | `launcher.login` |

## 4. Deployments

| Source | Facts it owns | How World learns them | Changes go back through |
|---|---|---|---|
| Instance registry (`<data>/instances/*.json`) | Other local World instances, peer asks | Leases renewed every 15 s; peer asks every 5 s (`shipyard/instances.ts`, `world/ask-peers.ts`) | Each instance writes only its own entry |
| The World of a person who shares a container with you (share-world D14) | Whether the share and its scopes still stand, who that person is, the container's host key (pinned once) and the questions open in it | Asked over a direct connection to the endpoint id the share is pinned to (`share/net/`): the share every minute and once ten seconds after joining (`share/grants/watch.ts`), questions every 15 s with the scope `ask`, in memory only (`share/grants/letters.ts`) | Join (with the one-time invitation), login key, leave, and an answer or dismissal, each a peer call that World checks |
| World and Herdr releases | Newer versions | On check (`http/update.ts`, `herdr/release.ts`) | Install routes (security-sensitive, unchanged) |

## 5. Integrations

| Source | Facts it owns | How World learns them | Changes go back through |
|---|---|---|---|
| Integration registry | Row state per runtime, harness, source, metric and vault | Aggregated on request (`integrations/registry.ts`) | Each row acts through its owner, never the registry |
| Jira | Assigned tickets | 60 s (`sources/jira.ts`) | Settings route; token in the Vault |
| Vault (`source-secrets*.json`) | Secrets | On use (`integrations/vault.ts`) | Vault writes only; status is all a view sees |
| Direct connections (iroh, with n0's discovery and public relay) | Which World holds the key of an endpoint id, proved by each connection's handshake | Read from every connection between two Worlds, never kept beyond the pinned endpoint id (`share/net/`); a relay sees only which endpoint ids talk, never what they say | This World's own key, kept in the Vault as `share.direct_key`; World changes nothing elsewhere |
| Weather | Weather | 15 min (`weather/provider.ts`) | Read only |

## 6. World's own stores

World is the source of record for these. The catalog in `storage/catalog.ts` lists
each table, file and browser key with its owner, identity and limit. For these facts a
committed write is the observation: World's value changes when the store commits.

| Store | Facts |
|---|---|
| `world.sqlite` | Board document (notes, strings, shapes, layout, card placement), colours and appearance, pins of Herdr TUI tabs and of rooms, desk rank, interest, groups, spawn claims, profiles and assignments, Town Master, chimes, asks and results, outbox and effects, identities and bindings, terminal marks, apartments, `core_topology` import/provenance/checkout metadata, `shares` and `grants` (containers shared between two people's Worlds, who the other person is and what they may do, and the two public keys of their login), and the agent and place records of #1315 |
| `settings.json` | Repository and worktree settings, auto-sync, terminal transport, UI settings such as `ui.runtimeGrouping` |
| `connections.json` | Connection and host profiles |
| Browser keys | Listed in the catalog. Some hold World facts today (agent order, PR summaries); the old pin keys are uploaded through World once and removed; the `world-one-object` change's audit lists them |

## 7. Other files and processes

| Source | Facts it owns | Notes |
|---|---|---|
| Workspace files | Directory listings and contents | Read on demand; `file.*` and upload routes write them |
| `/proc`, `ps`, `lsof` | Process start times, open files, cwd holders | Evidence only, never shown as a fact by itself |
| OpenSSH config | Host aliases and keys | Not parsed by World; `ssh` reads it |
| Environment (`HERDR_WORLD_*`, `HERDR_*`) | Paths, ports, sockets | Configuration, not World state |
| Browser heartbeats | Last time someone looked at World | `world.presence.seen` |

## What is not a World fact

Per-browser presentation stays in the browser and is not part of the World object:
camera, zoom, scroll, selection, open windows and panels, collapsed sections, drafts
being typed, and per-browser themes. The test: if another view, another browser or the
CLI must agree on it, it is a fact and belongs in World.
