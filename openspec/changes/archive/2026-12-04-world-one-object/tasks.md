## 1. Design (this change)

- [x] 1.1 Proposal, design, [sources](/openspec/specs/world-model/sources.md), [audit](../../../specs/world-model/audit.md) and the
  `world-model` spec delta.
- [x] 1.2 Design-stage Quint model of the write path, now maintained as
  [`quint/world-write-path.qnt`](../../../../quint/world-write-path.qnt) (task 4.3).

The steps up to 5.1 landed as separate PRs. The remaining steps land as one
integration PR on `feature/owo`, one commit per task. Each leaves the branch working
and moves at least one fact fully onto the World path: derived on the
service, read by every view and the CLI from World, written through a World command,
and recorded in history. Each step deletes the view code it replaces and adds its
fact to the cross-view test created in step 2, which checks one snapshot against
Town, Desk, Board, Spaces and the CLI.

## 2. Grouping

- [x] 2.1 Run the host-group derivation (`worldHostGroups`, `hostGroupOf`,
  `runtimeGroupKey` from `web/src/worldHosts.ts`, moved to `shared/`) on the service
  from the `ui.runtimeGrouping` setting. `world.snapshot` carries the groups and each
  host's group under the World revision.
- [x] 2.2 Town buildings, the hosts control, Desk, the navigator, Board and CLI `ls`
  read the published groups. Delete Town's own grouping
  (`web/src/world/spatial/hostGroups.ts`) and the `?townBuildings=` override; the hosts
  control follows the setting. A grouping change gets a history entry. Add the
  cross-view test with grouping as its first fact.
  Delivered: `shared/hostGrouping.ts` derives `host_grouping` (groups in World's host
  order, endpoint anchors and the view Town shows) in every `world.snapshot` reply;
  nothing about it is stored. `spatial/hostGroups.ts` keeps only the rendering adapter.
  An explicit change is a `world.command` on the setting, recorded in
  `ledger_changes`; regrouping from topology records nothing. The cross-view test is
  `server/src/world/world-cross-view.test.ts`.

## 4. Commands, fences and room names

- [x] 4.1 Command records on the service: command ID, entity, field, expected value,
  states (`accepted`, `stored`, `sent`, `observed`, `refused`, `failed`, `uncertain`),
  history entries in `ledger_changes` for every actor, and the commands in progress in
  `world.snapshot`.
- [x] 4.2 The per-host epoch fence in `server/src/world/snapshot.ts`: an
  acknowledgement or source event moves the epoch on; a read is applied only if it
  started after the newest applied read and in the current epoch.
- [x] 4.3 Move `write-path.qnt` into `quint/` with an adapter over 4.1 and 4.2, a
  coverage entry and the full verification gate
  ([contract](../../../../verification/contracts/world-write-path.md)).
  Commands, settled outcomes and history reuse the World ledger; no table, column
  or data file is added. Topology, hosts and the settings World derives from are
  published under one revision, which also moves when only a command settles.
- [x] 4.4 The browser replica's pending values, shared by every view in the browser.
- [x] 4.5 Room names: one rename command for Herdr and core rooms. Town, Board, the
  command bar, the context menu and the CLI use it; delete the direct
  `workspace.rename` calls (`web/src/store.ts`, `web/src/store/operations.ts`,
  `web/src/world/roomRenameClose.tsx`). Split 4.1–4.3 and 4.4–4.5 into two PRs if
  they pass 300 lines; the first then moves the grouping setting onto command records.
  Delivered in one PR; the CLI has no room rename yet, and synthetic preview scenes
  keep their own scene call.

## 5. Agent and tab names

