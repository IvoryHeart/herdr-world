# World storage

## Purpose

Keep World-owned questions, answers, results, attention intents, agent profiles,
chimes, Board concerns and auto-sync runtime status durable while retaining bootstrap configuration
and secrets as private files.

## Requirements

### Requirement: One asynchronous durable writer per instance

World SHALL place `world.sqlite` in its resolved instance data directory. All
database access SHALL pass through one in-process worker behind an asynchronous
port. The writer SHALL use WAL and synchronous FULL and refuse a second storage
opener. Group commit SHALL admit at most 32 operations or flush after an initial
5 ms scheduling delay, with bounded request, batch and admission bytes/counts.
Acknowledgement SHALL follow COMMIT. Time and scheduling SHALL be injected.

#### Scenario: Acknowledged answer survives restart
- **WHEN** the application is killed after acknowledging an answer
- **THEN** reopening the database returns that answer and its associated outbox

#### Scenario: A second writer attempts to open the instance
- **WHEN** a writer already holds the database open
- **THEN** another opener is refused and cannot mutate its state

### Requirement: Atomic records and declared attention

An ask/result mutation, ordered change reference and any declared attention
intent SHALL commit atomically.

#### Scenario: Atomic attention and worker failure

- **WHEN** World commits ask or result mutations
- **THEN** The outbox SHALL accept the declared recovery
  classes keyed, reconcilable, reattachable, repeatable and opaque without
  granting replay merely by storing a class. One user-alert intent SHALL exist per ask;
  retries SHALL be attempts on that row. Result recording SHALL retain its existing
  behavior without introducing user notifications. A database worker failure SHALL
  reject pending outcomes as unknown and fail-stop the service for restart.

#### Scenario: Crash interrupts COMMIT acknowledgement
- **WHEN** the application dies before COMMIT or after COMMIT but before reply
- **THEN** recovery contains either the complete transaction or none of it
- **AND** recovery uses committed domain/outbox state without blindly resending
  an external effect

### Requirement: Stable question closure and quiet admission limits

A verified asker's authority to withdraw its own retained question, by ID or
cause key, SHALL follow its immutable connection ID and stable terminal ID,
independently of runtime generation or occupant/session fingerprint changes.

#### Scenario: Question ownership, caps and bulk dismissal

- **WHEN** World admits, withdraws or dismisses questions
- **THEN** World SHALL verify the current caller in that terminal; an unverified caller,
  a different terminal or another connection SHALL NOT inherit that authority.
  Legacy questions without a stable terminal identity SHALL retain their stricter
  original identity checks. This authority SHALL change World question state only;
  runtime sends, answer acknowledgement and answer delivery SHALL retain their
  own current-generation and original-recipient guards. Cause-key creation
  idempotency SHALL remain scoped to the original verified occupant.

  Admission SHALL count at most 20 open questions per verified terminal across
  runtime restarts, one shared allowance for unverified callers, and 500 open
  questions overall. Both the initial check and the serialized mutation SHALL
  refuse excess asks with `question_cap` (CLI exit 3, HTTP 429) and tell the caller
  to wait until a question closes. A cap refusal SHALL create neither a question
  nor an attention intent and SHALL NOT send a service or CLI fallback owner alert,
  including on repeated attempts. Unexpected recording failures SHALL retain the
  existing fallback alert.

  The owner SHALL be able to dismiss all currently open questions from one
  verified connection/terminal in one atomic mutation, across generations and
  sessions. This SHALL preserve answered, withdrawn and already dismissed records,
  leave other askers untouched, cancel pending alerts through normal closure,
  and leave cause keys closed until the asker withdraws them. The owner action
  SHALL NOT require that runtime to be online.

#### Scenario: The asking runtime restarts
- **WHEN** a caller is freshly verified in the original terminal after its runtime generation and occupant fingerprint change
- **THEN** it can withdraw its earlier question by ID or retained cause key
- **AND** a caller in another terminal or connection cannot withdraw it

