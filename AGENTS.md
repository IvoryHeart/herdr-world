# Herdr World agent guide

## How World works

World is one object. The service derives it from the sources of record, every view only displays it, and every change goes back through it to its source. Design: [`openspec/specs/world-model/design.md`](openspec/specs/world-model/design.md); code map: [world-model notes](openspec/specs/world-model/notes.md).

**Sources of record.** Each fact has one owner, and the owner wins when World disagrees; [sources.md](openspec/specs/world-model/sources.md) lists every fact. Every external system is an integration. Some are available by default, others are connected when needed:

- Available by default:
  - Runtimes. Each runtime (today the Herdr TUI and herdr-core; more may come) is its own integration and owns its own entities; never assume a fixed set. The Herdr TUI owns its workspaces (rooms), tabs and panes with their names, order and cwd, plus agent kind and status; herdr-core owns its terminals and their labels; rooms, tabs, names and membership come from Herdr's shared `herdr-app` document. World's `core_topology` retains legacy import, migration/provenance and checkout metadata only.
  - Git and forges: branches, status, diffs, worktrees, pull requests and checks.
  - Harness files of every supported harness (`server/src/agent/chat-harnesses.ts`): transcripts, running sessions, harness settings, skills, memory, usage and login.
- Further integrations: Jira (the issues and bugs assigned to you), deployments (other local World instances and releases) and the rest; their secrets live in the Vault.
- World's own stores: World owns the facts no integration owns (Board, colours, pins, groups, profiles, asks, history and more) in `world.sqlite`, `settings.json` and `connections.json`. `server/src/storage/catalog.ts` lists every table, file and key.

**Views only display it.** Town, Desk, Board, Spaces and the CLI read the published object: the service derives it once and serves it as `world.snapshot` under one revision, each browser holds one replica, and the CLI reads it on the service. A view never keeps its own copy, derives a fact itself (a name, colour, room, grouping, status) or writes to a runtime or store around World. Per-browser presentation (camera, zoom, selection, open windows, drafts) is not a World fact; if another view, browser or the CLI must agree on it, it is one.

**The write path.**

1. Command: the view sends `world.command` with the entity (connection ID, runtime generation, entity ID), the field, the value it shows and the new value.
2. Check: World refuses an unknown entity, an offline or stale host, a changed generation, or a name that changed since the view showed it; otherwise it records the command.
3. Send: a World-owned fact is committed to its store; a runtime fact is sent on that entity's own connection and generation, never another.
4. Observe: a store commit is its own observation. A runtime acknowledgement only moves the host's epoch; World takes the value from the first read that started after it.
5. Publish: the new revision reaches every view in every browser and the CLI.

Until then the pending value sits in the browser replica, shared by all its views. Every accepted command and its outcome is a history entry in `ledger_changes`.

Example: a room's name is owned by the Herdr TUI (or by the shared `herdr-app` document for a herdr-core room). Renaming it in Town calls `renameRoomThroughWorld` → `world.command` → `workspace.rename` on that TUI room's connection (or a versioned `doc.set` intent for its core app space) → the next read sees the new name → every view shows it. A new shared setting lives in `settings.json` (listed in `server/src/storage/catalog.ts`), is published in `world.snapshot` and changes through a `world.command`, as "Group runtimes" does (`server/src/world/setting-commands.ts`); never in browser storage.

**Where things are.** Derivation, revision and epoch fence: `server/src/world/snapshot.ts`, shared derivations in `shared/` (`shared/hostGrouping.ts`). Commands: `server/src/world/commands.ts`, `server/src/service/world-commands.ts`. History: `server/src/world/world-ledger.ts`. Browser replica and pending values: `web/src/world/runtimeStore.ts`, `web/src/world/worldReplica.ts`, `web/src/world/worldCommands.ts`. Model: `quint/world-write-path.qnt`. Cross-view test (one snapshot; every view and the CLI agree): `server/src/world/world-cross-view.test.ts`.