- [x] 5.1 One name per agent, desk and tab, derived on the service from the agent
  record and the runtime label. Delete the eight view rules listed in
  [audit.md](../../../specs/world-model/audit.md#name), including Inspector's own format.
  Delivered: `shared/worldNames.ts` names every pane and tab row of each
  `world.snapshot` reply (`name`) in one documented order, for every harness and both
  runtimes; the agent record's name is its seat's. Nothing is stored. Town, Desk,
  Board, the Inspector, Needs you, Code, Memory, search and `herdr-world ls` (JSON
  and human) show it; the eight rules, the two desk-label fallbacks and Inspector's
  `name-harness` format are deleted. Spaces' terminal, Inspector, tree rows and tab
  chips read the published name (`useWorldPanes`); the browser derives none, and test
  fixtures that stand in for the service are named by its rule in test support
  (`web/src/world/testing/publishedNames.ts`). Names are fact 3 of the cross-view
  test, which renders the Spaces row itself. Follow-up #1709 retires the remaining
  runtime-label display reads and default-title rules, including messages, menus,
  phone controls and the command box; the raw-label ratchet allowance is zero.
  An agent alone at a desk a person
  named takes the desk's name over its runtime's default and its harness (#1599).
- [x] 5.2 Tab and agent renames go through the record and its runtime mirror
  (`world-agent-identity` task 8.2). Delete the direct `tab.rename` calls in
  `web/src/store.ts`, `web/src/store/operations.ts` and `web/src/world/BoardView.tsx`.
  Delivered: `world.command` takes `tab` and `agent` entities
  (`server/src/service/world-rename.ts`). An agent, or a tab that seats one agent,
  is renamed on its record (`name`, settled `stored`), then on its seat's runtime
  name: `tab.rename` on that Herdr connection, or the core `where` caption. A
  runtime name that changes later is a rename made in the runtime: the record
  follows it and history names the runtime. Any other Herdr tab is renamed on Herdr
  and settled by the next read; any other core tab is refused (Herdr's shared layout
  names it). Tab bar, command bar and the appearance editor use
  `renameTabThroughWorld`; `world.appearance.rename`, `store.renameTab` and Board's
  rename after create are deleted (Board names the tab in `tab.create`). The
  numbered "Tab N" label written right after a create stays part of creation (task
  11.2). The CLI has no rename yet. Renames are fact 4 of the cross-view test.

## 6. Pins

- [x] 6.1 One pin per entity (the `world-single-model` decision), following the
  runtime's native pin where it has one (core favourite). Desk pins, Board card pins
  and Spaces tab pins read it; the browser's `tabPins.v1` is uploaded once and retired.
  Delete Board's favourite-copying effect and the Bin's mixed keep rule.
  Delivered: the service publishes `pins` in `world.snapshot` (`shared/worldPins.ts`,
  `server/src/service/world-pins.ts`), keyed by card key. A core tab's pin is its
  shared `herdr.pinned` label; a Herdr TUI tab's is World's own, in Board
  `layout.desk_pins` under the anchored key. Every view pins through `world.command`
  (`pinned`): a TUI pin settles `stored`, a core pin by the next admitted read.
  Town's desks, Board's tab cards, Spaces' tab bar, phone sheet and close guards,
  and `herdr-world ls --json` read the published pin; the replica shows a pending
  pin over it. `tabPins.v1` and Board's own tab-card pins are pinned through World
  once, then retired (kept while World refuses). Board's favourite-copying effect
  and the view's keep rule are deleted: the Bin asks the service whether the tab is
  pinned and ignores the view's `preserve_tab`. Town's rank of pinned desks stays
  Town's own layout. Pins are fact 7 of the cross-view test.
- [x] 6.2 Room pins: `workspacePins.v1` the same way.
  Delivered: a room's pin is World's own, in the same store under the room's card
  key, published in `pins.rooms` and changed by `world.command`. Spaces' room list,
  menus and worktree grouping read it; `workspacePins.v1` is pinned through World
  once, then retired. A Board workspace card "pinned in place" stays Board
  placement (task 9). Room pins are part of fact 7 of the cross-view test.

## 7. Status, attention and counts

- [x] 7.1 One status mapping, one stale rule and one status order on the service. Delete
  the seven rank tables and the Spaces status map listed in the audit.
  Delivered: `shared/agentStatus.ts` holds the mapping (any case), the stale rule and
  the order blocked, done, working, idle, unknown; the service publishes `status` on
  every pane. A stale host's cached rows are published unchanged and read as
  `unknown` where the World object and `ls` read them. The seven rank tables, the
  Spaces map and Board's stale rule are gone; Spaces and notifications still read
  runtime rows until 10.1, through the shared mapping. Status is fact 5 of the
  cross-view test.
- [x] 7.2 One "needs you" set and one set of counts on the service. Desk, Board, Town,
  the other-hosts list, notifications and web push read them.
  Delivered: `shared/needsYou.ts` holds the rule; the service publishes `needs_you`
  (entries, count, per-connection counts) in every revision and republishes it when a
  question opens or closes. Questions are placed only while the pane's occupant and
  generation match, otherwise unplaced; blocked agents count only on live hosts. The
  browser reads it through `useWorldNeedsYou`; Needs you, Desk and Board marks, Board's
  Next, Town reception and counts, the other-hosts list and `ls` read it, and the five
  view-side definitions are gone. Status tallies (done, working, a room's most urgent)
  count the published statuses in the one order. Notifications and web push announce
  the same transitions through the shared status mapping. The Review lane stays on
  Desk's reviewed records. Needs you is fact 6 of the cross-view test.
- [x] 7.3 One reception order and one finished, unreviewed set on the service;
  delete the page-local waiting and finish trackers.
  Delivered: `needs_you` carries when each blocked agent started waiting, and
  each `world.snapshot` carries `finished` (`shared/worldFinished.ts`): agents
  their runtime reports done, or idle after a turn ended that Desk's service
  saw (Herdr TUI) or `server/src/world/world-finishes.ts` saw (both runtimes),
  minus the ones whose current stop Desk marks reviewed; a review mark
  republishes. A blocked herdr-core agent, whose runtime reports no activity
  time, waits from the service's first read that showed it blocked. A finish
  Desk has no stop for (herdr-core) is published with a `review` stop, and
  `world.desk.review` with that stop marks it in `world-finishes.ts`, qualified
  by generation, terminal, session and occupant. Town's queue and rail, Board's
  facts and `ls` (`finished: true`, and the ordered `reception` queue) read it
  through `web/src/world/spatial/waiting.ts` and `worldReception`; Town's and
  Board's `blockedSince` maps, the scene's blocked map and
  `town/townFinished.ts` are deleted. Known limit: what the service saw of a
  herdr-core agent (its finish, waiting start and review mark) lives in memory
  and is lost on a service restart. Cross-view case "reception".

## 8. Interest, relations and groups

- [x] 8.1 Relations and effective interest derived on the service. Toasts and system
  notifications honour interest, as chimes do.
  Delivered: each `world.snapshot` carries `relations` (spawn and Team relations
  over the saved Board relations and the listed hosts,
  `server/src/world/relations.ts` `publishedRelations`) and `interest` (each
  terminal's effective value, its own override and description, every stored
  Team or Pod intent and whether a focused agent is reachable,
  `shared/worldInterest.ts`); a Board commit that changes them republishes.
  Town's and Board's relation lines, the Inspector's Watching / Muted / Focused
  control, the groups window's intent, chimes, toasts and system notifications
  read the published values (`shared/chimes.ts` `interestAllows`); the browser
  derivation in `web/src/world/relations.ts` and `useAgentInterest.ts` is
  deleted. Cross-view fact 10. An agent's Watching / Muted / Focused is the
  `interest` field of `world.command` on the agent
  (`server/src/service/world-interest.ts`, `web/src/world/worldCommands.ts`
  `interestThroughWorld`): World refuses a choice that changed since the view
  showed it, keeps it under the agent's seat, records it in history and undoes
  it from the CLI; the Inspector's direct Board patch is deleted. Known limits:
  a Team or Pod intent is still written as a Board patch (`group.interest`), not
  a World command; Town and Board still look up each relation's place in the
  World object they draw.
- [x] 8.2 Town teams and the groups window read the published groups; delete the
  per-view derivers and Town's team merge.
  Delivered: each `world.snapshot` carries `groups` (`shared/worldGroups.ts`):
  every Team, Pod, room and desk view and the teams the published relations
  join, derived once with the relations and interest. The groups window and
  Town Summary read the published views (`useGroups`), Town draws World's teams
  (`townTeams` keeps only the desk mapping and per-pair links); the browser's
  `buildGroupViews` call and Town's own union-find are deleted. Cross-view fact
  11. Known limits: published views carry no work; the groups window joins its
  open pull requests from World's sources (`withGroupWork`) until task 10.2;
  `herdr-world group list` builds the same views on the service with the same
  function from the same Board document rather than reading the publication;
  room and desk projections enlarge the snapshot.

## 9. Placement and order

- [x] 9.1 Desk and pane moves become World commands (multi-step ones as outbox jobs),
  replacing runtime-tier `town.move_desk` and `town.move_pane`.
  Delivered: a desk's room and an agent pane's desk are the `placement` field
  of `world.command` (a tab's value is its room, a pane's its tab). World
  checks the place the view shows, records the command in its history before
  the first step, runs the move on the entity's own connection and generation
  through the per-host move queue with rollback (`server/src/service/world-moves.ts`
  over `desk-move.ts` and `town-move.ts`, the runtime refusing a desk or pane
  that left the place World checked), and settles it on the first read after
  the move with where it is. Town and Board send it through
  `placeThroughWorld` (`web/src/world/worldCommands.ts`) and follow the
  published command; a reload or restart before it settles reads as uncertain.
  The `town.move_desk` and `town.move_pane` verbs are deleted. Cross-view fact
  12. Known limits: the job record is World's command record in the change
  history, not an outbox effect, so a service restart mid-move settles it as
  uncertain instead of resuming it; herdr-core moves stay `world.core.move`;
  group moves (`world.agent.move`) and handoffs keep their own service verbs
  over the same queue; Board's tab move qualifies by the destination room's
  connection and generation.
- [x] 9.2 Room and tab order through World commands; delete
  `web/src/world/herdrOrder.ts`'s own listing and the optimistic copy in
  `web/src/store.ts`. Agent order moves from `agentOrder.v1` into World. Board's room
  placement rule moves to the service.
  Delivered: a host's room order and a room's desk order are the `order`
  field of `world.command`, the whole order as the view shows it
  (`shared/worldOrder.ts`). World re-reads Herdr's order on the entity's own
  connection and generation, refuses one that changed since, applies the
  steps with `workspace.move`/`tab.move` through a per-host queue
  (`server/src/service/world-order.ts`) and settles on the first read after
  them. Town, Board, Spaces and `herdr-world town desk move` send it through
  `orderThroughWorld` (`web/src/world/worldCommands.ts`); `herdrOrder.ts`
  builds the order from the replica, and the store's `moveTab`,
  `moveWorkspace` and optimistic tab copy are deleted. With
  `spots_follow`, the service moves Board's Town spots with the rooms in the
  same command. Spaces' manual agent order is World's own `agentOrder`
  setting (`shared/worldAgentOrder.ts`, settings.json), published with World's
  settings and changed by a setting `world.command` that World refuses when
  the order changed since the view showed it; a browser's `agentOrder.v1` is
  uploaded once through World and then removed
  (`web/src/world/worldAgentOrder.ts`), and `herdr-world ls --json` lists each
  connection's `agent_order`. Cross-view facts 13 and 14. Known limits:
  herdr-core keeps no room or desk order (World refuses there; Town pins
  arrange core desks); the agent order is keyed by connection and pane until
  Spaces reads agents from the replica (10.1).

## 10. Spaces on the replica

- [x] 10.1 Spaces reads rooms, tabs, panes, agents and git status from the replica;
  delete its own refresh (`web/src/store/refresh.ts`).
  Delivered: `world.snapshot` carries every host's full topology, git status,
  activity and navigation facts, and the geometry of split and active tabs
  (`server/src/world/host-read.ts`); pane scroll is left out, so output never
  advances the revision. `refresh.ts` no longer reads a runtime: it projects the
  replica's host into the active and Inspector-held store slots. The browser's
  focused interest (`focusedInterest.ts`), the service's focused acquisition and
  its `world_agent_activity` pushes are deleted; World's host watch
  (`server/src/world/host-watch.ts`) re-reads every ready host every five seconds
  while a browser is connected and announces only a changed revision, and runtime
  writes announce their own. Geometry covers every admitted split or active tab
  up to the 2,048-tab bound; views keep no layout of their own and draw an unread
  tab provisionally. Session activity is the service's per-session maximum
  (`server/src/world/agent-activity-cache.ts`); browsers keep no recency history,
  and Git status reaches Spaces only through the publication. The per-space
  8-tab/16-pane numbers are reservations within the 512-room, 2,048-tab and
  4,096-pane caps, so no bound changed; a host at those caps publishes in full and
  an unchanged host is confirmed without its snapshot. Requirement delta:
  `specs/runtime-federation/spec.md`. Cross-view fact "spaces". The direct list reads left outside Spaces (the
  worktree dialog and `herdrOrder.ts`) move with 14.1.
- [x] 10.2 PR summaries, changed-file counts and usage come from the service; retire
  `pullRequestSummaries:v1` and Town's separate usage cache.
  Delivered: each `world.snapshot` carries `pull_requests`
  (`shared/worldPullRequests.ts`): World's pull request watch
  (`server/src/world/pull-request-watch.ts`) looks up each worktree room's pull
  or merge request on that room's own connection and generation, when its branch
  first appears or changes and then every minute while a browser is connected; a
  failed lookup keeps the last one found, marked stale, and only a changed pull
  request advances the revision. Spaces' badges and menus read the published ones
  (`web/src/world/worldPullRequests.ts`); `web/src/pullRequestCache.ts`, its
  `pullRequestSummaries:v1` key and the browser's sidebar poll are deleted. Git
  status publishes `changed` (distinct changed files) and the tab bar, rows and
  Inspector read it instead of counting. Usage stays a service read rather than a
  snapshot field (it changes every turn, and a revision resends the object): every
  usage view, Town's places included, reads through one shared
  `ServiceUsageRead` per request (`web/src/world/usage/usageStore.ts`), and Town's
  own usage cache is deleted. Cross-view fact "pull requests". Known limits: the
  worktree dialogs still ask for one room's pull request on demand (no copy kept)
  until 14.1; the groups window's work items come from World's sources, not room
  pull requests.

## 11. Creation and launch

- [x] 11.1 Reading the snapshot no longer writes, and the launch command records the
  spawn claim.
  Delivered: `world.snapshot` (`server/src/rpc/world.ts`) only replies. World's
  observation stage (`server/src/world/observation-writes.ts`, run from each admitted
  host read in `composeWorldCommands`) records the spawn claims a read witnesses,
  binds a legacy tab colour and proposes absent appearance for a fresh listing to
  confirm. `launcher.start` records the claim of the agent it stamped at once
  (`recordLaunchSpawn`); a later read of the same stamp adds nothing. Fact 16 of the
  cross-view test.
- [x] 11.2 Room and tab creation and agent launch become World commands (outbox jobs
  where they take several steps). One Herdr-or-core route on the service; delete the
  launcher dialog's second route (`launchAgent` choosing `launcher.start` or
  `world.core.launch` in `web/src/world/agentProfiles.ts`).
  Delivered: agent launch: every view's `launchAgent` sends one `world.launch` on
  the room's connection and generation (`web/src/world/agentProfiles.ts`); the
  service runs it on that host's runtime, the herdr-core launch or the Herdr
  launcher, never another connection, and records the outcome in history
  (`server/src/rpc/world-launch.ts`, `recordRuntimeChange` in
  `server/src/world/world-cli-service.ts`). The dialog's second route is deleted.
  Room and tab creation: every view creates through one `world.create`
  (`web/src/world/worldCreate.ts`) on the host's connection and the generation it
  showed. The service (`server/src/rpc/world-create.ts`) refuses an unknown host or
  a changed generation, then on Herdr checks a new room's folder on that host and
  runs `workspace.create` or `tab.create` on that connection (from the browser's own
  terminal session when the view names one, `createFromTerminal`), names a new tab
  "Tab N" for its number there and fences the next read; on herdr-core it creates
  the room in the shared app document or starts the plain shell a core tab is. The
  outcome is one history entry. The reply, like `world.launch`'s, carries `created`
  (`shared/worldCreated.ts`): the connection, generation and the room, tab, pane and
  terminal it made, so the launcher opens the started shell from it. Deleted: the
  browser's `createCoreRoom`, `launchInCore` and `numberedCreatedTabRename` and its
  follow-up `tab.rename`. One step stays a single request rather than an outbox
  job: the create and its naming run in one service call, and a failed naming keeps
  the tab and says so (`naming_failed`). Cross-view fact "creation". The browser may no
  longer send `tab.create`, `workspace.create`, `tab.rename` or `launcher.start`
  (14.1, in part).

## 12. Profiles and Town Master

- [x] 12.1 Profile and Town Master per agent in the snapshot; delete the browser
  lookups. The legacy browser Town Master name is uploaded once; the service decides
  the terminal.
  Delivered: World derives `profiles` once per publication
  (`shared/worldProfiles.ts`, `server/src/service/world-commands.ts`) from the
  terminal settings Herdr keeps on each terminal and World's profile
  catalogue: the Town master and, for each published terminal launched from a
  profile, its profile ID, name, whether the catalogue still holds it, its
  chime and whether it offers the Town master role. A profile or Town master
  change republishes World. Chimes, Sounds, the agent-settings profile link,
  Town, Board and `herdr-world ls --json` (`profile`, `town_master`) read it
  through the replica (`web/src/world/useWorldProfiles.ts`); the browser's
  `profileFor` and `profileLookFor` lookups are deleted. A browser's retired
  Town master name is sent once as `world.town_master.set {legacy_name}`;
  the service picks the one current agent with that name and never replaces a
  holder (`claimLegacyTownMaster`, `server/src/rpc/world.ts`), and the
  browser keeps the name only when World found no single agent yet.
  Cross-view fact 15. The profile catalogue and chime settings stay in the
  profiles document (World's own store).

## 13. History and undo

- [x] 13.1 `herdr-world history` reads World's history entries; undo for World-owned
  facts and reversible runtime facts (name, order, placement), refused when the fact
  changed since. Replace the `ledger_changes` trim: history is kept.
  Delivered: `herdr-world undo <id>` takes back any World command or setting change
  through World itself (`server/src/world/world-cli-appearance.ts`): the inverse is a
  new `world.command` that expects the value the command left, on the entity's own
  connection and generation (a placement follows the moved desk's new tab and pane
  IDs), so a fact changed since, a host reconnect or a command World has not yet seen
  take effect is refused and nothing is written. A setting change is undone by a
  setting command that must still find the value it set (`undoSetting` in
  `server/src/service/world-commands.ts`); a change with no earlier value is refused.
  The undo is recorded under the CLI caller and marks the original `undone_by`; a
  second undo is refused. `ledger_changes` is never trimmed
  (`server/src/storage/world-storage.ts`, `server/src/world/world-ledger.ts`; the
  catalog lists no limit). Cross-view facts 4, 13 and 14 undo through the CLI.
- [x] 13.2 A History panel reads the same entries as `herdr-world history`, with undo;
  the user chooses when old history is cleared (the user-controlled rule of
  `world-single-model`). No web code reads the ledger yet, so the panel is new UI.
  Delivered: Settings → This World → History (`web/src/settings/pages/HistoryPage.tsx`)
  reads `world.history.get`, newest first with the total, and reads again on
  `world_ledger_changed`. Each entry carries World's undo refusal
  (`server/src/world/world-history.ts` `undoRefusal`, shared with `herdr-world undo`);
  Undo sends `world.history.undo`, the CLI's undo recorded under the actor "World".
  Clear removes settled entries older than a day, a week, a month or all of them
  (`world.history.clear`, after a confirmation); a command still on its way is kept.
  No storage is added. Cross-view fact 17 checks the panel against the CLI, its undo
  in every view and the clear.

## 14. Close the boundary

- [x] 14.1 Remove the runtime-tier write verbs from the browser's allowed list
  (terminal input and focus stay). A check fails when `web/src/` calls one or keeps a
  World fact in browser storage. Delete what is left of the browser World builder,
  update the capability notes and archive this change.
  Delivered (#1554): the browser sends no runtime-tier write. Creation and
  launch go through `world.create` and `world.launch` (11.2), names and order
  through `world.command`; every other host action (room and tab close; pane
  split, close, move, swap, resize and zoom; worktrees, Git, files, host
  settings, forwards, integrations, login, plugin actions, Board notes and
  session links) through World's action route `world.act`
  (`shared/worldActions.ts`, `server/src/service/rpc-dispatch.ts`): on the
  host's own connection and the generation the view showed, admitted on the
  browser's behalf, its outcome a history entry and the host's next read fenced.
  Their runtime verbs are `closed` in `server/src/verbs/rpc.ts`. Terminal input,
  its output stream and focus are the browser's terminal session, the
  `terminal` tier. The check is `server/src/verbs/policy.test.ts`: no
  runtime-tier write is browser-allowed, and a production `web/src` call to a
  closed verb fails; cross-view fact "actions" in
  `server/src/world/world-cross-view.test.ts`. The check for World facts kept in
  browser storage is the storage catalog's (`server/src/storage/catalog.ts`).
  The browser World builder is gone: the service publishes the facts it
  derived (`shared/worldFacts.ts`, applied in `server/src/world/snapshot.ts`
  to the rows the bounds publish, so a large host costs only what it sends).
  Each workspace row carries the room's `name`. Each pane row carries `facts`:
  its kind, title, agent label and name, harness thread title, model, task
  summary (admitted only for the session that wrote it), session identity,
  last activity, state labels and a herdr-core terminal's watch address. Each
  connection carries `authority`: ready, reconnecting or offline-stale, why a
  herdr-core host is view-only, and the actions each kind of node allows.
  `readWorldObject` (`web/src/world/worldObject.ts`) only indexes those rows
  into hosts, rooms and terminals for Town, Desk, Board, Spaces and the
  Inspector. Only this browser's own facts stay there: which host it focuses
  and whether its own link to a host is down. `herdr-world ls --json` lists
  the same `host_state`, room `name` and terminal `title` and `task_summary`.
  No storage is added. Cross-view fact 14 ("published facts") checks room
  names, terminal titles, view-only hosts and a host going offline across the
  reply, every view and the CLI. Archiving this change follows through the
  reviewed archive PR once it is merged.

## 3. Colour and look (last)

Moved to the end on 2026-11-25: "We can even do color at the end, thats not
important now, one world is the most important bit." The agent record comes first;
colour and look follow once the other steps are on the World path. The step keeps
its number so references to it stay valid.

Needs the agent records of `world-agent-identity` (tasks 3 and 6), place identity
(the `place` binding of its design §4, where a core room is the `herdr-app` space ID
plus the core's durable ID), and the copies of tasks 7.2 and 7.3 onto agents and
places.

- [x] 3.1 The shared colour and look resolver (`world-agent-identity` task 8.1) runs on
  the service. `world.snapshot` carries each agent's, place's and room's resolved
  colour and look.
  Delivered: `appearance` in `world.snapshot`: each agent's colour, look and
  profile by terminal, and each place's chosen and inherited colour by key; a
  room or host without one shows its default by the shared rule
  (`shared/terminalColor.ts`). The browser replica keeps unchanged parts'
  objects. Cross-view test: fact 8.
- [x] 3.2 Town, Board, Desk, Spaces, Apartments and the CLI read the resolved values.
  Delete Board's own resolution and colour target building
  (`web/src/world/BoardView.tsx`), Town's look rule
  (`web/src/world/town/townAppearance.ts`), `web/src/world/places/apartments/residentLook.ts`
  and the copy in `server/src/features/apartments/service.ts`. Pickers write through
  `agent.set` and the place equivalent (task 8.2 of `world-agent-identity`), with
  history.
  Delivered: every view reads `appearance` from World's replica (Town's looks
  and desk colours, Board's card colours, the Desk tab bar and inspector,
  Spaces), Apartments and the CLI read the same resolver; Board's colour target
  building and the browser's own appearance document are deleted. Pickers and
  `herdr-world colour` write through `world.command` (`world-agent-identity`
  task 8.2), each recorded in `ledger_changes`. Cross-view test: fact 8.