#### Scenario: Repeated asks at capacity
- **WHEN** an asker retries while its open-question allowance is full
- **THEN** each attempt returns the quiet cap error with wait guidance
- **AND** closing one question permits a later ask without bypassing concurrent admission checks

#### Scenario: Owner clears a stale backlog
- **WHEN** the owner dismisses all questions from a verified asker
- **THEN** all that terminal's open questions at mutation time close together, including earlier generations
- **AND** another terminal's questions and saved answers remain intact

### Requirement: Explicit external-effect recovery

World SHALL persist dispatching before any attention send and turn interrupted
attempts into visible uncertain outcomes.

#### Scenario: Attention recovery and fallback alerts

- **WHEN** World dispatches or recovers an attention effect
- **THEN** User notifications MAY retry because
  duplicates are harmless. Pane-answer attempts SHALL NOT automatically replay
  after uncertainty. Herdr delivery SHALL NOT be described as deduplicated without
  proven downstream support. Answer text SHALL remain available through ask get.
  A user alert SHALL use its captured connection's current runtime lease and
  recheck currency; it SHALL never fall back to another connection. A pending alert
  SHALL be cancelled when its ask closes. Definite disabled/no-foreground-client
  refusals SHALL finish without retry; busy/rate-limited or missing-lease outcomes
  SHALL defer with bounded backoff. A worker or process crash during dispatch SHALL
  preserve explicit uncertainty. A recording failure other than a cap refusal SHALL retain the
  CLI's existing fallback user alert and report the recording failure.

#### Scenario: Effect happens before its receipt is persisted
- **WHEN** a sender is killed after the effect but before recording its receipt
- **THEN** the attempt recovers uncertain
- **AND** an answer-pane attempt cannot be automatically claimed again

### Requirement: Idempotent private JSON migration

Before importing a changed configured legacy ledger, World SHALL preserve an
exact private backup named by content hash.

#### Scenario: Legacy import backups and precedence

- **WHEN** World imports or upgrades legacy ledger data
- **THEN** Import of missing IDs and its hash
  marker SHALL be atomic; unchanged second startup SHALL make no import writes.
  Existing SQLite rows SHALL take precedence. Invalid legacy input SHALL remain
  untouched and be reported while the current store starts; repaired input MAY
  import on a later start. Historical import SHALL create no notification sends.
  Future schema upgrades SHALL take a private consistent SQLite backup first and
  reject a foreign application ID. Configuration and secrets SHALL remain files.

#### Scenario: Board elements upgrade alongside Apartments
- **WHEN** a database upgrades from the pre-Apartments release (schema 13) or
  main's Apartments schemas (14 or 15)
- **THEN** Apartments keep versions 14 and 15, Board elements use version 16,
  and existing records remain intact
- **AND WHEN** an early Board preview stamped schema 14 with `board_elements`
  but without `apartment_residents`
- **THEN** the backed-up upgrade transaction adds both Apartments migrations,
  preserves the existing Board element rows and advances to the current schema
- **AND** a failed upgrade rolls back that recovery and remains safe to retry

#### Scenario: Legacy JSON remains after import
- **WHEN** startup follows a completed import
- **THEN** it uses SQLite, performs no import writes for unchanged legacy input,
  and creates no historical alerts

### Requirement: Durable World-owned agent profiles

Agent profiles and chimes SHALL use the instance SQLite single writer through
the storage port.

#### Scenario: Profile transactions, migration and close

- **WHEN** World reads, mutates or imports agent profiles
- **THEN** Existing validation, profile IDs and revisioned RPC behavior
  SHALL remain compatible. Synchronous readers SHALL see only acknowledged commits;
  concurrent operations SHALL read fresh transaction-local state. A refused edit
  SHALL NOT undo another accepted operation in the same group.
  Pending legacy terminal assignments, per-connection import completion and the
  highest observed/written Town master revision SHALL persist in this family.
  Master revision allocation SHALL be atomic. Live terminal choices SHALL remain
  Herdr-owned, qualified by the current connection and generation.

  Before the first profile import, World SHALL preserve an exact private
  content-hash backup of the configured profile JSON. Domain rows and the import
  marker SHALL commit atomically. Missing source SHALL seed starters once.
  Malformed initial input or an unsafe/conflicting backup SHALL stop startup
  without partial profile rows, leaving the source and preserved backup intact.
  Once initialized, the family SHALL ignore retained JSON and SHALL NOT reseed
  deleted starters, rewrite the source or repeat the import. Configuration and
  secrets SHALL remain files. Close SHALL drain admitted profile writes, fence
  later writes and retain committed cached reads without reopening storage.

