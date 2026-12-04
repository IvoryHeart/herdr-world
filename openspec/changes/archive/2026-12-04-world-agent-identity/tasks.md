## 1. Design (this change)

- [x] 1.1 Proposal, design, spec deltas and the [evidence](evidence.md) census.
- [x] 1.2 Design-stage Quint model [`agent-identity.qnt`](../../../../quint/agent-identity.qnt)
  (now maintained in `quint/`, task 5.1), with
  the tooling locked by `bun run verification:setup`
  (`Q=tools/quint/node_modules/@informalsystems/quint/dist/src/cli.js`):
  - `node $Q test agent-identity.qnt`: 7 scenarios pass. They cover a World
    restart, a new conversation, World resume after a runtime restart, a resume by
    hand that is offered and then confirmed, a duplicate listing, one
    conversation in two terminals, and an empty conversation ending on close.
  - `node $Q run agent-identity.qnt --invariant safety --max-samples 200000 --max-steps 30 --seed 7 --backend=rust`:
    no violation.
  - Control: with `BROKEN = true` (a by-hand resume re-binds the away agent),
    the same run finds a violation, and the "offered, not merged" scenario fails.

Each later step is one PR of about 300 changed lines or fewer, excluding tests.

## 2. Conversation reader

- [x] 2.1 Codex reader: list the thread lock a process holds (local `/proc` fds;
  over SSH, the same read), drop sub-agent threads, and classify the result as
  empty or known. Its home comes from the lock path.
  Delivered: `process-transcript.ts` lists held `thread-writer-locks/<id>.lock`
  files beside open rollouts; the host reads each rollout's first line and sends
  only a sub-agent verdict (`"thread_source":"subagent"`), never the header. One
  main thread is the conversation, by rollout path or, with only its lock, by ID
  (empty), with its home from the lock path; several main threads are unknown.
  macOS `lsof` gives no verdict, so a process with sub-agents stays unknown there.
