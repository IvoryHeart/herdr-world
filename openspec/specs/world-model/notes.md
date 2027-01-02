# world-model notes

[Contract](spec.md). Navigation and usage guidance; contracts live in OpenSpec.

**Surfaces:**

- World as one object: sources of record, derivation on the service, display-only
  views, the write path, offline hosts, history and undo.
- Sources and the facts they own: [sources.md](sources.md) (kept here, beside these
  notes, so it outlives the change).
- The design (target, write path, refusals, offline hosts, history and undo):
  [design.md](design.md), kept here from the archived `world-one-object` change,
  whose migration steps are in its
  [tasks.md](../../changes/archive/2026-12-04-world-one-object/tasks.md).
- Known breaks by fact, as found: [audit.md](audit.md).

**Harnesses (one list for all of World):**

- The registry `shared/harnessRegistry.ts` (`HARNESS_REGISTRY`, `harnessEntry`,
  `harnessId`) is the one place a harness's identity and capabilities live, as
  data: Herdr's id and aliases, display name and colour, install and login probe
  (`probe`, read by `server/src/agent/harness-readiness.ts`), transcript reader,
  usage, memory, skills (per-launch attach and the user `skills.folder`), MCP
  (per-launch attach, where it keeps servers, and its own `mcp.add` command),
  per-launch options (`launch`: models, efforts, permission modes), plugins and
  install. A harness the registry lacks (one only a runtime reports) gets a plain
  entry, so it is still listed everywhere. `shared/harnessLabels.ts` reads its
  names and colours from it; `HARNESS_CHOICES` in `shared/agentProfile.ts` is its
  `launch`. The browser build omits service-only registry data, including
  folder discovery rules and executable probes. The profile editor and
  University cards load `shared/harnessAttachments.ts` for folder labels,
  missing attachments and the same skill copy checks the service uses.