#### Scenario: Concurrent edits and restart
- **WHEN** independent profile and chime edits share a group with a refused edit
- **THEN** accepted edits each advance the revision and survive restart together
- **AND** the refused edit has no durable effect or optimistic cached state

#### Scenario: Crash interrupts initial profile import
- **WHEN** the process dies before or after the import COMMIT
- **THEN** recovery has all profile rows and its marker or none of them
- **AND** retry completes once without modifying the retained source

#### Scenario: Retained JSON changes after migration
- **WHEN** an initialized family starts with changed or malformed retained JSON
- **THEN** it uses its committed SQLite profiles without import writes
- **AND** it neither restores deleted profiles nor repeats a completed terminal import

### Requirement: Durable Board concerns with compatible revisions and bindings

World SHALL store Board notes, strings, drawings, registered element references,
appearance, layout concerns, interest and relations in separate SQLite tables through the instance's single asynchronous
writer.

#### Scenario: Board transactions, binding and migration

- **WHEN** World reads, mutates or imports Board concerns
- **THEN** Board patches SHALL remain all-or-none, retain existing document and
  per-note/Group conflict wire behavior, and commit identity captures with their
  records. Only acknowledged commits SHALL advance synchronous reads, replies or
  revision events. Independent edits SHALL use fresh transaction-local state;
  unchanged rows SHALL retain their row revision. Queued planning SHALL recheck
  captured runtime authority. Conditional undo SHALL NOT overwrite newer admitted
  edits, and native-move reconciliation SHALL preserve concurrent explicit fields.
  Existing identity binding policies SHALL remain unchanged. Layout positions,
  pins, folds and workspace/host colours SHALL remain native-keyed preferences.
  Runtime claims SHALL remain in memory. Existing valid Board document and patch
  capacity, including multibyte text, SHALL fit the bounded storage admission port.
  Queued plans SHALL reserve their retained payload bytes before entering the
  queue, including client RPC parameters. Wrappers SHALL preserve reservations,
  and every completion, refusal or skipped plan SHALL release its reservation.
  Validation and runtime-authority rechecks SHALL still use acknowledged state
  when planning runs.
  Snapshot-driven metadata plans SHALL project only their consumer's observation
  inputs before reservation. Dense aggregate labels or agent metadata SHALL NOT
  prevent a small relationship or legacy appearance update. Projections SHALL
  preserve completeness, captured generation and current-runtime authority checks,
  and reconciliation SHALL still use acknowledged Board state when its plan runs.

  Before its initial import, World SHALL preserve exact private content-hash backup
  bytes of the configured Board JSON. Concern rows, ID reservations, bindings and
  the completion marker SHALL commit atomically before the listener starts. Missing
  JSON SHALL initialize empty state once. Malformed initial JSON or an unsafe or
  conflicting backup SHALL stop startup without partial Board data and leave the
  source intact. After initialization, SQLite SHALL take precedence over all
  retained JSON versions without reimport or source writes. Existing note, string
  and Group IDs SHALL survive import and remain reserved against generated reuse.
  Close SHALL drain admitted Board writes, refuse later writes and retain committed
  cached reads without reopening storage. Configuration and secrets remain files.

#### Scenario: Independent note edits and a stale draft
- **WHEN** independent notes are edited while another writer submits a stale note revision
- **THEN** both independent edits commit and the stale draft receives the current document
- **AND** its refused patch changes no concern rows or bindings