- [x] 2.2 Herdr TUI foreground process via `herdr pane process-info`. Reuse the
  Claude record reader and the start-time fence on both runtimes.
  Delivered: `process-conversations.ts` reads `pane.process_info` on the agent's
  own TUI connection and generation, takes the one foreground process of the
  agent's harness, and reuses `processSession` (Claude `sessions/<pid>.json`,
  then the writable files) as herdr-core already does; every read is fenced by
  the process start time on the agent's host, local or over SSH. A herdr-core
  agent, which core reports no conversation for, gets the same claim (#1596)
  through the same reader (`readProcessClaim`): a runtime only says which
  process is in front (`runtime-fronts.ts`; for core, the foreground leader
  its listing names on the agent's own connection and generation), and the
  conversation is read from that harness process on its host
  (`agent/process-session.ts`). The read names nothing when the terminal's
  foreground or occupant changed during it. Core needs to send nothing more.
  Chat reads the conversation World publishes (2.5).
- [x] 2.3 Conversation claim with state, source and reason, under per-field claims.
  Re-read on runtime change, and otherwise at most every 5 s per process.
  Delivered: the process's own record comes before Herdr's report, which
  stands when the process names nothing: a known or empty process claim
  becomes the listing's session report with source `process` and goes through
  the agent store like any other. A terminal is read again when its listing changes
  (agent, status or report) and otherwise at most every 5 s on World's clock; a
  read from a replaced generation is dropped, and a read that names something
  new re-observes the last listing. Each published agent's `conversation` has
  `state` (`known`, `empty`, `unknown`, `conflict`), `source` or `reason`.
  When Herdr's report and the process name different conversations, the
  terminal reports none to the agent store (no binding, offer or confirmation)
  and the agent publishes `conflict` with both `sources` until they agree. The
  cross-view test reads one TUI agent's process, shows another's reason, writes
  nothing and checks the cadence; it also reads a herdr-core Claude and Codex
  agent's process, and a core agent whose process holds no record stays
  unknown.
- [x] 2.4 Isolated-session check of Codex `/new` and `/resume`, Claude `/clear`,
  and macOS `lsof`/`ps`, using scratch harness homes. Record the checked harness
  versions beside the readers.
  Delivered: the results (Linux codex-cli 0.172.0, macOS 15.6 codex-cli
  0.171.0, Claude Code 2.1.333 on both) are in
  [evidence.md](evidence.md#results) and beside the readers. Codex keeps every
  thread lock it took after `/new` and `/resume`, and a `/resume` of a held
  thread changes no lock or rollout, so no file says which held thread is
  current: the process reader names a thread only when the process holds one
  main thread, and several are `unknown` with that reason, whichever was
  written last. A Codex TUI attached to a shared `codex app-server` holds no
  thread; World has no reliable signal to attribute daemon threads, so it is
  `unknown` with that reason and World does not fall back to the launch
  arguments. Chat shows World's published reason on both runtimes (2.5) and
  makes no daemon-thread guess for it. A live
  agent's recorded conversation that no source confirms while its process is
  `unknown` publishes `unknown`, never the older thread. Claude's record
  follows `/clear` and `--resume`, as the reader assumed. The cross-view test
  shows a Codex agent holding two threads as `unknown` in every view.
- [x] 2.5 Chat, History and Details read the conversation World publishes, on
  every runtime (#1639).
  Delivered: the service keeps each live agent's published conversation by
  connection, generation and terminal (`createPublishedConversations` in
  `server/src/service/world-agents.ts`, only for a ready, current, not stale
  connection). Chat's agent rows on both runtimes carry that conversation
  in place of the runtime's own report
  (`server/src/agent/published-conversation.ts`): the runtime's report of the
  same conversation keeps its locator, otherwise World's own locator or the ID;
  when World names none, Chat shows World's reason; before World's first
  publication of a new agent, Chat says so and reads again when it arrives.
  The published conversation is final through Chat's resolution
  (`server/src/agent/session-resolver.ts`): a Codex pane title, a
  contradicting pane or a shared daemon's thread never replaces it or fills
  in for any unavailable state (several threads, no thread, an unreadable
  host, not yet published).
  herdr-core's own session reader (its cache, fence and launch-argument
  fallback) is gone. Launch arguments are one runtime-neutral World claim
  source (`launchSession`, `source: "launch"`, Claude, Codex, pi, kimi and
  omp): taken only when neither the process's record nor the runtime's report
  names a conversation, and never a disagreement. A Codex session a person
  links for reading on herdr-core stays a reading choice. A pane's own report
  (`pane.get`) stays the task-summary and Desk witness. The cross-view test
  checks that Chat and `ls` name the same conversation on both runtimes, and
  after Codex `/new` and resume.
- [x] 2.6 The agent's folder is World's claim source on every runtime, and
  Chat drops its own folder search (#1643).
  Delivered: the newest session a Grok Build, Antigravity, Pi or Muse Code
  agent's harness saved for its folder (`foreground_cwd`, else `cwd`) is
  World's weakest claim (`directorySession` in
  `server/src/agent/directory-session.ts`, `source: "directory"`), read by
  `readProcessClaim` only when the process record, the runtime's report and
  the launch arguments name nothing, and never a disagreement. Grok Build,
  Antigravity and Muse Code keep their sessions on the World host only, so
  an SSH host has none; Pi is searched on the agent's host. When two agents
  of one harness share a folder on a connection, neither is named by it and
  each is `unknown`, "several <harness> agents work in this folder"; Chat
  shows that reason. A folder claim is published like any other
  (`herdr-world ls --json`) and stays `guessed` in Chat, never Send
  authority. Chat's own folder searches and the Codex title and shared-daemon
  inference that only unpublished rows still reached are gone
  (`codex-app-server`, `codex-daemon-binding`, `codex-discovery-cache`); a
  Codex title now decides only where a message goes.

## 3. Agent store

- [x] 3.1 Migration that adds `entities` and `facts` (agent kind only; `facts` indexed
  by `(field, item)`), with catalog entries giving owner, identity and limit, and each
  field's owner declared once with `declareData`. No other table: conversation history
  is a multi-valued fact keyed `<harness>/<conversation ID>` ([storage](storage.md)).
- [x] 3.2 Agent store operations: create, set label, append conversation, set
  fact, end. Never trim. Only the command executor and the resolver call them;
  only commands record history.

## 4. Agent resolver

- [x] 4.1 Declare the agent `seat` binding under verified source bindings:
  witnessed terminal, World move or resume result, user confirmation.
- [x] 4.2 Live, away, unresolved and ended states, newcomer admission, and
  "Same agent?" offers. Ambiguity, duplicate and conflict rules.

## 5. Maintained model

- [x] 5.1 Move `agent-identity.qnt` into `quint/`, write its adapter over the
  task-4 resolver, add a coverage entry, and run the full verification gate.

## 6. Snapshot

- [x] 6.1 `agents` and `agent_id` on terminal rows under one revision, in the
  World snapshot and its API types. Each later step adds its field (colour, look,
  status text, placement, groups, interest, profile). Extend
  `server/src/world/world-cross-view.test.ts` with `agent_id`, state and name.

## 7. Migration of facts

- [x] 7.1 Stop `appearance.prune` from deleting appearance rows, and `tabClosedOps`
  from deleting a closed tab's colour and desk pin. Each row moves to the closed key
  `["closed", <revision>, <key>]` in its own table, outside the layout and appearance
  limits and hidden from views; desk pins close under a `desk-pin` policy like
  `tab-colour`. Ships before any copy.
- [x] 7.2 Place entities for host, room and tab, bound by the `place` policy of
  [design §4](design.md#4-storage-and-migration) (a core room by its `herdr-app`
  space ID and the core's durable ID); copy `board_colors`, room spots
  and tab colours of tabs without a single agent onto them.
  Delivered: `entities.kind` admits `place` (a rebuild that keeps every agent
  row); each complete, current listing copies the host colour, room colours and
  spots, and colours of tabs without exactly one agent onto `p-…` places
  (`colour`, `town.spot`) in `server/src/storage/place-store.ts`, driven by
  `server/src/world/place-records.ts`. A place is made only when it carries a
  value; a cleared value stays as `null`. A Herdr tab or room that Herdr proves
  closed ends its place; a host never ends. The Board rows stay the source and
  nothing reads the copies until World-as-one step 3 moves colour.
- [x] 7.3 Copy tab colour, status text, avatar, desk pin and rank, Board card
  placement, interest, groups, profile assignment and Town Master onto agents
  when the key is unique. Leave other rows pending.
  Delivered: each complete, current listing, and each change to World's
  agents, copies onto the seated agent its tab's colour, status text, desk pin
  rank and Board card placement (only while the tab seats exactly that one
  agent), its pane's look (only when the look's witness names its terminal),
  its terminal's interest, team memberships, profile and Town Master revision
  (`server/src/storage/agent-copy-store.ts`, driven by
  `server/src/world/agent-copies.ts`). A tab with several agents and a group
  member named by agent address stay pending. A cleared value or ended
  membership stays as `null`; an ended agent takes no copy. The Board rows stay
  the source and nothing reads the copies until each fact's World-as-one step.
- [x] 7.4 Add `agent_id` to Desk marks, residents and per-agent rows of
  `usage-activity.json`, add the verify-then-retire
  check (per table; any pending row keeps the table and its reader), and record
  the rollback snapshot.
  Delivered: each row's agent is a link fact on the agent keyed by the row's
  own ID (`desk.mark`, `resident`, `usage`), so no old row or file changes. The
  single writer links after every agent, mark or resident write: a live Desk
  mark or watchlist entry to the one live agent seated in its terminal, a
  resident to the one agent (live or ended) whose history holds its session,
  and each copy's usage key to its agent. A row no single agent proves stays
  pending. An older release refusing a newer schema names the snapshot the
  upgrade took. The per-table rename check (`table-retirement.ts`) had only
  `apartment_residents` as its entry; 7.5 moves that table's rows into agent
  records instead, so the check is removed with it.

- [x] 7.5 Apartments: once task 2 records every session as a `conversation` item,
  Apartments reads past sessions from agent records and stops writing
  `apartment_residents`.
  Task 2 records every session a running Claude or Codex process names on
  the Herdr TUI and herdr-core (2.1–2.4; a Codex process holding several
  threads, or attached to a shared `codex app-server`, is `unknown` while it
  does).
  Delivered: every resident is an agent record. A move-out is the agent's
  `apartment` fact keyed by the conversation item (`<harness>/<ID>`, or `''`
  with no session), with `apartment.summary`, `apartment.report`,
  `apartment.links` and `apartment.evicted` beside it, each value fit to
  4 KiB. An observed ending writes onto the agent seated in that terminal (or
  holding the conversation); a session the census finds that no World agent
  ran becomes a new ended agent record holding that conversation.
  `readApartments` lists every conversation item and move-out agent records
  hold, live and ended, newest first; one conversation two records hold is
  listed once, and an evicted one stays out. Every resident is listed (no
  count bound, so nothing the residents table listed drops out when it
  retires) and no record is trimmed. A resident's ID is
  `<agent>/<item>`. Each agent write returns the new listing, which the
  service publishes, and `WorldApartments` hides what runs now and fills the
  host label and usage. The upgrade moves each `apartment_residents` row onto
  the agent its `resident` link names, else the newest agent holding its
  conversation, else a new ended agent, and each eviction onto every holder;
  with every row moved it drops both tables and their catalog rows (the
  pre-upgrade snapshot keeps them). This follows the decision on #1574 that
  supersedes the per-table retirement rule for this table.

## 8. One record in every view

- [x] 8.1 One shared colour and look resolver over agent and place records (own,
  tab place, inherited, room, room default; a chosen colour beats inheritance), used
  by the service, Town (replacing `townAppearance`'s own derivation), Board,
  Spaces and Apartments.
  Delivered: `shared/worldAppearance.ts` resolves once per publication on the
  service and `world.snapshot` carries it as `appearance` (each chosen and
  inherited colour by key, and each terminal's colour, look and profile). It
  reads the rows that still own each value (the Board's colours, avatars and
  spawn claims, and World's profile assignment, else the pane's World tokens);
  the records hold copies (7.2, 7.3) and become the owner with 8.2. Town's
  looks, Board's and Spaces' colours read the published values; Apartments
  records the same resolution on move-in and lists each resident's shown look
  (`residentLook.ts` deleted).
- [x] 8.2 Agent operations `agent.set` and `agent.place`; the colour, look and
  status pickers in every view, `herdr-world colour` and `board card colour`
  write through them. Rename writes the record, then the runtime's name, and an
  observed runtime rename updates the record.
  The rename part is delivered with world-one-object task 5.2.
  Delivered: the operations are `world.command` fields on the entity's own
  connection and generation: `colour` on a host, room or tab, `status_text` on
  a tab and `look` on an agent (`server/src/service/world-colours.ts`). World
  compares the value the view showed, commits World's own store, settles the
  command `stored` and records it in `ledger_changes`. A tab's or agent's value
  is bound to the terminals World's newest read shows there, so it never
  follows a seat to its next occupant. Town's, Board's, Desk's and the
  inspector's pickers send it (`web/src/world/worldCommands.ts`);
  `world.appearance.patch` and its verb are deleted. `herdr-world colour` and
  `board card colour` submit the same command, recorded under the caller, and
  `herdr-world undo` submits the value it replaced
  (`server/src/world/world-cli-appearance.ts`). A tab's colour and status
  and an agent's look are the own facts of each agent seated there
  (`colour`, `status_text`, `look` on its record, written by the store's
  `appearance` operation); the copy (7.3) seeds them only onto an agent that
  holds none, and the resolver reads them first and shows them on the tab
  the agent sits in now, so they stay with the agent when Herdr moves its
  pane to new pane and tab IDs and when World confirms a resume. Known
  limits: the place's colour stays in the Board's colour rows (7.2 copies
  them); a picker shows the new value once World publishes it; the CLI
  colours a room or tab, not yet a host.
- [x] 8.3 Town desks and Desk records keyed by `agent_id`.
  Delivered: Town's agents carry World's agent ID (`OfficeAgent.agentId`,
  from the published terminal row), as Desk's leaves do (`pane.agent_id`),
  and `herdr-world ls --json` lists it on each agent pane. Known limits: Town
  still places a walker by its terminal's node ID, which a seat keeps across
  renames and runtime moves; Desk review marks stay bound to their terminal and
  conversation, linked to their agent by the `desk.mark` fact (7.4); desk pins
  stay tab pins (world-one-object 6.1).
- [x] 8.4 Board agent cards keyed by `agent_id`; Board host zones follow the Group
  runtimes setting (#1307) through its shared derivation. Cross-view test: one
  snapshot, Town, Desk, Board and the CLI, the same values per agent.
  Delivered: Board's agent rows read the agent ID on their pane, and its zones
  are World's published buildings (`buildingGroupOf` in
  `web/src/worldHosts.ts`, the same `groups` Town draws), so "Group runtimes"
  splits Board's zones as it splits Town's buildings. Cross-view fact 9: from
  one snapshot, Town, Desk, Board and the CLI show the same connection, name
  and status per agent ID, matching World's records. Known limits: a card's
  saved position and colour stay keyed by its tab (7.3 copies them onto the
  agent); the navigator and Desk still list machines, not buildings.

## 9. User choices

- [x] 9.1 "Same agent as …?" offer and confirmation; End.
  Delivered: World publishes each offer once: a live agent whose conversation
  exactly one away agent ran carries `offer` on its published agent and
  `agent_offer` on its terminal row (`server/src/world/agent-records.ts`), and
  `herdr-world ls --json` shows it on the agent pane. The inspector's agent
  settings show "Same agent as …?" and End (`web/src/world/AgentIdentityChoices.tsx`),
  sent as the `world.command` fields `same_as` (expected and value: the
  offered agent's ID) and `ended` ("false" to "true") on the agent's own
  connection and generation (`server/src/service/world-agent-commands.ts`).
  World refuses a confirmation it no longer offers; the agent store commits it
  (`same`: the earlier agent takes the seat, its conversation open again, and
  the newcomer ends; `end`), settles it `stored` and records it in
  `ledger_changes`; `herdr-world undo` refuses both, as an ended agent never
  returns. Nothing is written to a runtime. Cross-view: the offer in every
  reply, the browser's rows and `ls`, then the confirmed agent and End
  everywhere. Known limits: End applies to a seated agent (an away agent ends
  from 9.2's resume list); the CLI has no verb for either choice yet.
- [x] 9.2 "Resume agents" after a runtime restart. Chat's manual link becomes the
  fallback source. Update the capability notes and help.
  Delivered: Apartments shows "N agents are away" with **Resume agents**. It
  launches each away agent's newest resident through `world.launch` with
  `resume_resident`, in its old room when that room is still there, else the
  host's first room, on the Herdr TUI or herdr-core. The old room is the one
  World last saw the agent's conversation run in before the restart. When
  the reply reports the agent started and names the new terminal, on the
  launch's still-current generation, World binds the same agent there (a
  refused or stale launch leaves it away) by its own resume result
  (`server/src/world/agent-resume.ts`, the store's `resume` operation): it
  ends a newcomer that the launch's listing admitted first and refuses any
  other holder. The seat keeps a `resume` fact until a listing read after the
  result shows its harness there. Until then a stale or harness-less listing
  keeps the seat (`resumePending`), for at most `AGENT_RESUME_START_MS`
  (120 s), after which it leaves again. A single resume from a resident
  binds the same way. A conversation ID the harness reports anew on resume
  becomes the agent's next conversation; 2.4 records which harnesses do
  that. Claude and Codex resume; the other harnesses are planned: World
  holds no verified resume command for them, so their away agents stay
  listed and can be started by hand and confirmed with "Same agent as …?".
  Chat's manual link stays the fallback source (design §2). The model's
  `runtimeRestartThenWorldResume` replays through the store's `resume`
  operation. The cross-view test restarts a runtime: Apartments lists the
  away agent, World's result binds it, and every reply, browser row and `ls`
  show the same agent live with its conversation.