**Migration status.** The move went one fact per step; every step is ticked in the archived change's [tasks.md](openspec/changes/archive/2026-12-04-world-one-object/tasks.md), so this guide keeps no list of finished steps. A fact is on the World path when its step is ticked there and views change it only through `world.command`; any view-side derivation or direct runtime write left is legacy, and you never add to it. A further World-as-one step is a new OpenSpec change and, if it changes how agents must work, updates this section in the same PR.

**When you change something.** New state joins the World object and its source of record, not a view: derive it on the service, publish it in `world.snapshot`, write it through a World command and add it to the cross-view test. A fix that works in one view only is not a fix.

## Hard rules

- Production code reads time and schedules work only through an injected clock or scheduler. Server code uses the existing clock/scheduler ports; browser code uses `web/src/clock.ts`, including its animation-frame seam. Tests drive a fake clock or await an observable event or frame; never add fixed-time sleeps. `check:test-waits` records legacy direct-clock uses and unit waits in shrinking allowlists; browser fixed waits and polling sleeps must reach zero.

- Never commit or push to `main`. For PR delivery, open a ready PR and stop; merge only when a maintainer explicitly asks.
- Independent review is required unless explicitly waived by a maintainer; never bypass protection or hooks.
- Create worktrees under `.agents/worktrees/` with `bun run agent:worktree -- create <slug> <parent-ref>` after resolving the parent.
- Preserve others' edits and worktrees; never move or clean another agent's worktree.
- Use synthetic data and reserved domains; never publish private hosts, usernames, paths, sockets, keys, tokens, sessions or repository contents. Inspect diff/history before pushing.
- Commits must use the GitHub noreply identity for both author and committer.
- Scan committed additions with `bun run check:privacy` before any push. Never copy material from `.agents/` into tracked paths without that scan; keep owner-only research in gitignored `research-local/`. Privacy CI checks each PR change once; the hook scans every pushed ref.
- Local-first, trusted-single-user: LAN binding, authentication, uploads, shell/terminal operations and update installation are security-sensitive.
- Storage catalog rule: changes that add or alter persisted data (a table, data-folder file, browser storage key or Board document field) must list it in `server/src/storage/catalog.ts` with its owner, identity and limit; prefer an existing store; a new table or data file needs the owner's approval in the mandate; never automatically trim user data.
- World is one object: views display it and write through it, never around it; see [How World works](#how-world-works). A fix that works in one view only is not a fix.
- Harness work covers every supported harness (`server/src/agent/chat-harnesses.ts`). A harness that can't support a feature is marked planned or not supported, with the reason. Never build for Claude and Codex alone; `check:harness-names` fails on a new harness name in shared code, so put it in that harness's adapter or the registry.
- Qualify downstream operations by immutable connection ID and runtime generation; never fall back to another connection.
- Aggregate observation is bounded and read-only; failed-host cached topology is stale and non-actionable.
- Keep the browser on one World origin; never restore bridge Host, Origin or cross-origin CSP configuration. Sole exception: IDE pages may frame VS Code's webview origin (`https://*.vscode-cdn.net`).
- SSH profiles accept OpenSSH aliases or `user@host`; policy belongs in OpenSSH config. Never persist passwords, keys, passphrases or arbitrary SSH options.
- Feature PRs do not regenerate Help pictures unless adding or changing a help entry; capture only those entries with `HELP_PICTURES_IDS="<id>" bun run help:pictures`. Stale fingerprints warn; the broken automatic refresh bot is removed; capture changed entries explicitly.
- Never commit generated `web/dist/`, `server/public/`, binaries, `.pages-dist/` or `dist/`.
- Use `fix:` or `feat:` PR titles for release notes (squash merge preserves the title). Release-please owns `CHANGELOG.md` and release version updates; no change fragments.
- A PR that grows the web bundle may raise `scripts/web-asset-budget.json` in the same PR. Add a history line with the measured bytes/files and the reason. Web asset headroom reports the PR's bytes/file delta and whether it edits the budget, plus main's remaining headroom. Keep other asset limits unchanged.
- Non-documentation PRs require plain `Spec impact:` and `Verification impact:` lines naming changed specs/OpenSpec changes and evidence/owners/checks, or `none — <reason>`; `check:pr-body` enforces presence and diff consistency, and reviewers assess the decision.
- Update current docs with significant product, API, configuration, installation or workflow changes:
  - Capability `notes.md`: controls, menu paths, shortcuts, edge cases and source ownership.
  - `FEATURES.md` is generated by `build:site`; never edit or commit it.
  - `docs/TUTORIAL.md`: only learner steps; run `bun run build:site` after tutorial/site changes.
  - `README.md`: only first-run changes; update operational/contributor guides as applicable.
  - Name updated docs in the handoff, or explain why existing guidance remains accurate.
- Synchronize delivered contract changes and their consumer mappings in the same change; unfinished requirements stay in active deltas.
- Functional commits only; keep verification metadata in the PR. One review/fix pass, in place; split PRs with too many findings.
- Record exact upstream synchronization in `UPSTREAM.md`: source is “derived from”; external runtimes are “compatible with”.
- Prepare releases on clean branches from `origin/main` through reviewed PRs; tag/package only the merged, verified release commit.

## Where things are

One Bun service and same-origin React Web/PWA; Herdr TUI and herdr-core are external runtimes.

- Browser: `web/src/`; RPC/state: `web/src/api.ts`, `web/src/store.ts`.
- World views/store: `web/src/world/`.
- Service: `server/src/`; TUI connections: `server/src/connections/`; terminal transport/RPC: `server/src/terminal/`; core: `server/src/herdr-core/`.
- Aggregate: `server/src/world/snapshot.ts`, `server/src/world/runtime-registry.ts`.
- Distribution: `scripts/`, `herdr-plugin.toml`.

Start with OpenSpec (`bun run spec -- <arguments>` invokes this checkout's pinned CLI):

1. Run `openspec list --specs --json` for capabilities and `openspec list --json`
   for work in progress. Use `openspec show <id>` to inspect a capability or change.
2. Read the capability's `openspec/specs/<capability>/spec.md` and adjacent
   `notes.md`; active changes hold requirements not yet archived into the current spec.
3. Follow the notes' Code paths to source and tests, checking every listed surface,
   including other views, CLI entry points and both runtimes.

Contracts live only in OpenSpec; notes own navigation and usage. Do not use `-m` when searching docs.
[Historical specs and evidence](docs/history.md) are available in Git history.
Read relevant source/tests before editing.
Feature PRs edit `openspec/changes/<slug>/` deltas, code and capability notes, never
current `openspec/specs/**/spec.md` directly. Update the capability's `notes.md`
Code list in the same feature PR, including new storage and rendering paths, even
while its spec delta remains active; notes must not wait for archival.
Completed merged deltas are synchronized through reviewed archive PRs with the pinned
archive helper, in merge date order and stopping at the first conflict. The broken
automatic archive bot is removed. Never push to main. Keep one coherent change as direction changes.

## Work loop

Install: `bun install --frozen-lockfile`; hooks: `bun run install-hooks` once per clone.
Tests sit beside source: `bun run test <path>`; direct `bun test` refuses.
`bun scripts/affected.ts origin/main` lists branch impact.
`bun run check:dead` reports production-only unused code (new findings fail) and largest copied blocks (report only) in `.agents/dead-code/`; place test support in `testing/` or `*.{fixture,cases,browserMock}.*` (development-only entries), move renamed nonstandard test helpers there, and mark intentional test-seam exports in production code `/** @internal */`; never pad the baseline, and use `bun run check:dead --prune` explicitly and commit resolved baseline entries with their fixes.
Browser suites need Chrome/Chromium (`CHROME_BIN`) and queue machine-wide.
Use one preview per worktree, with its own port/data folder and synthetic Herdr session: [recipe](docs/development.md#isolated-worktree-preview).
During build and fix rounds, run focused affected tests, `bun run typecheck:quick`
and `bun run check:changed`; the pre-push hook retains read-only formatting and
privacy checks. PR CI is the full static/unit/browser/behavioral gate. Do not run
`check:delivery` / `check:delivery --full`, `HERDR_WORLD_PREPUSH=full`, whole browser
suites or the full verification gate locally unless the owner asks or CI cannot
run the required check. Reproduce only a failing CI test when repairing it. A fix
round reruns full timing evidence only when it fixes timing; any explicitly
required broader local measurement runs once at the end, never per attempt.
These instructions apply to every supported harness: Codex, Claude, Kimi, Grok,
Pi, OMP, Muse and Antigravity; harness-specific instruction files inherit them.
After committing, run `bun run check:pr-body <file>` on the exact PR body; append stacked base ref.
For stacked PRs: `bun run check:size origin/main <ref>`.
Dependency graph changes: `bun run notices:generate`.
Deliver with the [candidate-delivery skill](.agents/skills/candidate-delivery/SKILL.md).
Use the adapted `world-openspec-*` skills for OpenSpec work; see the
[skill guide](docs/agent-development.md#openspec-skills). These names survive CLI updates.

## Testing approach

- Reproduce a reported flake on the unchanged target baseline under CPU pressure before diagnosing it. Record the cause and the baseline; a CI-rework branch report alone does not establish a product regression. Never skip, delete or loosen a test, reduce a budget, or lengthen its timeout to obtain a pass.
- Drive time through the injected server clock/scheduler or browser clock, including frames. Await an actual completion event for asynchronous work; neither a wall-clock wait nor a fixed number of IO turns establishes completion.
- Put speed, frame and raster budgets in the separate performance lane (`bun run test:performance`). Retain every budget and assertion; ordinary discovery excludes performance suites for flags, directories and explicit files. Use the dedicated performance entry point with the reviewed Chrome pin and require all three runs to pass. Quiet admission measures only the workload's allowed CPUs and verifies every visible cgroup ancestor has unlimited CPU bandwidth; finite shared quotas, hidden ancestors and busy, changing or unverifiable telemetry refuse measurement. Ordinary behaviour tests assert behaviour and bounded work without depending on machine speed.
- Test logic in units and components with fake server, process and Chrome ports. Keep only a few short, independent end-to-end journeys and a couple of native process sanity checks per boundary. Split long journeys at observable acceptance boundaries; a scenario that starts from a fresh fixture is its own test case. Preserve every scenario and negative control, and assert that each selected scenario actually completed.
- Seal each case: a fresh temporary folder, OS-selected loopback ports, isolated registries, and the same pinned Chrome locally and in CI. An explicit `CHROME_BIN` must match the pin. Test services share discovery only through an explicit scratch `HERDR_WORLD_INSTANCE_REGISTRY_DIR`; environment defaults never opt a case into sharing.
- For a flake repair, require twenty consecutive local pressure runs without retry and three green hosted runs only when the mandate explicitly requires that measurement; run the local evidence once at the end, not on each fix round. Report main/target versus branch files, cases, skips, `expect()` counts, every changed threshold (old → new and reason), and any acceptance evidence still pending.
- Unit scheduling changes retain one ordinary run of every selected shard and twenty paired serial/parallel runs once over affected deterministic boundaries. Check merge history and size before heavy CI fan-out; keep exhaustive full-pool stress manual-only, outside blocking PR feedback, and report measured wall and runner time before another full run.

## Output bounds

Bound long output while preserving status: `set -o pipefail; … 2>&1 | tail -80`.
Lane logs: `.agents/delivery/lanes/`; on failure rerun only the failing stage.
Search scoped code paths with `rg -m 5 --max-columns 300 --max-columns-preview`; do not limit matches when searching docs.

## Waiting

Wait on a running command until it exits; never poll `gh` or `ps` in short loops.

## Verification

Changing a contract owner in `verification/coverage/`, a Quint model, adapter or consumer test requires the full verification gate in PR CI; `--case` alone does not count as full acceptance. Locally run only the changed model's cases. Mechanical edits explain in the PR why no contract is affected. Details: [verification](verification/README.md).

## Pointers

[CONTRIBUTING.md](CONTRIBUTING.md): gate selection/CI matrix;
[verification](verification/README.md); [releases](docs/release.md);
[UPSTREAM.md](UPSTREAM.md); [agent development](docs/agent-development.md): asks and visible teams.