#### Scenario: An edit is queued during native move reconciliation
- **WHEN** an explicit appearance edit is admitted before a move's Board follow-up commits
- **THEN** reconciliation rechecks its Board revision and preserves the explicit fields
- **AND** no retired runtime can authorize queued metadata changes

#### Scenario: Initial Board import or edit is interrupted
- **WHEN** the process is killed before or after COMMIT
- **THEN** recovery contains all affected records and bindings or none of them
- **AND** import retry completes once without restoring later-deleted records or modifying the source

### Requirement: Durable auto-sync runtime status separate from configuration

World SHALL store auto-sync last-run time, outcome, message and branch in typed
SQLite rows behind the single writer and storage port.

#### Scenario: Auto-sync scheduling, migration and shutdown

- **WHEN** World reads, mutates or imports auto-sync status
- **THEN** Rows SHALL retain existing
  connection-qualified settings keys. Cached reads SHALL advance only after commit;
  close SHALL drain admitted writes, fence later writes and retain cached reads.
  The scheduler SHALL use committed last-run time for its existing interval policy
  and await recording results. The composition root SHALL pass its Clock and
  Scheduler through each connection runtime to auto-sync. Eligibility and recorded
  timestamps SHALL use that clock; polling SHALL use cancellable scheduler jobs.
  Stop SHALL cancel polling, and callbacks from a retired start SHALL NOT run or
  rearm work or clear a replacement start's timer. A retired scheduler SHALL NOT
  admit a late result.
  Settings RPCs SHALL combine configuration with committed runtime status while
  preserving existing fields and connection isolation.

  Schedules, enabled flags, intervals, checkout/host configuration, custom settings
  and secrets SHALL remain files. Runtime writes SHALL NOT rewrite configuration;
  configuration writes SHALL NOT overwrite runtime rows. Before the first status
  import, World SHALL preserve exact settings bytes in a private hash-named backup.
  Only status fields and their completion marker SHALL enter SQLite atomically.
  Missing source SHALL initialize empty history once. Malformed initial input or
  an unsafe/conflicting backup SHALL stop startup without partial runtime rows.
  Completed imports SHALL ignore all later JSON versions, without resetting history.
  Pre-start CLI edits SHALL preserve legacy status until it can be imported; service
  configuration writes after migration SHALL omit legacy status fields.

#### Scenario: A run completes while its schedule is toggled
- **WHEN** a current run records its result while a configuration RPC disables its schedule
- **THEN** the result and the disabled schedule both survive restart in their own stores
- **AND** the RPC reports the committed result using its existing wire fields

#### Scenario: Auto-sync uses injected service time
- **WHEN** the service clock is one second after a committed run with a ten-minute interval
- **THEN** an ordinary poll does not run Git until that clock reaches the interval
- **AND** an explicit force can run earlier and records that clock's timestamp
- **AND** stopping cancels polling and rejects callbacks belonging to an earlier start

#### Scenario: Runtime status import is interrupted
- **WHEN** the process is killed before or after the import COMMIT
- **THEN** recovery has every imported runtime row and its marker or none of them
- **AND** retry imports once without modifying the original settings or copying configuration/secrets

### Requirement: Replay retention cannot resolve domain work

The change log SHALL retain at most 10,000 references and expire rows after 24
hours on writes; expired or previous-incarnation cursors SHALL explicitly require reset.

#### Scenario: Replay cursors and domain retention

- **WHEN** World prunes or replays its change history
- **THEN** It SHALL scope cursors to the service incarnation and keep references/tombstones rather than duplicate
  record bodies without a reader requiring them. Unanswered asks and unresolved
  attention intents SHALL survive history pruning. A retained domain record SHALL
  retain its finished attention evidence; trimming that record SHALL also trim its
  finished attention rows. PR 1 SHALL create no answer-send backlog without a
  consumer; the answer-delivery follow-up introduces that effect with its consumer.

#### Scenario: Replay expires while an answer is pending
- **WHEN** retention removes the creation replay entry
- **THEN** the open ask and unresolved intent remain durable and actionable only
  under their original dispatch rules