- The per-host list is published once as `harnesses` in `world.snapshot`
  (`WorldHostHarnesses[]`, parsed by `parseWorldHarnesses` in
  `shared/hostHarnesses.ts`): for each host every registry harness and every kind
  the host's runtime reports (`hostHarnessKinds`: Herdr's manifests on a Herdr
  TUI host, `coreHarnessNames` on a herdr-core host), all probed, each with `readiness`
  (installed, signed in), `state` (`harnessState`), `supports`
  (`harnessSupports`: skills, MCP, skill folder, where servers live, the add
  command, launch options, install) and its skills and MCP servers. The service
  owns it: `server/src/world/harness-watch.ts` reads each host on its own
  connection and generation (`server/src/agent/host-harnesses.ts`; on a Herdr TUI
  host Herdr's `integration.list` fills in only what the probe could not tell)
  and publishes changes; `fresh(connectionId)` reads one host again and answers
  with what it then publishes.
- Every view reads that one field: the University, its panels and the saved
  agent's editor (`web/src/world/colleges.ts`), the New agent dialog and Board
  (`launcher.catalog` / `launcher.readiness` and `world.core.catalog` list the
  published rows' harnesses and readiness, read again at the request's
  generation, through `publishedCatalog` in `server/src/rpc/launcher-probe.ts`;
  without the watch, or for another generation, the same union probed there)
  and `herdr-world harnesses` (`server/src/cli/world.ts`, grouping the rest by
  `harnessStatusText`: only a harness found missing is "Not installed"). The
  browser keeps every published `supports` field as sent; only a field an older
  service did not publish reads as its own registry's. Cross-surface test:
  `server/src/world/harness-list.test.ts` (a registry harness a Herdr's
  manifests omit, and a kind only core recognises). No view keeps a harness
  list of its own; per-feature lists still outside the registry move onto it
  under issue #1764.
- Adding a harness: its adapter and one registry entry, see the
  [world-adapters notes](../world-adapters/notes.md).

**Code:**

- `shared/hostHarnesses.ts`, `server/src/agent/host-harnesses.ts` and `server/src/world/harness-watch.ts` publish the folders with the harness. `server/src/cli/world.ts`, `web/src/world/ProfileEditor.tsx` and `web/src/world/town/TownUniversityCards.tsx` show skill and server labels from these rows. `server/src/world/world-cross-view.test.ts` checks publication.
- `server/src/agent/session-census-files.ts`, `server/src/agent/session-resolver.ts`, `server/src/agent/session-file-access.ts`, `server/src/agent/runtime-session-files.ts`, `server/src/agent/codex-session-watch.ts`, `server/src/agent/agent-sessions.ts`, `server/src/herdr-core/agent-sessions.ts`, `server/src/agent/claude-process-session.ts`, `server/src/agent/process-file-evidence.ts`, `server/src/agent/process-transcript.ts`, `server/src/agent/antigravity-session.ts`, `server/src/agent/grok-session.ts`, `server/src/agent/muse-session.ts` and `server/src/connections/agent-tab-title.ts` consume the registry's session roots. `scripts/chat-conformance.ts` checks the same roots.

- `server/src/world/snapshot.ts` (aggregate observation, per-host epoch fence, one
  publication revision for topology, hosts, settings, commands and grouping;
  `WorldPublication` in `snapshot-types.ts`)
- `server/src/world/snapshot-projection.ts` (one host's published topology,
  projected from its admitted read: bounds, presented rooms and watched panes)
- `server/src/world/snapshot-records.ts` (bounded record selection and coverage counts)
- `server/src/world/host-read.ts` (World's host read: each Herdr TUI host's four
  enriched lists, its navigation facts and the geometry of every admitted split
  and active tab up to the 2,048-tab bound, reused until an event; pane scroll is
  not published; session activity is the per-session maximum kept by
  `server/src/world/agent-activity-cache.ts`; slow turn times and activity follow
  the lists, `server/src/world/late-facts.ts`) and
  `server/src/world/host-watch.ts` (while a browser is connected, re-reads every
  ready host every five seconds and announces `world_invalidated` only when the
  revision advanced). Spaces shows the published host:
  `web/src/store/refresh.ts` projects it from the replica into the active and
  Inspector-held store slots and reads no runtime list; Spaces and creation draw
  the published geometry (`web/src/visibleTabLayout.ts` `publishedTabLayout`) and
  keep no layout, recency or Git status of their own; store tests serve
  `world.snapshot` through `web/src/store/testing/worldService.ts`
- `server/src/world/pull-request-watch.ts` (each room's pull request, 10.2: looked
  up on the room's own connection and generation when its branch first appears or
  changes and then every minute while a browser is connected; a failed lookup keeps
  the last one found, marked stale; only a changed pull request advances the
  revision) and `shared/worldPullRequests.ts` (`pull_requests` in each
  `world.snapshot`, bounded and parsed); Spaces' badges and menus read them through
  `web/src/world/worldPullRequests.ts`. The changed-file count is Git status's
  `changed` (`server/src/workspace/status.ts`); no view counts files. The worktree
  dialogs still ask for one room's pull request on demand, keeping no copy, until 14.1
- `server/src/world/observation-writes.ts` (the observation stage: each admitted host
  read records the spawn claims it witnessed, binds a legacy tab colour and proposes
  absent appearance for a fresh listing to confirm; `world.snapshot` itself writes
  nothing). `launcher.start` records the spawn claim it stamped at once
  (`recordLaunchSpawn` in `server/src/world/relations.ts`)
- `server/src/world/commands.ts` (World commands: compare-and-set, own connection and
  generation, settle only on a read that started after the acknowledgement)
- `shared/hostGrouping.ts` (runtime grouping at two levels: `hosts`, the machines
  every host list and count reads, including core identity aliases, first-runtime colour and generation-scoped file reach (probed by `server/src/host-access/reach.ts`, published by `server/src/service/world-commands.ts` and listed by `server/src/world/world-cli-ls.ts`), and `groups`, Town's buildings under "Group
  runtimes", each naming its host; World's host order, endpoint anchors and the
  view Town shows; derived in every `world.snapshot` reply, never stored)
- `shared/worldNames.ts` (one name per agent, terminal and tab, in its documented
  fallback order: an agent alone at a desk a person named takes the desk's name over
  its runtime's name and harness, and a default title (blank, a number, `Tab N`, the
  harness, or a desk title World derived: `label_derived_from: "room"`, set by
  `server/src/herdr-core/topology.ts` on a core folder room's desk) is no name;
  `withNames` adds `name` to every pane and tab row of each `world.snapshot` reply,
  never stored; a name stored through a World rename always wins (applied in
  `server/src/world/agent-records.ts`); `web/src/world/worldObject.ts` reads it
  through `web/src/world/worldNamed.ts` and derives none)
- `shared/worldFacts.ts` (the facts every view shows of a room, terminal and host,
  derived in every `world.snapshot` reply, never stored: `withFacts` adds `name` to
  each workspace row and `facts` to each pane row (kind, title, agent label and
  name, harness thread title, model, task summary admitted for its session,
  session identity, last activity, state labels, a core terminal's watch
  address); `hostAuthority` gives each connection's `authority` (ready,
  reconnecting or offline-stale, view-only reason, each kind's allowed actions);
  `herdr-world ls --json` lists them as `host_state`, room `name`, pane `title`
  and `task_summary`)
- `shared/agentStatus.ts` (one status: `withStatuses` adds `status` to every pane
  row; the stale rule in `publishedStatus`/`publishedCounts`, applied by
  `worldObject.ts`, `web/src/world/publishedRows.ts` and `world-cli-ls.ts`;
  `STATUS_ORDER`, `compareStatus` and `mostUrgentStatus` for every list and
  roll-up)
- `shared/needsYou.ts` (one needs-you set: open questions oldest first, placed only
  while the pane's occupant and generation match, then blocked agents on live hosts;
  `world-commands.ts` publishes it as `needs_you` and `world-service.ts` republishes
  it when a question opens or closes); browser side `web/src/world/worldNeedsYou.ts`
  (parse, `placedAsks`, `blockedLeaves`), `web/src/world/useWorldNeedsYou.ts` (the
  replica's set), `web/src/world/worldAskTargets.ts` (`useAsksForWorld`,
  `useNeedsYouLeafIds` for Board's Next); fixtures state a published set with
  `web/src/world/testing/needsYouFixture.ts`
- `shared/worldFinished.ts` (one finished, unreviewed set: done agents and idle
  agents whose turn ended, from Desk's records and the service's own reads in
  `server/src/world/world-finishes.ts`, minus reviewed stops; `world-commands.ts`
  publishes it as `finished` and republishes on a Desk review mark through
  `deskChanged`). `withFinishedStatuses` publishes each finished agent's row
  and room counts as `done` on both runtimes until it is reviewed, so Town,
  Board, Spaces and the CLI agree (`server/src/world/snapshot.ts`). `WorldFinishes` saves a herdr-core agent's turn (working,
  waiting, or finished and not reviewed) through `storage.agents.saveTurns`
  (`server/src/storage/agent-turns.ts`), so after a restart or reconnect World
  publishes the same state once a read at the new generation shows the same
  program (the pane's restart-stable `core_program`, from
  `server/src/herdr-core/occupant.ts`, not the occupant fingerprint whose
  occupancy token is per mirror) and session in that terminal; a herdr-core
  turn first read done finishes at that read; Herdr TUI turns start afresh, as
  Desk's marks keep theirs. `WorldFinishes` is owned by
  `server/src/features/desk/service.ts` and also gives a blocked herdr-core agent its waiting start
  (`waitingSinceOf` into `shared/needsYou.ts`) and holds review marks of
  finishes Desk has no stop for: such an entry carries `review`, and
  `world.desk.review` with its `seen:` stop goes to `reviewFinish`
  (`server/src/features/desk/rpc.ts`), which first requires the owning
  manager's ready lease at the identity's generation (TUI or core); browser side
  `web/src/world/worldFinished.ts` (parse), `web/src/world/useWorldFinished.ts`
  (the replica's set), `web/src/world/finishedReview.ts` (Mark reviewed by a
  published stop, called first by `markReviewed`; a shown report's stop
  that is not the published one marks nothing), `web/src/world/shownReport.ts`
  (`currentReviewStop`: the published stop is the agent's current stop) and
  `web/src/world/town/townWaiting.ts` (Town's and Board's reception order and
  finished agents over the office projection); `ls --json` marks
  `finished: true` and lists `reception` (`worldReception`, the same queue)
  and the open questions `asks` (each with `at` and its placed pane, if any),
  each room's and town building's `needs_you` (`needsYouOnPanes`,
  `needsYouOn` in `shared/needsYou.ts`) and a building's `unreachable_rooms`;
  fixtures state it with `publishedFinished` in
  `web/src/world/testing/needsYouFixture.ts`
- `shared/worldTaskRuns.ts` (one task run per terminal: Herdr metadata tokens
  `world_task*` or herdr-core labels `herdr-world.task-*`, read by
  `taskRunOf`; `server/src/herdr-core/topology.ts` carries core labels into pane
  tokens) published as `task_run` in `shared/worldFacts.ts`; a failed run is a
  finished entry with `task: true` in `shared/worldFinished.ts` (no review mark;
  stale host leaves). Tasks come from `shared/projectTasks.ts`
  (`package.json`, `.vscode/tasks.json`), read on the room's host by
  `server/src/world/project-tasks.ts` (also the report wrapper and the fix
  prompt) and started by `server/src/rpc/world-tasks.ts` (`world.task.list|run|fix`,
  bound to the room's connection and generation). Browser side
  `web/src/world/worldObject.ts` (`taskRun`), `web/src/world/publishedRows.ts`
  (`publishedTaskRun`), `web/src/world/ProjectTasks.tsx` (Run dialog, Run again,
  Ask agent to fix, `TaskRunBadge` on Town desks, Board cards and Desk);
  `ls --json` gives each pane's `task_run`.
  Run again on herdr-core types its line with `typeInShell`
  (`server/src/herdr-core/input-check.ts`), only in the terminal's own idle
  shell. Ask agent to fix leaves its message for the agent's Chat box in
  `web/src/components/chat/chatHandoff.ts`.
- `shared/worldPins.ts` (one pin per tab and room, as card keys: World's own in
  Board `layout.desk_pins` for Herdr TUI tabs and every room, a core tab's from its
  shared `herdr.pinned` label; parsed and bounded), `server/src/service/world-pins.ts`
  (publishes `pins` in each `world.snapshot`, checks and sends `pinned` commands:
  a Herdr tab or room pin is stored, a core tab pin is the label write settled by
  the next admitted read); the Bin's keep rule asks the service
  (`tabPinned` in `world-commands.ts`, read by `server/src/rpc/bin.ts`), never the
  view; browser side `web/src/world/worldPins.ts` (sets and hooks every view reads;
  the one-time upload and retirement of `tabPins.v1` and `workspacePins.v1`),
  `web/src/world/deskPins.ts` (Town's desk pins and `leafPinnedBy`, pure),
  `web/src/world/useDeskPins.ts` (hooks; Town's own pin rank stays
  `saveDeskPinOrder`); Board's tab cards follow the published pin
  (`followWorldPins` in `BoardView.tsx`) and its old tab-card pins are pinned
  through World once
- `shared/worldAppearance.ts` (one colour and look per agent and place:
  `world-commands.ts` publishes it as `appearance`, republished when a Board save or
  profile change alters it; `server/src/service/world-appearance.ts` reads each
  seated agent's own colour, look and status from its record first, then the saved
  Board rows and profiles; the browser replica keeps unchanged parts' objects;
  Town, Board and Spaces look values up, Apartments lists each resident's
  `shown_look`)
- `shared/worldInterest.ts` and `server/src/world/relations.ts` (`interest` and
  `relations` in each `world.snapshot`, republished when a Board save changes
  them; read by `web/src/world/useAgentInterest.ts`, `web/src/world/relations.ts`
  and chimes, toasts and notices through `interestAllows` in `shared/chimes.ts`;
  fixtures publish them with `web/src/world/testing/relationsFixture.ts`)
- `server/src/service/world-interest.ts` (an agent's Watching / Muted / Focused
  as the `interest` field of `world.command`, kept under the agent's seat; sent
  by `interestThroughWorld` in `web/src/world/worldCommands.ts` from
  `web/src/components/AgentInterestButton.tsx`)
- `shared/worldGroups.ts` (`groups` in each `world.snapshot`: Team, Pod, room and
  desk views and the teams the relations join; read by
  `web/src/world/groups/useGroups.ts`, which joins open pull requests with
  `withGroupWork` in `shared/groupViews.ts`, and by Town through `useRelations`
  and `web/src/world/town/townTeams.ts`)
- `server/src/world/setting-commands.ts` ("Group runtimes" and Spaces' manual
  agent order as `world.command`s:
  one `setting change` entry in the ledger history, written as accepted before the
  setting and replaced by stored or failed; an entry a failed write or restart leaves
  accepted is settled by the next command or start, as uncertain when the value held
  is not the one asked for; an agent order based on one that has changed since is
  refused and recorded nowhere)
- `shared/worldAgentOrder.ts` (the `agentOrder` setting: `connection/pane`
  entries, bounded; one connection's order read and replaced, the others kept)
- `shared/worldProfiles.ts` (the published `profiles`: the Town master and each
  published terminal's launch profile, derived from the terminal settings and
  catalogue; `legacyTownMasterTarget` picks the one agent a retired browser name
  names)
- `server/src/service/world-commands.ts` (one publication for settings and commands,
  with `host_grouping` derived from the catalogue, setting and staleness;
  room rename on Herdr and core; each accepted
  command and its outcome recorded in
  the ledger history, unsettled ones settled as uncertain after a restart; a
  runtime's own agent rename recorded with the runtime as actor);
  `server/src/service/world-setting-history.ts` (the history entry of a setting
  change and of a runtime's own rename)
- `server/src/service/connection-runtime-factory.ts` (builds each Herdr
  connection's runtime for `world-service.ts` and routes what it reports to
  World's revision, the Board, alerts and browsers)
- `server/src/service/world-colours.ts` (host, room and tab colours, a tab's status
  text and an agent's look as `world.command` fields, committed to World's store:
  the agents seated there own the value on their records, so it follows them
  across a native Herdr move);
  `server/src/service/world-command-history.ts` (each command's history entry, under
  the CLI caller when the CLI asked: `herdr-world colour` and its undo,
  `server/src/world/world-cli-appearance.ts`, where `herdr-world undo` takes back
  any World command as a new command expecting the value it left, and a setting
  change through `undoSetting` in `world-commands.ts`; refused when the fact changed
  since, the host reconnected or World has not yet seen it take effect)
- `server/src/service/world-moves.ts` (a desk's room and an agent pane's desk as
  the `placement` field: the move runs on the entity's own lease through the
  per-host queue, `server/src/world/desk-move.ts` and `town-move.ts`; the first
  read after it settles the command with where it is)
- `shared/worldOrder.ts` and `server/src/service/world-order.ts` (a host's room
  order and a room's desk order as the `order` field: the whole order as shown,
  checked against Herdr's on the entity's own lease, applied with
  `workspace.move`/`tab.move` through a per-host queue and settled on the next
  read; `spots_follow` moves Board's Town spots with the rooms; herdr-core
  refused)
- `server/src/service/world-rename.ts` (tab and agent renames: the agent record,
  then its seat's Herdr tab label or core `where` caption; a plain Herdr tab by
  `tab.rename`; a plain core tab refused; nothing written except on a command;
  `automaticExpected` lets Herdr's agent tab auto-rename
  (`server/src/connections/tab-auto-rename.ts`) submit its names as World
  rename commands under the actor "Agent tab auto-rename", refused when a
  person named the tab in World)
- `server/src/rpc/world.ts` (`world.snapshot`, `world.command`, World verbs;
  `world.town_master.set {legacy_name}` uploads a retired browser Town master
  name, matched on the service and never replacing a holder)
- `server/src/verbs/registry.ts`
- `server/src/verbs/rpc.ts` (verb tiers; the browser sends no runtime-tier write:
  host actions go through `world.act` (`shared/worldActions.ts`), the terminal
  session is the `terminal` tier)
- `server/src/verbs/evidence.ts` (command evidence stages)
- `server/src/world/world-ledger.ts` (history entries; `changes` is never trimmed
  automatically, only by the user's clear in the History panel)
- `server/src/world/world-history.ts` (the History panel's page, each entry's undo
  refusal shared with `herdr-world undo`, and the clear the user chooses),
  `shared/worldHistory.ts`; methods `world.history.get`, `world.history.undo` and
  `world.history.clear` in `server/src/world/world-cli-service.ts`; the panel is
  Settings → This World → History (`web/src/settings/pages/HistoryPage.tsx`,
  `web/src/world/worldHistory.ts`), read again on `world_ledger_changed`
- `server/src/rpc/world-launch.ts` (`world.launch`, the one agent launch route
  (11.2): the core launch or the Herdr launcher on the room's own connection and
  generation, its outcome a history entry through `recordRuntimeChange`; the reply
  carries `created`, the terminal it started on that connection and generation)
- `server/src/rpc/world-create.ts` (`world.create`, the one room and tab creation
  route (11.2): on Herdr the folder check, `workspace.create` or `tab.create` on
  that connection, from the browser's own terminal session when the view names one,
  and a new tab's "Tab N" name; on herdr-core a room in the app document or a
  plain shell; its outcome a history entry) and `shared/worldCreated.ts` (the
  qualified `created` reply); every view calls it through
  `web/src/world/worldCreate.ts` (the store's tab and room creation, the New room
  dialog and the launcher's core shell); web tests serve it through
  `createLikeWorld` in `web/src/store/testing/worldService.ts`
- `server/src/world/world-cli.ts` (`history`, `undo`),
  `server/src/world/world-cli-ls.ts` (`ls` with the published groups, each
  desk's and pane's published `name`, `pinned` on each pinned room and tab, and
  each connection's `agent_order` and each pane's published `profile` and
  `town_master` in `--json`),
  `server/src/cli/world-ls.ts` (`ls` human output by group: rooms, desks and their
  agents by name)
- `server/src/rpc/bridge.ts` (refuses a plain "Group runtimes" settings write; only
  the browser's one-time only-if-absent offer passes; refuses any plain agent order
  write)
- `server/src/storage/catalog.ts`
- `web/src/world/runtimeStore.ts` (browser replica: adopts only newer revisions, holds
  pending values; today also the browser builder; `useWorldPanes` and
  `worldPaneName` give Spaces' terminal, tree rows, mobile controls and Inspector
  the published pane names)
- `scripts/check-world-reads.ts` (room and tab `runtime_label` allowance is zero;
  every display, menu, toast and search uses the published `name`, including
  `components/CommandCombobox.tsx`, `TabBar.tsx`, `MobileControls.tsx`,
  `paneJump.ts`, `workspaceTreeBadges.ts` and `store/notifications.ts`.
  Board's `board/boardRoom.ts` projects those names into its card `label`;
  inline `world-read-allow runtime_label: <reason>` comments identify published
  projections, prompt/Settings tabs or wire validation, never a display fallback.
  Literal per-view harness name/colour tables also fail; brand-logo paint is
  annotated separately. `shared/harnessLabels.ts` remains the one display table)
- `web/src/world/runtimeHooks.ts` (`useWorldRoomNames`: Ranger catalogs and task
  room references read the replica's room names on their connection and generation,
  never the catalog's runtime label); `web/src/world/worldTerminalPresentation.ts`
  (`terminalPlace`) supplies App's three terminal presentations with the same
  published room name and their existing qualified identity
- `web/src/world/publishedRows.ts` (React-free reads of one connection's published
  rows for components that hold a pane: room `name`, tab `name`, pane name and
  `status` through `publishedStatus`, `unknown` on a stale host; hooks
  `useWorldRoomName`, `useWorldPaneStatus` and `useWorldPublishedHost` in
  `web/src/world/runtimeHooks.ts`. Chat's Now bar, session tools, History, the
  session preview, the Inspector's agent context and its pane map read these,
  never a runtime label or `agent_status`; `publishedPanes` gives Spaces' store
  (`web/src/store/refresh.ts`) a host's rows with the stale rule applied, so its
  tab rows, tab chips, ordering, notifications, Chat and the command box read
  `status`, `unknown` on a stale host, and going stale never reads as a finished
  task; World's object gives each leaf's `pane` row the same status, which the
  navigator's tree reads; `publishedPaneStatus` reads World's current row for
  the terminal first, so an open agent menu or Chat window holding an older row
  shows the current status)
- `web/src/world/runtimeDecode.ts` (decodes one published connection)
- `web/src/world/worldReplica.ts` (published World and pending values in the replica)
- `web/src/world/worldCommands.ts` (browser side of World commands; room and tab
  rename, `pinThroughWorld`, `placeThroughWorld` for Town's and Board's desk and
  agent moves, `orderThroughWorld` for room and desk order from every view and
  `web/src/world/herdrOrder.ts`, "Group runtimes")
- `web/src/world/worldAgentOrder.ts` (Spaces' agent order: the published setting
  with this browser's pending order in place, a drag as a setting command, and the
  one-time upload of `agentOrder.v1`)
- `web/src/world/useWorldProfiles.ts` (the published `profiles` for chimes,
  Sounds, the agent-settings profile link (`web/src/world/profileLink.ts`), Town
  and Board); `web/src/world/town/legacyTownMaster.ts` (the one-time upload of
  the retired browser Town master name)
- `web/src/store/uiSettings.ts` (settings read from the World publication)
- `web/src/world/worldObject.ts` (`readWorldObject` indexes the published rows
  into hosts, rooms and terminals for every view and derives no fact; only this
  browser's focused host and its own link health are its own, the latter as
  `unreachedAuthority` from `web/src/world/runtimeStore.ts`); fixtures publish
  their rows by the service's rules with `web/src/world/testing/publishedNames.ts`
- `web/src/worldHosts.ts` (reads the published grouping: `hostGroupOf`,
  `hostGroupRows`, `groupByRuntime` in published order; `buildingGroupOf`
  gives Board's zones Town's buildings)
- `shared/hostGrouping.ts` `standingRuntimes` (which runtimes Town draws, in which
  building; `herdr-world ls` publishes it as `town.buildings`)
- `web/src/world/town/townBuildings.ts` (Town's rendering adapter over it)
- `web/src/world/deskOtherHostsModel.ts` (Desk's other-host summaries by group)
- `server/src/world/world-cross-view.test.ts` (cross-view test: one snapshot, every
  view and the CLI; facts so far: grouping, agents, names, renames, status,
  needs you, pins, colours, one agent, relations and interest, groups, moves,
  order, agent order with undo, profiles, reads never write, published facts)
- `quint/world-write-path.qnt`, `quint/world-write-path.ts` (maintained write-path model
  and its replay adapter; `verification/contracts/world-write-path.md`)

**Pitfalls:**

- An acknowledgement is not an observation: World's value for a runtime fact comes
  only from a read that started after the acknowledgement.
- A fix that works in one view is not a fix; add the fact to the cross-view test.
- The cross-view test lives under `server/src` because the web type check targets
  ES2020 and cannot load the service modules; it imports only `.ts` view modules.
- Terminal input and output are not World facts.
- A stale host's cached snapshot is published unchanged (going stale re-sends no
  topology); read its statuses through `publishedStatus`, never the raw row.


## Desktop app publication (#1993)

The active [app-view-publication change](../../changes/app-view-publication/proposal.md)
adds kind-first desk moves and held reads. `agent move TARGET DESTINATION` and
`pane move TARGET DESTINATION` retain the desk's connection and generation;
`--allow-close-room` confirms a last-desk move, `--expected-room` retains its source.
Use `ls --after REVISION --wait-ms 30000 --json` for one completed response on a
change or an explicit unchanged timeout. `board show --json` reads the saved
layout/folds, notes, strings, drawings, elements and zones. New fields retain
contract version 1; removals or semantic changes increment it. These reads expose
no requests, reports, questions or terminal lines and afford only terminal opening
and desk movement to app consumers.

Code: `server/src/world/world-cli-move.ts`, `server/src/world/revision-wait.ts`,
`server/src/world/world-cli-ls.ts`, `shared/deskColumns.ts`,
`shared/deskPublication.ts`, `shared/elements/index.ts`,
`shared/elements/actions.ts`, `server/src/world/host-read.ts`,
`server/src/service/world-moves.ts`, `server/src/world/snapshot.ts` and
`web/src/world/DeskView.tsx`. Desk displays the published column, reviewed mark,
order and since time; its existing text reads still supply card content.
No new store or data file is introduced.

Read-path helpers: `server/src/world/world-cli-read.ts`,
`server/src/cli/world-app-args.ts` and `server/src/world/snapshot-view-facts.ts`
keep transport grammar, held reads and pane/agent publication outside the
existing bounded entry-point files. `web/src/world/deskPublished.ts` indexes
columns for Desk without routing from browser state.

Per-connection `desk_columns` and `pane_actions` are published beside runtime
topology, which retains its observation token across side-fact/lifecycle updates.
`web/src/world/runtimeDecode.ts` parses the column records;
`web/src/world/observationBase.ts` retains equal metadata and topology;
`web/src/world/worldObject.ts` indexes the published columns separately from
room topology. `web/src/world/deskPublished.ts` joins them to Desk's leaves;
rank or review changes never prepare unrelated Town or Board rooms.