### Requirement: Drain and platform acceptance

Close SHALL stop admission, drain admitted operations and any final partial
group, close the worker and release handles before releasing instance ownership.

#### Scenario: Storage shutdown and platform recovery

- **WHEN** World closes storage or validates recovery on a platform
- **THEN** Unopened lazy families SHALL remain closed after close; SQLite accessors SHALL
  NOT reopen the database, import JSON or run migrations.
  Independent roots SHALL share no storage state. The compiled executable SHALL
  embed its worker and require no adjacent source. Native Linux, macOS and Windows
  crash tests SHALL report the SQLite identity actually used; process recovery
  evidence SHALL NOT claim OS/power-loss durability.

#### Scenario: Close follows a partial group
- **WHEN** close follows already-admitted writes
- **THEN** all admitted writes complete before handles are released
- **AND** the same root can reopen in the same process

### Requirement: Store-checked short World IDs

New World records SHALL use a kind prefix and eight random base32 characters,
checked against existing IDs by the store. They SHALL contain no clock or
counter component. Imported record IDs SHALL remain unchanged. Restoring a
backup SHALL not restore a deterministic ID allocator that can retarget a late
answer to a different ask.

#### Scenario: Allocator draws an existing ID
- **WHEN** a generated ID already exists in the store
- **THEN** allocation draws another ID rather than replacing the existing record

### Requirement: Durable terminal marks

Desk review marks/recent opens and watchlist SHALL use bounded
World-ID rows paired atomically with verified bindings in the single SQLite writer.

#### Scenario: Terminal marks, restart and publication

- **WHEN** World stores or projects Desk marks and watchlist records
- **THEN** Their current wire projections and shared change notices SHALL publish only after
  COMMIT and after captured runtime currency is rechecked. Restart captures SHALL
  remain unresolved until current complete unambiguous original-source evidence
  attaches them under each kind's declared lifetime. No runtime generation or service
  incarnation SHALL be stored as durable identity. A refused row operation SHALL NOT
  roll back neighboring accepted operations; close SHALL drain admitted writes.

  There is no current file-owned or browser-owned state to import. The first upgrade
  SHALL start empty rather than inventing continuity for old process memory or
  obsolete browser keys. Subsequent starts SHALL retain committed rows and World IDs.
  Board layout and ordinary Town placement SHALL NOT enter this family.
  Publication SHALL merge against the latest live state without restoring another
  connection's retired projection or decreasing its notice revisions. Pending agent
  commands SHALL be fenced by observed ownership even when session identity is
  unknown or omitted. Exact saved-watch removal SHALL remain available while its
  source is unavailable and SHALL NOT delete a replacement record.

#### Scenario: Restart after acknowledgement
- **WHEN** a process dies after acknowledging a terminal mark
- **THEN** SQLite retains its complete record and binding
- **AND** it reappears only after fresh identity verification

#### Scenario: Runtime retires while storage replies
- **WHEN** a mark commits but its captured runtime retires before publication
- **THEN** the old projection is not published and the saved binding must be
  freshly verified before it appears in another runtime

Desk stop identity SHALL survive the 12-hour display expiry independently of a
review/open timestamp. Fresh initial stopped observations SHALL acquire identity
without an invented historical time. Current stop captures SHALL be protected
from history eviction; inactive/ended history SHALL retain at most 500 rows,
oldest-first, and may yield earlier to the 768 KiB serialized Desk-row budget.
Known-session captures recovering after World restart SHALL remain unresolved
and protected until complete source classification or confirmed unavailability.
Unknown-session captures SHALL require process-local live ownership to project;
terminal-only evidence SHALL NOT carry a Desk review through World/runtime
restart or null-to-known ownership. Distinct current captures MAY coexist with
unassociated historical captures for the same terminal, using separate World IDs
and original bindings. No durable runtime/incarnation identity SHALL be invented.
Capacity refusals SHALL preserve every current capture, publish no partial
projection, acknowledge no failed mutation and keep the service available.
Schema 10 SHALL atomically retire the completion-seen operational row kind and
verbs after compatible Chat rebuild delivery, preserving original Desk/watch rows
and bindings. Legacy receipts SHALL enter a private service-only draining archive,
never a Desk response or a new verb/UI. It SHALL retain at most 4,096 receipts,
oldest-first eviction, with a separate 64 MiB canonical serialized-row budget;
exceeding that budget SHALL refuse upgrade with a labelled error and leave schema
9 intact. The existing 1 MiB frame ceiling SHALL NOT increase.

A receipt SHALL resolve only after fresh complete unambiguous evidence from the
same connection ID, terminal and known session, with an unchanged native
state-change sequence. The normal canonical current-stop Desk review and receipt
removal SHALL commit atomically. Unknown-session receipts SHALL never resolve;
missing sequence proof SHALL defer. Positive ownership replacement, unknown
ownership or changed sequence SHALL permanently disqualify the old receipt even
if its former proof returns after restart. Current/newer review and exact Undo
SHALL be preserved. Unresolved receipts SHALL drain on complete fresh
original-source terminal absence or 30 days after the original migration time.
The archive SHALL accept no new receipts; a later release removes the table. The resolving Desk
savepoint SHALL enforce the original deadline with its writer timestamp, even
when the earlier proof preceded expiry. Transfer SHALL defer without consuming
the receipt whenever strictly qualified activity proof disagrees with the actual
World leaf's canonical activity; display metadata SHALL NOT authorize session or
native-sequence continuity.

Re-entering source recovery SHALL protect known captures again before history
trimming, even after prior successful observation. Admitting unknown ownership
SHALL durably end preceding known Desk captures before a later restart can
restore them; their acknowledgements SHALL remain ended, unassociated history.
Capacity admission SHALL validate the complete resulting canonical writer state
before the first row operation, including commit-time width and shrinking/growing
write order. A capacity-refused observation SHALL leave durable current rows and
the published projection unchanged. Malformed native identifiers SHALL refuse
the entire observation nonfatally before any row operation or absence proof;
filtering malformed rows SHALL NOT make a partial listing authoritative.

### Requirement: Compatible resident appearance records

A resident record SHALL carry an optional `appearance` with `profile_id`,
`look` and `color`, read while the agent was live and written at move-in.

#### Scenario: Resident appearance compatibility

- **WHEN** World reads or writes resident appearance
- **THEN** World SHALL read it leniently: a missing record reads as `null`, and a part
  that is missing or invalid (a look or colour from another build, a profile
  ID that is not a valid name) reads as `null` without rejecting the resident.
  Writing it SHALL need no migration of existing residents. When reading an
  agent's appearance fails, World SHALL keep the last appearance read while it
  lived; with no reader at all it SHALL record `null`.

#### Scenario: Older resident record

- **WHEN** World reads a resident written before appearances were kept
- **THEN** the resident lists normally with `appearance: null`

#### Scenario: Look from another build

- **WHEN** a stored appearance holds a look this build cannot parse
- **THEN** the resident lists with that look as `null` and its other
  appearance fields intact

### Requirement: Resident usage agent IDs

A resident record SHALL carry optional `usage_agent_ids`: the agent IDs
`world.usage.analytics` counted the agent under (group `agent`) while World
watched it, newest last, at most 8, each a non-empty string of at most 100
characters.

#### Scenario: Resident usage identity and compatibility

- **WHEN** World reads or writes resident usage IDs
- **THEN** They SHALL be the IDs of the resident's own harness session
  only: another session in the same terminal (after `/clear`, or a new run
  after the program left) SHALL NOT inherit them, while runs of the same
  session (resumed in that terminal) add their IDs. When a session moves in again and replaces its earlier record, the earlier
  record's IDs SHALL be kept before the new ones. World SHALL read the field
  leniently: a missing or malformed list reads as empty and bad entries are
  dropped, without rejecting the resident. Writing it SHALL need no migration.

#### Scenario: Older resident record

- **WHEN** World reads a resident written before usage IDs were kept
- **THEN** the resident lists normally with no usage agent IDs

#### Scenario: Another session in a reused terminal

- **WHEN** session A ends into the shell, session B starts in the same
  terminal, and the terminal closes
- **THEN** the resident is session B with only B's usage agent ID

#### Scenario: Resumed session moves in again

- **WHEN** a resident's session runs again in a new terminal and ends
- **THEN** the one resident record holds the earlier run's ID and then the
  new run's ID

### Requirement: Found residents keep watched usage

A resident found in a harness's history whose session World watched at
work until it left into a shell (its terminal still open) SHALL carry that
session's usage agent IDs, also when a later run has since taken that
terminal, and only when World knows the IDs are that session's. World keeps
them in memory until the census finds the session, so a World restart in
between forgets them. A later census refresh of a found record SHALL keep
the IDs it has.

#### Scenario: Agent left into a shell

- **WHEN** World watched session A at work, A's program leaves while its
  terminal stays open, and the census finds A in its harness's history
- **THEN** the found resident carries A's usage agent IDs, and a found
  session World never watched carries none

#### Scenario: Runs that follow each other in one shell terminal

- **WHEN** World watched session A at work in a shell terminal, A left,
  session B then ran and left in that terminal, and the census finds both
- **THEN** A carries A's usage agent IDs and B carries B's

### Requirement: Durable agent records and conversation history

World SHALL store each agent as an `agent` entity in the single-model `entities` table, its fields in the `facts` table, and its seat in `world_bindings`. Each field SHALL have one owner, declared once in the storage catalog: `world` for a value World owns, or the observing adapter for a last-known value World keeps; rows SHALL NOT carry an owner of their own. Agent IDs SHALL belong to one World instance. These two tables SHALL be the only tables the agent record adds.

#### Scenario: Conversation storage and retention

- **WHEN** World stores agent records or conversation history
- **THEN** Every conversation an agent has run SHALL be one item of the agent's `conversation` fact, keyed by harness and conversation ID, with its host, first and last seen times and source. The current conversation SHALL name one of those items. Agent records and conversation history SHALL NOT be trimmed automatically. Each table and fact kind SHALL be listed in the storage catalog with its owner, identity and limit.

#### Scenario: Agent has many conversations
- **WHEN** an agent has run many conversations over months
- **THEN** every conversation remains in its history until the user removes it

#### Scenario: Ended agent
- **WHEN** an agent ends
- **THEN** its entity, facts and history remain readable and are not reused by a new agent

### Requirement: Agent record writers and history

Only the World command executor (World-owned fields and End) and the agent resolver (observed fields and new agents) SHALL write agent records. Only commands SHALL record history entries; an observed label or conversation update SHALL record none.

#### Scenario: Observed rename
- **WHEN** the runtime reports a new folder or a new conversation for an agent
- **THEN** the resolver updates the observed fields and no history entry is written

### Requirement: One store for agent and place appearance

World SHALL keep each agent's name, colour, look, status text and placement as fields of its agent entity, and each host's, room's and tab's own colour, spot and status text as fields of a place entity, in the single-model facts table. These SHALL replace the `board_colors` and `board_appearance` stores and the Town desk and room pin stores once their rows are copied. No view SHALL keep a second copy of these fields.

#### Scenario: Terminal closes
- **WHEN** an agent's terminal closes and the agent becomes away
- **THEN** its colour, look and status text stay on its record and show again when it is resumed

### Requirement: Closing hides appearance instead of deleting it

Closing or losing a terminal, or closing a tab, SHALL NOT delete its colour, look, status text or desk pin. The row SHALL move, in its own table, to a closed key that no live key can take, SHALL be hidden from every view, SHALL NOT count toward the layout or appearance limits, SHALL NOT be trimmed, and SHALL keep its source binding, ended, with its witness. A reused tab or pane ID SHALL NOT show or overwrite it.

#### Scenario: Reused tab ID
- **WHEN** a tab with a chosen colour closes and a new tab later gets the same native ID
- **THEN** the old colour row is kept under its closed key, hidden, and not shown on the new tab

#### Scenario: Recoloured after reuse
- **WHEN** a coloured, pinned tab closes, a new tab gets the same native ID, and the user colours and pins the new tab
- **THEN** the new tab's colour and pin are stored as new live rows and the closed rows keep their old values

### Requirement: Lossless migration of agent facts

The upgrade SHALL add agent storage without changing existing rows, after the usual pre-upgrade snapshot.

#### Scenario: Existing SQLite desk pin lacks a capture

- **WHEN** an existing SQLite Board has a witnessed tab appearance and desk pin but no desk-pin binding, and the user edits a note after upgrading
- **THEN** the edit SHALL commit with the pin bound to that tab's existing witness, preserving the pin, appearance and prior bindings; if the edit is refused, the capture repair SHALL roll back with it

#### Scenario: Migration evidence and retained rows

- **WHEN** World migrates existing agent facts
- **THEN** On each connection's first complete, unambiguous observation after the upgrade, World SHALL create an agent for each harness occupant and copy a tab colour, status text, avatar, Town desk pin and rank, Board card placement, interest, group membership, profile assignment or Town Master onto an agent only when its old key resolves to exactly one agent. Room and host colours and room spots SHALL be copied to their place records, and a tab colour whose tab holds no agent or several agents SHALL be copied to the tab's place record. Desk marks SHALL gain an agent reference and keep their own lifetimes; Apartments residents SHALL move into agent records (scenario below). A key that resolves to no agent or to several agents SHALL stay in place, keep working as before, and be copied once it resolves uniquely. Old rows SHALL stay. Each old table SHALL keep its reader while any of its rows is pending, and SHALL be retired by rename only after a check shows every one of its rows copied and none pending. Old rows SHALL never be deleted automatically, including by the cleanup of gone terminals; the one exception is the Apartments residents and evictions tables, removed only once every row has moved into agent records.

#### Scenario: Colours keep their look
- **WHEN** the upgrade copies tab, room and host colours
- **THEN** every tab, desk and card shows the same colour as before the upgrade

#### Scenario: Tab with two agents
- **WHEN** a pinned tab holds two agents at the first observation
- **THEN** the tab pin stays on the tab, neither agent gets it, and the Town shows the pin as before; the tab's colour moves to the tab's place record and both agents still show it

#### Scenario: Chosen tab colour beats inherited colour
- **WHEN** a tab with a chosen red colour holds two agents, and one of them was spawned by an agent whose colour is green
- **THEN** after the upgrade both agents still show red, because the tab's place colour comes before the inherited colour

#### Scenario: Host offline during upgrade
- **WHEN** a host is offline at the first start after the upgrade
- **THEN** its facts stay pending and are copied after its first complete observation

#### Scenario: Pending rows block retirement
- **WHEN** the retirement check runs while an old table still holds a pending row
- **THEN** that table and its reader stay in place, and the pending row keeps working and can still be copied later

#### Scenario: Apartments residents move into agent records
- **WHEN** the upgrade finds rows in `apartment_residents` and `apartment_evictions`
- **THEN** each resident becomes the move-out of the agent its link names, else of the newest agent holding its conversation, else of a new ended agent record holding it, with its summary, last report, links, look, room and usage kept whole (links too long for one fact continue in further items, never cut); each eviction becomes an evicted mark on every agent holding that conversation, else on a new ended agent record; only when every row has moved are both tables removed, and the pre-upgrade snapshot keeps the original rows

#### Scenario: Rollback
- **WHEN** the user rolls back to the previous release
- **THEN** the older release refuses the newer `world.sqlite` and names the pre-upgrade snapshot, which restores every old row unchanged; the newer file stays beside it

#### Scenario: Rolling back a retirement
- **WHEN** a release that retired a table is rolled back
- **THEN** its `retired_*` tables are renamed back to their names and every row is where the older release left it
