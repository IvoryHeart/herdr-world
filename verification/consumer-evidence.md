# Consumer and alternative evidence decisions

## Host ownership and runtime discovery (Q02, Q03, Q10)

Hosts group existing runtime owners; they do not introduce a downstream lease or
operation target. Host mutations share the profile service's admission queue.
Missing runtimes consume the existing manager stop/retirement transitions, and
rediscovery retains their IDs while advancing generations. The runtime-control,
runtime-drain and observation-base models/replays remain mandatory and unchanged.
A new host state machine would duplicate these fences without modeling the real
SSH/platform boundary, so no additional Quint model is selected.

`host-service.test.ts` exercises migration with preserved IDs, empty host durability,
independent runtime failure, removal/rediscovery, partial probe failure, host removal
and shutdown while discovery awaits. Native process composition tests also retain
live saved endpoints when their executable is off PATH, including Ranger restart
and profile CRUD; executable absence cannot retire an admitted live runtime. `host-discovery.test.ts` checks every fixed
POSIX/PowerShell argv, destination refusals before process invocation, bounded
version probing and registration of another provider. `host-snapshots.test.ts`
retains actual cached topology while one runtime loses its generation and also
exhausts the sixteen two-runtime lifecycle combinations for host grouping and
per-runtime actionability. `service/host-connections.test.ts` runs real authenticated
RPC, CLI admission, aggregate observation, `ls`, rediscovery and the Integrations
registry with synthetic external runtimes. `cli/host-connections.test.ts` covers
offline persistence and no offline fallback after refused live admission.

The lifecycle repair additionally exhausts all eight combinations of saved host
policy and two per-runtime auto-connect flags, and all four combinations of which
runtime automatically recovers and whether its sibling was explicitly stopped.
Real profile-service calls and a controlled retry scheduler check the actual
connection intent, lifecycle state and retry eligibility, including newly found
siblings. Persistence/reload checks cover both directions of auto-connect edits;
deferred-start and discovery schedules cover queued Disconnect, temporary absence,
explicit endpoint retry, host-wide reconnection and a failed catalogue write before
later hosts. These are direct finite composition checks of host admission policy;
the manager's generation/lease transition system is unchanged. Extending Quint's
manager model would not exercise the distinct profile settings, filesystem failure
or scheduler callbacks that caused these regressions. The full gate remains
required for the Q02 owner change, alongside these consumer checks.

These finite and composition checks cover the added host projection and admission
boundary; the full verification gate covers unchanged lease/observation ordering.
They do not certify real SSH keys, remote operating systems or arbitrary future
runtime protocols. Existing native transport and platform checks retain those
claims and prerequisites. Browser host grouping is outside this change; keeping
all legacy connection IDs preserves existing resource and filter keys.

## SQLite attention candidate

The [World storage contract](contracts/world-storage.md) supplements Q29 with a
new candidate. Existing Q01–Q43 acceptance does not accept this addition. Its
source and standalone compiled crash tests exercise real SQLite and external
effect boundaries; no abstract model is substituted for filesystem durability.
Required acceptance covers bounded alert retry/cancellation and 60-second
re-arming, preserved CLI fallback, no unconsumed answer intents, worker fail-stop,
short collision-checked IDs and lean incarnation-scoped history/outbox retention.
Independent review and the complete applicable delivery/platform gate remain
required; prior baseline acceptance does not supply them.

| Producer guarantee | Required consumer evidence | Limit |
| --- | --- | --- |
| One worker commits rows and declared effects atomically before acknowledgement | Real temporary SQLite crash/reopen, concurrent opener refusal, final-group drain and integrated root shutdown | Process crashes do not establish power-loss safety |
| Pending/uncertain user alerts retry only under their declared policy | Dispatcher tests for final refusals, temporary-failure backoff, closed-ask cancellation, same-connection current leases and own-ask response isolation | User alerts can duplicate; native Herdr has no operation-key deduplication |
| New asks are stored even when the first alert is not confirmed | CLI tests for actual `notified` evidence, `retrying`, retained IDs and fallback when recording fails | A timed-out recording request may have committed and can also produce a fallback alert |
| Replay and domain state have separate retention | Row/age/service-incarnation cursor tests; pending asks/intents survive, finished effects trim with their records | Change references are not an exact historical record-body snapshot |
| JSON import is private and idempotent | Exact hash-named backup, unchanged second open, changed-source missing-ID merge, malformed-source recovery and migration/application-ID refusal | Existing SQLite IDs win; conflicting downgrade edits need reconciliation |

The [saved-answer delivery contract](contracts/ask-answer-delivery.md) adds a
separate Q29 candidate for the declared opaque answer verb, verified stdout
receipts and exact owner resend/close. A real SQLite transition matrix, actual
Chat source/compiled crash schedules and service/CLI/browser consumers establish
finite alternative evidence; no accepted Quint claim is expanded. Native CI and
independent mapping/design review remain required. Herdr deduplication, power-loss
safety and agent read/execution guarantees remain excluded.

This reconciles the remaining baseline entries without treating a component model as a proof of its consumers. Each decision names the required real tests in `coverage/`; existing accepted-delivery CI is baseline execution evidence. New candidate execution is reported in PR #188 and source-bound manifests. Environment-gated live/OS checks retain their prerequisites and may not be reported as locally executed. All Q01–Q43 mappings and alternatives are independently accepted in review 5516249164 within their stated bounds. Final implementation/gate/resource acceptance is recorded in [review 5517420140](https://github.com/IvoryHeart/herdr-world/pull/188#pullrequestreview-5517420140); accepted PR #188 merged as `481ca1e8`. Mandatory consumers and excluded claims remain binding.

## Shared model consumers

| Area | Mapping and required consumer evidence | Limits |
| --- | --- | --- |
| Q02 Profile service and persistence | Manager replacement and drain guarantees are consumed by profile persistence/retry admission; real profile tests retain default persistence, rollback and cancellation during cleanup. Local recovery consumers cover capped backoff, explicit Reconnect, cancellation tokens and manager generations; the production native-socket fixture covers late readiness, non-actionable failed topology and fresh qualified admission. Offline ownership adds [direct CLI/process evidence](contracts/connection-registry.md): all 24 independent edit admission orders, real two-process writers, startup/discovery races and process-death recovery. Models: runtime-control, runtime-drain (unchanged scope). | Persistence atomicity and retry clock/jitter remain real integration evidence; manager readiness alone does not prove catalogue consistency. |
| Q03 SSH supervision | Manager currency and drain fence late transport completion. Real supervisor/tunnel tests exercise process exits, cancellation, reconnect classification and private path ownership. Models: runtime-leases, runtime-drain. | Real OpenSSH, OS process and Windows transport semantics remain platform checks; the manager model does not simulate SSH. |
| Q04 Subscriptions | Retired manager owners cannot publish readiness. Subscription tests independently exercise stop-before-ready, stop-during-retry, coalesced drain and callback suppression. The [Herdr observation baseline](#herdr-observation-baseline-q04) adds direct runtime/snapshot consumers for `world-protocol-identity` task 4.1. Models: runtime-leases, runtime-drain. | Subscription retry progress requires actual timers and transport behavior; model producer guarantees do not prove callback consumers. Baseline tests characterize log-only closure handling; changing it is #1774. |
| Q05 RPC/HTTP routing | Qualified manager leases supply dispatch authority. Protocol and HTTP tests check malformed/stale generations, explicit rejection, legacy omission and cancellation of stale streams. The session-link routing fixture combines the real manager, RPC dispatcher, runtime handlers and filesystem lookup with a synthetic external transport; identical pane IDs stay isolated, and replacement during confirmation or immediately before transport dispatch cannot report a link. Models: runtime-leases, runtime-control. | No model substitutes for endpoint parsing or HTTP stream cancellation; legacy compatibility is scoped separately from explicit admission. |
| Q07 Terminal input/reconnect | Real Bridge replay covers transport retirement and late-socket replies; creation replay covers uncertain dispatched mutation without retry. API and terminal recovery tests supply input-specific consumers. Models: chunk-assembly, creation-flow. | Creation is not a model of terminal bytes or resume clocks; uncertain input, compressed frames and browser lifecycle remain direct/browser tests. |
| Q15 Focused operational contexts | Captured owner/generation and colliding native IDs are exercised through real store/Bridge replay. Store and concurrent-context tests verify inactive-host operations and context isolation. Models: creation-flow, browser-preparation. | React context binding and all operation kinds remain actual consumer tests; generic readiness is insufficient to select an operational target. |
| Q16 Resource caches | Runtime currency remains the cache admission identity. File Explorer regressions independently reject retired prefetches and in-flight previews while preserving healthy contexts. Models: browser-preparation, runtime-leases. Selected agent-worktree identities/revisions now separate RPC/HTTP roots and caches; stale-occupant and real linked-Git tests cover the adapter. Actual Inspector tests reject delayed old-binding previews and callbacks across same-path root replacement while retaining path preferences. | Browser focus generation, transport epoch and runtime generation remain different tokens; the model is not a proof of every resource-cache callback. |
| Q18 Watchlists | Runtime retirement and observation epochs establish producer boundaries; real watchlist tests enforce exact identities, bounded/idempotent admission and old-revision/reconnect behavior. Models: runtime-leases, browser-refresh. | Watchlist revision is independent of observation epoch; its real store mutation/revision tests are mandatory consumers. |
| Q19 Presentation capacity | Real allocation is compared with the independent exhaustive finite allocator across 5,103 configurations and six asymmetric host orders. Tree/graph tests retain ancestor reservations and projection capacity. Models: space-admission. | Finite three-host allocation does not prove arbitrary tree/graph projections or all capacity domains; projection integration remains necessary. |
| Q20 Shared entity identity | Real object preparation and allocation preserve qualified host identity; object/tree tests check dense cancellation, colliding IDs and ancestry projection. Models: browser-preparation, space-admission. | Model preparation uses small synthetic topology; dense cardinalities, labels and layout require implementation/browser tests. |
| Q25 History/task/checkout reports | Captured runtime authority applies to checkout report reads. Real history/task parsers and checkout tests check transcript order and exact live session identity. Chat infers no conversation: session-resolver, conversation-matrix and process-conversations fixtures check that it reads only World's publication (process record, runtime report, launch arguments, then the agent's folder), that neither a Codex title nor a folder search replaces it, that a folder claim names nothing when two agents of the harness share the folder and is never Send authority, and that contradictory reports refuse input. Compressed Codex fixtures cover local/SSH representation changes, plain-file precedence, duplicate rejection, bounded decoded prefixes, malformed data and original exports through History/Chat handlers. Claude SSH fixtures exercise production POSIX discovery/stat/read payloads on a disposable filesystem with synthetic Herdr read/send/receipt and stale-session guards, refusing duplicate or malformed results and isolating connection targets. This is adapter evidence, not native SSH/Claude acceptance. Models: runtime-leases. `conversation-send-menu.test.ts` (send guard): with a captured menu on screen, a message or command is refused with nothing typed, and sent once the menu closes; a command queued while the agent works is not queued twice. `conversation-send-boundaries.test.ts`: unreadable, malformed, cut-off, stale-working and mid-preparation menu screens refuse typing; identical commands are reserved before dispatch, kept after a lost acknowledgement, scoped to session and busy interval, not cancelled by dismissal. `conversation-send-repair.test.ts`: definite native refusals permit retry; malformed/unknown/blocked and pre-dispatch observations preserve both reservations and waiting, with controlled-promise schedules rather than timing guesses. Its local/SSH controls and browser-baseline regressions preserve same-session assistant quotes, including the recognized Claude message prefix; boxed/cut-off or blank-padded menu evidence still refuses without offered answers, and a changed terminal/state witness in the final native read refuses just as a changed session does. Actual menus and unreadable screens still refuse. `pendingSends.test.ts`: waiting is shown only for service-held commands (static render; no native execution claimed). | Session identity is a distinct consumer guard; parsing external formats uses direct fixture tests, not a manager guarantee. A folder claim can name another earlier agent's session in that folder; it never proves client identity, cannot send or answer, and cannot persist a link. |
| Q32 File search and annotation drafts | Runtime-qualified late-result admission is the shared rule; real File Explorer tests exercise retired prefetch/preview and annotation tests retain durable checkout identity and stale anchors. Models: browser-preparation, runtime-leases. | Draft persistence intentionally uses durable checkout identity rather than transient generation; glob expansion and anchor reconstruction remain pure/fixture tests. |
| Q37 Whole-service startup/shutdown | Manager shutdown prevents new starts and drains retained owners. Startup/shutdown tests verify listener availability, one shared drain and forced exit deadline. Models: runtime-control, runtime-drain. | Actual listener/process/service-manager lifecycle and forced-exit policy are integration/platform evidence; models do not prove OS termination. |

### Herdr observation baseline (Q04)

`world-protocol-identity` task 4.1 pins the observation baseline; issue #1774
corrects its former log-only closure handling without changing the wire protocol.
`server/src/connections/runtime-observation.test.ts` runs
the actual legacy runtime, subscription loop, runtime operations and
`WorldSnapshotService` against a fake Herdr transport. A synthetic ready registry
keeps the runtime generation fixed, and the event consumer invalidates the owning
snapshot service as the service does. Completion promises establish ordering;
fake timers advance the legacy subscription retry, and a controlled snapshot
clock crosses cache expiry without a wall-clock wait.

The runtime and snapshot cases below start with `Q04 baseline:` or `Q04 recovery:`.
`server/src/world/world-cross-view.test.ts` adds the actual replica and view/CLI
consumer case. `event-subscription.ts` owns lifecycle invalidations and
`snapshot-invalidation.ts` holds the observation barrier; neither owns a runtime.

| Baseline | Direct case |
| --- | --- |
| A read can finish before ACK; ACK forces all four lists again | `reads start before ACK and every ACK forces a reconciling re-list` |
| Hard invalidation rejects each of two successive topology-dirtied reads, emits follow-up notices, then admits and caches a clean, actionable read | `topology-dirtied reads are rejected and follow-up reads progress until clean` |
| Activity-only invalidations permit both successive reads to publish but keep them dirty for the next read | `activity-dirtied reads are published and follow-up reads progress until clean` |
| Lost events re-list on the same ready generation; closure retains stale, non-actionable topology through activity and expired fallback requests until ACK and re-list | `closure retains stale topology until re-ACK and a reconciling re-list` |
| Rejected closure and a refused retry cannot restore authority; a subsequent ACK and identical re-list can | `rejected closure and failed retry keep cached topology non-actionable` |
| Closure fences an in-flight read; after ACK, two successive topology-dirtied reads are rejected while activity-only reads publish and stay dirty, then a clean read is cached | `topology events preserve follow-up progress after closure`, `activity events preserve follow-up progress after closure` |
| Closure fences an already-gathered cached reply; a replacement generation is independent | `closure fences a cached reply gathered before publication` |
| Town, Desk and CLI keep the same last topology as stale, offer no node capabilities, refuse a CLI colour command without writes, retain healthy sibling authority, then restore after ACK/re-list | `subscription closure: Town, Desk and CLI retain stale topology without actions until re-listed` |
| Two refused subscription attempts leave fallback snapshots readable and actionable | `repeated subscription failure leaves a ready host readable and actionable through fallback` |
| Conflicting workspace and pane-move payloads before ACK and live do not alter retained or freshly read topology | `pre-ACK and live event payloads never replace the listed model` |

The hard-invalidation fence predates this task
(`0ee0ad2b6ce39f73d30a1022a8a2fbb2df54a193`); unconditional dirty-read
publication was outdated planning text. The unchanged stacked base's four runtime
characterization cases and 44 snapshot cases passed (340 assertions), demonstrating
that closure retained `stale: false` and `actionable: true` without a new list. The
#1774 recovery expectation failed against that implementation before the fix.
The shared published authority therefore now removes the possibly stale actions;
no view-local state or workaround is added. Event payload patching stays deferred.

These finite characterization and recovery cases add consumer evidence to Q04's
unchanged runtime-leases/runtime-drain ownership models. Direct schedules drive
both closure outcomes, failed retries, read and publication suspension boundaries,
activity/topology invalidation, generation replacement and actual view consumers;
a duplicate ownership model would not test these callbacks or cache reads. They do not establish arbitrary transport liveness,
wire buffering, native reconnect timing, or a clean snapshot while topology
never settles. The full verification gate in PR CI and independent review remain
required; focused tests alone do not constitute that acceptance.

### Hosts scope admission (Q15)

`useHostsFilter.test.ts` mounts the production hook with the shell's actual store
selectors and `refreshConnections`. A deferred service reply plus 150 ms of test
time proves saved beta survives an unready catalogue; successful populated and
empty admission then preserve beta or restore All hosts with the exact removal
explanation. The hook renders the actual `HostsControl`: after empty admission,
its status element must contain that explanation; populated admission must have
no removal feedback. This headless renderer probe checks presence, not responsive
geometry or focus. Partial removal, remount persistence, malformed saved values,
deduplication and empty explicit scope have direct hook consumers. The service
reply is synthetic: this does not prove transport parsing or browser rendering.
`HostsFilter.quick.browser.test.ts` retains responsive controls, rendered scope/navigation and
feedback, focus and real terminal lifecycle, including every Town case. Existing
store/Bridge and model consumers remain mandatory; the catalogue/filter
composition adds direct finite evidence, not a new protocol/model claim.

### Watch status consumer (Q18)

`useWorldObservation.test.ts` mounts the production observation hook, actual
watchlist store and actual host projection in an isolated DOM on controlled time.
The harness now mounts the real Inspector controller, `useWorldVisualActions`
and `CommandCombobox`: the actual publication callback carries the extension to
the real Actions menu. Reopening the menu after each observation change checks
its captured pending and unavailable-only detail text in the DOM. Two independent
production publication mutants suppressing either state must fail those rendered
assertions. This proves feedback presence, not browser geometry or trusted focus.
Runtime observations are synthetic inputs supplied at the external-store read
port; watchlist refresh consumes deferred synthetic service replies. Current
healthy-host counts survive an unavailable peer; old/missing revisions stay
pending, and an unavailable-only scope reports empty observed coverage without
using hidden-host counts or sending mutations. A revision-advancing watchlist
reply makes older observations pending at its named completion. These replace
the pending-revision and offline-only assertions in `HostsFilter.actions.quick.browser.test.ts`.
Desktop/phone browser cases still require the actual Actions menu to render the
current counts and unavailable-host explanation; every other Actions/Town case
stays. This does not prove service admission, topology production, transport or
focus; existing mandatory consumers and model bounds remain.

### Chat source navigation (Q16)

The source-link parser fixtures cover absolute/relative paths, encoded names,
line locations, escaped filename delimiters, root filenames, whole inline-code
paths with spaces, prose exclusions and traversal refusal. Command arguments and
multiple references retain individual links and line targets. Scoped code-span
click cases cover comma/semicolon boundaries, mixed basename/path items,
no-space comma lists, executable-directory prefixes (including relative, home and
non-system absolute `bin`/`sbin` installations and virtualenv `Scripts`) and punctuation inside a
single filename. Bare names use
source/doc-format and context hints rather than linking dotted prose or code
identifiers. The real
Markdown/Inspector source-link
consumer rejects mismatched host, runtime, pane/session and missing worktree
bindings, and discards pending previews after binding replacement. Desktop and
phone Chrome fixtures use the real Chat and Inspector to open the same file at
two requested lines through a qualified agent-worktree read delayed across
equivalent fresh RPC observations. Notice replacement and the actual unbound
Spaces host retain their separate consumer assertions. These direct
consumer/browser cases complement browser-preparation and runtime-leases;
a new model would not establish Markdown parsing or CodeMirror line targeting.
Filesystem containment and symlink admission remain the existing service adapter's
responsibility and retain their current real filesystem tests.

### Worktree resource handoff (Q16, Q34)

`WorktreeLifecycleDialog.test.ts` replaces the HostsFilter resource scenarios for
runtime retirement/disposal during `worktree.open`, closed-target refresh/retry
and failed workspace validation, plus the remembered-live-target retry count.
It mounts the production dialog and uses the real `requestWorkspaceInspector`
on the fixture clock. Synthetic service/operational ports deliberately return
late results without fencing, so the dialog's own cancellation/current-client
checks must prevent an Inspector request. Explicit admission rejection exercises
its recoverable opened-workspace state, target validation and retry decisions.
Accepting the retried admission after both Refresh and direct validation must
close the dialog exactly once after two checkout opens; accepting a remembered
live target closes it without another checkout open.
Each moved scenario has a production-code negative control.

The controlled receiver does not publish a real Inspector or prove RPC binding.
The retained desktop/phone Files and Changes routes, rejection rendering/focus,
native file input and download lifecycle stay in `HostsFilter.resources.quick.browser.test.ts`;
existing store/lease consumers remain required. These finite component policies
add direct evidence to the existing runtime/cache boundary without a new model
or a claim about arbitrary concurrent workspace/transport schedules.

## Direct implementation, browser and platform alternatives

| Area | Selected evidence and reason | Limits |
| --- | --- | --- |
| Q08 Terminal composition/touch/clipboard | Real xterm/browser composition, touch and clipboard transitions are the executable subject; synthetic abstract key transitions would omit the shipped core duplication that the regression reproduces. | IME/browser/clipboard behavior depends on platform events; supported browser scenarios are exercised, not every device keyboard. |
| Q09 Terminal composer and shortcuts | Pure command resolution/catalogue and qualified draft tests cover aliases, key normalization and owner identity. The real Chat wrapper DOM consumer activates production connection/runtime scopes, covers managed and legacy epochs, retirement, IME-safe Ctrl/Cmd+Enter send, multiline Enter, overflow command browsing, isolated drafts and transactional refusal restoration. The maintained AgentChat browser consumer covers qualified sends, attachment retries, pasted screenshots and sending their paths with secure-context-only APIs absent; source race tests cover native queued admission and unchecked slash-command receipts. Chat's ⋮ key controls reuse the configured Terminal shortcuts; `chatKeys.test.ts` maps every Terminal control to a Herdr key name or disables it, and `chatMenus.quick.browser.test.ts` sends them only to the shown session. | No abstract shell semantics or automatic command execution is claimed; terminal dispatch authority is covered separately. |
| Q10 Aggregate observation | Real snapshot tests exercise retirement during construction, expired catalogue scheduling, failed-host stale topology and healthy sibling publication with bounded synthetic transports. | Snapshot integration is the selected consumer evidence for manager authority; no exhaustive claim over arbitrary host topology or transport schedules. |
| Q11 Observation scheduling | Real controlled scheduling tests exercise 32 hosts, three stalled priority owners, slot release, repeated invalidation rotation, overlapping priorities and cached hosts without refetch. | These are explicit adversarial scheduling scenarios, not a liveness proof. Eventual progress assumes completed transport turns; stalled-owner deadlines and capacity remain implementation tests. |
| Q22 Tab/pane layout, pins and reorder | Direct pure layout/pin/reorder tests plus queued visible-layout retirement tests cover owner-keyed state; Q21 adds bounded window reducer exploration. | All tab cardinalities and asynchronous native layout responses are not exhausted; captured generation checks retain their implementation regressions. |
| Q24 Desk receipts and review marks | Outside-filter reveal adds finite live-read and deferred-retirement identity cases plus desktop/phone shell consumers for explicit filter widening and independent Inspector ownership. Fixture receipts retain their tests. Shared service metadata adds direct bounds/expiry/conditional-Undo and session-replacement tests; captured-lease RPC tests, two-WebSocket service tests, cross-browser Desk UI tests and deferred revision/socket-epoch schedules check the real producer and consumer boundaries. Fresh-observation callback admission remains covered by Q10. The 41-agent paired registry/store projection checks marks in both directions with unequal polling coverage, filter changes and later native activity/stops. Native progress counters from the already-fetched agent.list rows detect complete turns between snapshots, including after observation expiry; pane-only harness/session identity and matching metadata keep observation aligned with browser projection and RPC admission. Missing pane identity is never supplied by an agent row; qualified adapter and snapshot wiring cases reject ambiguous or stale progress. Stable stop IDs keep unchanged Done and Idle review marks across 13-hour display-time expiry; the real browser consumes expiry and new-stop publications. Deferred RPC cases fence session replacement, return to an original fingerprint and bounded-observation eviction; the actual Desk browser checks next-card focus for keyboard and button marks when publication precedes the awaited continuation. Real receipt/browser consumers include stable stop IDs in refresh and currency, reject late preceding-stop reads, keep marking disabled through pending/first failed refresh, and discard the old report when repeated failure settles as unreadable. Expiring only a display time does not refetch an unchanged stop. | A summary is presentation evidence, not proof that external work succeeded. The finite metadata rules are tested directly; this adds no claim of arbitrary transport liveness or authenticated user identity. |
| Q29 Task notifications and Web Push | Real notification listener/push tests and durable task notification tests exercise session-safe clicks, endpoint validation and persist-before-dispatch/dedup across restart. Finite harness-support cases and the real shell handoff consumer cover the Agents open preference and Terminal fallback using the admitted pane, including qualified sibling-host Spaces routing and an agent omitted from the aggregate view. Immediate refusal preserves the current Inspector; a session turnover during queued admission restores it unless another user action replaced it. A delayed older Beta request cannot retire, focus or activate after newer Gamma admission; native-queue and post-focus cancellation cases exercise the same captured request guard. The real hook and admission helper also cover an older retirement followed by an unavailable, session-refused or focus-refused successor: the original Inspector returns, a newer user selection is preserved, and successful Gamma presentation survives the canceled predecessor. Existing runtime/session replacement and navigation-retirement cases retain the authority boundary. | Presentation preference adds no new ownership or recovery protocol, so direct consumer cases complement the existing admission tests. Dedup is scoped to recorded occurrences/sessions; it does not make external push delivery exactly once. |
| Q30 Browser authentication | Real HTTP tests exercise authentication, PIN/rate budgets, cookies and browser admission; real request/response semantics are the security boundary. | No new abstract authentication model replaces protocol/security tests; trusted-single-user and supported deployment assumptions remain unchanged. |
| Q31 Files/uploads/previews | Real filesystem/upload/path tests exercise traversal, native cwd, publication and cancellation using owned synthetic fixtures. | Filesystem permissions, symlink/path and upload semantics require implementation/platform evidence; no universal filesystem or remote atomicity claim. |
| Q33 Git actions/auto-sync | Real Git repositories and process tests exercise dirty-tree refusal, fetch/merge failures, qualified actions and synchronization. | Git/network/platform behavior and uncommitted user changes are not represented by an abstract branch flag. |
| Q34 Worktree create/remove/hooks | Real worktree/hook tests exercise fetch-before-create, failed fetch, one in-flight removal and retry after failure. | Native Git/filesystem/hook execution is required; shared-operation examples are bounded integration evidence, not all concurrent worktree schedules. |
| Q35 Settings/private-file publication | Owned filesystem and fresh-process tests exercise private namespaces, permissions, settings publication and durable secrets. Instance-lock tests cover atomic bound-address publication and read-only live/dead discovery; two isolated services prove connection edits use only the selected registry owner and token, reject mismatched registry paths and retain offline writes after owner shutdown. A finite HTTP/transport matrix checks refusal and unconfirmed admission without offline fallback. | Actual rename/fsync/permission behavior remains platform-dependent; unsupported power-loss guarantees are not inferred. |
| Q36 Herdr setup/service/update | Real setup/update/service tests exercise verified assets, replacement failures, request budgets and installation ownership. Native compiled plugin fixtures with isolated homes and no Bun exercise every frozen verb and canonical service routing; system installer fixtures reject corrupt/mismatched releases and restore binaries on failed launcher promotion. Explicit persistent setup has CLI/confirmed-HTTP bootstrap tests and per-platform registration-only command traces; running setup never activates or replaces the live process. | OS service managers and downloaded artifacts require supported-platform CI/live evidence; environment-gated checks must report prerequisites/skips. |
| Q38 Optional metrics/cache work | Real provider/HTTP/cache tests exercise bounded read-only observation, unavailable providers, coalescing and validated credential-free configuration. | Metrics do not grant operation authority; provider availability and network deadlines are observed integration behavior. |
| Q39 Renderer and lazy-module lifetime | Real rendering-resource and browser/lazy-module tests exercise graphics destruction, shared texture ownership and reload/lifetime behavior. The Town idle-draw case uses native WebGL context loss/restoration with controlled visibility and test time to check repaint after sleep, deferred hidden recovery, return to sleep and disposal. | GPU/browser/URL behavior requires the actual implementation; arbitrary device/driver failure schedules are excluded. |
| Q40 Binary/control protocol parsing | Wire fixtures and actual endpoint/thin-client/Herdr parsers exercise protocol versions, truncation, close buffering and codec negotiation. | Chunk ownership has maintained models; byte parsing remains direct fixture/protocol evidence across supported versions, not all byte strings. |
| Q41 Release/package/CI orchestration | Real packaging/installer/release/CI tests exercise archive validation and dependency gates; actual platform/release workflows supply distribution evidence. | Local tests cannot establish every packaged platform or published asset. Protected validation and release checks remain required. |
| Q42 Preferences/filters/shortcuts | Pure bounded key parsing and browser storage tests exercise namespaces, canonicalization, quotas and newest explicit preference. | Storage quota/browser implementation behavior remains direct evidence; preferences do not authorize downstream operations. |
| Q43 Rendering/layout/search/metrics/site | Actual production-context/browser/layout and generated site-content tests exercise rendering, search projection and published content. ConcurrentContexts checks phase-specific terminal lifetime and stable Board card observer registrations during status-only refreshes at desktop and phone widths; direct ref tests cover replacement, removal and abandoned renders. | Pixel/layout/performance/device outcomes require real rendering and supported browser/site checks; no model of every device or accessibility event schedule. |

### OpenSpec feature map and archive (Q41)

Lookup/source-admission fixtures and the JSON CLI check capability ownership directly.
Archive calls are synchronous under one workflow concurrency group, so there are no
independently completing item operations to model. Synthetic Git dates and actual
pinned-CLI deltas check ordering, skipped incomplete tasks, the successful prefix
and restoration at a real conflict. A workflow guard checks one bot branch and no
main push/automatic merge. An interrupted disposable checkout cannot publish before
the final commit/push; the next run rebuilds from main. Hosted concurrency, branch
protection and independent review remain required platform evidence. This extension
is candidate evidence, not acceptance inherited from the earlier Q41 review.

### Stored Groups (Q43)

Properties come from the Stored Groups requirement: pooled lead/builder roles
belong to one Pod per address, reviewer may span Pods, terminal Teams alone
magnetize/prune, unresolved addresses never guess an occupant, and group edits
plus bounded attribution persist atomically. `shared/groups.test.ts` exhausts
36 two-Pod role combinations and exercises canonical address scope, restart,
away/ambiguous resolution and custom-kind isolation. `board-groups.test.ts`
covers read-only legacy migration, all three conflicting-role paths and
confirmed transfer, rollback/stale revisions, member/role/participating-Pod
caps, 64-entry promotion diffs, no-op suppression and 128-event deletion
attribution. Existing relation/store/CLI tests retain terminal grouping,
pruning and undo; the browser adapter also proves Pod-only data does not scan
terminal topology or enable magnetic Ungroup.

Group form properties require preserving reviewed intent across concurrent edits:
Add binds the Board revision when opened and retains it through confirmation;
Add/Edit/Roles keep their drafts until a successful write, expose conflicts in
the form, and accept a refreshed Board revision only through explicit review without retry.
`GroupsWindow.quick.browser.test.ts` executes the real forms and Board store at desktop/phone
and reference viewports: another client's Team assignment is preserved by a stale
Add, a pre-confirmation edit refuses transfer, and retained drafts save only on
explicit resubmission. A replacement in the selected terminal cannot retarget a
Pod address. `groupActions.test.ts` also checks captured generation/session/name
witnesses and same-connection duplicate-name refusal. Real browser interaction
and atomic Board conflicts directly exercise this finite contract; they do not
establish arbitrary UI schedules or authenticated crew roles.

Group read-model properties come from the Group projections and derived facts
requirement. `shared/groupViews.test.ts` enumerates all 36 pairs of the six
roll-up states and covers qualified Room/Desk projections, separate stored
refs, deduplicated members/work, away/ambiguous exclusion and generation/session
work-link matching. `shared/groupObservations.test.ts` exercises both actual
service and browser adapters against the same fixtures: current-generation
admission, canonical full agent names, replacement-session refusal, conflicting
names and no display/harness fallback. These are bounded observation and pure
projection checks, not runtime leases or a proof of source completeness.

Direct exhaustive and service evidence fits these pure finite validation rules
and the existing atomic Board write. No new scheduling or authenticated caller
protocol is introduced. Board/Town browser checks remain necessary for real
layout and gesture outcomes. This does not prove human-only role editing,
permanent audit retention, or untested Groups roster behavior.

### Shared Town move execution (Q43)

The existing Town desk/agent move contract supplies the properties: one queue
per captured connection, retired-generation refusal, topology/colour capture at
queue admission, unchanged rollback/uncertain-step behavior, and Board following
only from confirmed or positively observed topology. `town-move.test.ts` uses
the actual RPC adapter and native move functions to check the injected shared
queue, a retired queued generation, known partial-failure reconciliation,
unknown topology without retry/anchor guessing, and the shared appearance
contract's reconciliation before the next queued move starts. This supersedes
the pre-appearance extraction's outside-queue following order.
Existing `desk-move.test.ts` retains
the full native move/rollback fixtures. The fixture was moved unchanged to a
shared test helper. These controlled promise schedules and actual transformations
are direct bounded adapter evidence, not a general temporal progress proof.

### Group CLI and shared Town moves (Q43)

The CLI's allowed/forbidden cases follow the stored/projected Group ownership
requirements: aliases do not change kind, ambiguous names never choose a member,
lead/builder transfers need explicit confirmation, and promotion requires every
terminal-to-address mapping. `world-cli-groups.test.ts` exercises the actual
service edits, retained deletion attribution and role preservation;
`cli/world-groups.test.ts` checks parser intent and preview-before-mutation output.
These edits have recent Group attribution rather than Board ledger undo. Markdown tests add explicit table parsing/escaped rendering, duplicate role/Now-column and separator-width refusal, and actual service all-or-none import, existing-name refusal, role-conflict rollback and sender attribution; the CLI test proves only the selected file is read and piped Markdown stays Markdown. No file watcher or resynchronization is introduced.
Terminal/pane selections for add/lead/reviewers refuse a Pod address when its
Herdr name matches multiple current terminals on that connection; actual service
tests cover each command, preserve Board state on refusal, and retain intentional
explicit-address edits.

`group-move.test.ts` drives the real native move orchestration and the actual CLI
HTTP service. A controlled queue blocker demonstrates the same injected queue as
RPC, changed occupants refuse before any move, retired queued leases make zero
Herdr calls, and terminal witnesses refuse changes after preflight.
Room/Desk preview witnesses include only explicit pane/terminal/tab/workspace
identities, name and session, rather than incidental runtime rows. Both move
paths accept status/focus/revision-only changes; changed occupants and missing
destinations still refuse before a native move. Known partial
failure reconciles Board anchors from observed terminals; lost replies with
unreadable topology return Unknown without retry. `town-move.test.ts` retains
move-and-document serialization checks, while native desk/pane tests retain
rollback, last-room consent and uncertain-step contracts. Actual native move
regressions add spawn claims and explicit colours after the preview: the moved
desk keeps its explicit choice or retains parent inheritance without saving a
new default override.
A delayed-probe regression changes colour and status during a post-move probe;
CLI movement preserves both latest fields at the witnessed destination, using
the same appearance reconciliation as RPC.
Real appearance-RPC schedules in `town-move.test.ts` admit saves against the new
native tab/pane IDs while moves are pending, then retain destination status,
colour and avatar updates/resets through reconciliation. Partial patches keep
untouched source fields, and a first destination save needs no source record.
`appearance-edits.test.ts` checks per-field commit ordering, reset versus no
write, effective compensation values, both alias insertion orders converging
onto a third rollback ID, identity replacement/pruning and history
bounded by live bindings. These extend the existing direct move/RPC evidence;
they do not add a persisted schema or authenticated-principal protocol.
Field ordering is a finite choice within the existing atomic Board writes;
commit-order permutations and the actual RPC schedule exercise that choice
without duplicating its reducer in a separate model.
The Group conflict consumer also checks an unrelated Group's edit: the hint
identifies the whole Board, retains the current Group values and still requires
explicit review. Source roll-up tests
distinguish current, stale and unknown work so unavailable counts cannot claim
a confirmed limit warning.

Direct finite cases and controlled promise schedules are the proportionate
alternative here: they execute the production transforms and adapters, rather
than modeling a duplicate CLI parser. This does not authenticate sender claims,
prove every external Herdr interleaving, or extend the bounded history into an
audit. The revision-only publisher extraction has no contract impact: it preserves the exact type/revision payload, explicit send context, synchronous error behavior and live client iteration. Full required registry/consumer verification remains a batch-close check.


### Groups roster and revision-bound edits (Q43)

Group action tests cover explicit pooled-role transfer plans, unknown browser
sender attribution, projected-owner refusal, complete promotion admission and
unavailable PR counts. The real BoardDocumentStore/RPC/BoardStore adapter test
proves stale reviewed revisions cannot delete or change a newer Group and return
the current document. The panel's registered browser suite uses real panel/window
components and the actual service Group store/handler: kind filters, away and
ambiguous states, linked PR warnings and a competing edit during confirmation at
actual 320/360/390/430/1280/1440/1512/2560 CSS-pixel widths and explicit heights. The fixture includes the required
snapshot coverage and asserts admission of its current connection before UI
checks. It waits for rendered edit controls, inspects a qualified ambiguous match
without resolving membership, and checks every member after a refused transfer.
Synthetic roster/detail captures for phone, laptop, wide, half-width and portrait
layouts live in [Groups evidence](../docs/history.md#evidence).
Final batch checks and independent acceptance remain required.

The shared GroupOp move is type-only and has no contract impact. The optional
Board revision guard preserves legacy omitted-revision behavior and synchronous
unmatched namespace decline. Direct finite adapter cases fit this existing atomic
revision mechanism; actual panel, gesture and device behavior require the browser
consumer evidence separately.

### Effective Group Interest (Q43)

Requirements supply explicit agent override precedence, Group Focus/Mute/Default,
current unambiguous resolution and effective reachable-focus union. Direct tests
exhaust all 36 two-group/agent combinations, away/ambiguity exclusion and source
explanations. The actual reader covers address restart, force-Watch and stable
consumer identity on unrelated Board edits. With no effective Focus claim,
Default/Mute/Watch reader regressions require no runtime-pane enumeration;
focused claims retain the same current-terminal reachability checks. Real Board persistence tests cover
separate overlays, atomic deletion/dissolution, promotion identity, projection
refusal and opaque ID safety. A real browser-store/chime-source installer test
proves an explicit mute reaches actual chime decisions and force-Watch restores
sound; existing shared shouldChime, chime center, host/device and prune consumers
retain Town-master, motif, seen, device and current-topology boundaries. The
registered panel consumer exercises Default/Watch controls through both the bell
and mobile Attention menu, restoration of Group Focus through Default, and
unchanged needs-you counts at all eight actual viewports. The real Inspector
handoff browser also requires the exact four mobile Attention choices and retains
cross-view persistence and failed-save checks. No terminal choice is copied from membership.
These finite precedence and existing atomic-storage adapters warrant direct
exhaustive evidence rather than a separate model of the same small table.

### Pods in Town Summary (Q43)

Direct rendering checks use the shared Group projection and the actual Summary
panel to cover Pod-only rows, first Now item, current PR warnings, cached/unknown
work, loading/error/empty distinction, placement between Hosts and Spend, and
unchanged reception markup. The production hook mounts the optional section only
while Summary is open. The actual Town browser fixture retains an exact section
order check including Pods between Hosts/rooms and Spend. The registered Groups
browser fixture exercises its real
Groups-open event and shared panel focus path, including minimized-window restore,
at all eight actual viewports. Final batch verification and review remain delivery
acceptance. This adds a projection consumer, not
a new membership, ordering or recovery protocol, so direct consumer evidence is
appropriate alongside the existing Summary and panel tests.

### Mobile Board Work controls (Q43)

The control policy requires: Work remains first and
labelled, note strings retain their own action (including zero), and overflow
removes Notes before Fit and zoom without wrapping. Direct finite tests cover
every available width from 128 to 800 for phone/desktop and zero/nonzero counts,
retaining each action exactly once. Production uses actual measured control
widths on resize and font/count changes, outside the frame/physics loop. The real
Board browser consumer sets and asserts actual 320/360/390/430/1440 CSS-pixel
viewports through Chrome device metrics (window-size alone clamps at 500), with
focus emulation for native note blur, and checks reduced motion:
label/order/touch height and hit testing, one-row bounds, Work opening Pull requests, zero-count
empty tray and a detached string's distinct tray action. Existing Board tests
retain Tidy/undo and note reattachment. This is a presentation projection over
existing callbacks, not a new movement/authority protocol. Five-view screenshots
and the normal delivery gate remain delivery acceptance. The reference-context gallery
also covers 390×844, 1512×982, 1280×1440, 2560×1440 and 1440×2560; narrow
phone checks remain at 320/360/430 pixels. Private mobile images and authenticated PR-list contents are not public verification fixtures.

## Review and remaining obligations

Evidence statuses describe concrete decisions; independent acceptance is recorded separately. Review 5516249164 accepts every Q01–Q43 bounded mapping and alternative. Mandatory consumers and excluded claims remain binding. Final implementation/gate/resource acceptance is recorded in [review 5517420140](https://github.com/IvoryHeart/herdr-world/pull/188#pullrequestreview-5517420140); accepted PR #188 merged as `481ca1e8`. Mandatory consumers and excluded claims remain binding. Review must inspect the intended requirement, model/reducer domain, adapter fidelity, actual consumer tests and excluded claims. Q21 has its separate bounded exhaustive contract. Q26–Q28 retain their separately accepted Ranger storage/permission assumptions.

No temporal progress proof has been added. Successful reachability witnesses show that a tested path occurs; they do not establish eventual completion for all schedules. Scheduler/deadline regressions are bounded implementation evidence with their stated transport/storage assumptions. Additional fairness assumptions need an explicit requirement and review before introducing temporal properties.

### Reviewer RESULT evidence (Q43, #369)

A crew reviewer name is an explicit sender claim, never a verified principal
from a shared GitHub login. Unknown RESULT posts remain separately source-keyed
and linked; an older or later named clear cannot erase that evidence. Reviewed
heads require formal commit metadata or a unique explicit SHA. Ambiguous or
conflicting claims and stale heads cannot establish current-head readiness.
Open findings take precedence over unknown evidence, and unknown attribution
cannot establish clear.

Direct fixtures in `server/src/sources/pullRequestReviews.test.ts` and
`pullRequestDetail.test.ts` exercise canonical and current legacy posts,
quoted/author replies, shared-login refusal, distinct unknown sources, explicit
correction, latest named results, SHA ambiguity/conflicts and typed open counts.
Canonical and formal-current records also carry historical RED/comparison SHAs;
those references cannot supply or contradict an actual reviewed-head claim.
`shared/pullRequests.test.ts` covers readiness precedence; browser decoder and
static review rendering tests cover retention and useful unknown source links.
These are bounded pure parsing/projection rules, so a state model would repeat
the implementation boundary. Existing PR action tests retain browser-only,
confirmed exact-head admission. Real GitHub pagination/completeness and live
browser interaction remain excluded from this local fixture evidence; the
closing batch gate, site build and consumer/CI checks remain required.


### Harness readiness (Q01, Q43)

Only a complete executable lookup may confirm absence; only recognized native
status may confirm sign-out. Failed/partial/unsupported observations stay
unknown, and a retired connection generation cannot publish or retarget a
probe. These properties come from the qualified runtime and readiness contract,
not from treating every CLI exit as authentication evidence.

`harness-readiness.test.ts` uses synthetic processes/records for the parsing and
failure boundary. `launcher-probe.test.ts` exercises captured host, discovery
and process retirement plus actual RPC replies through the qualified publisher.
`shared/harnessReadiness.test.ts`, `agentProfiles.test.ts` and the readiness
summary's static-markup tests exercise safe wire normalization and presentation.
The existing runtime-leases model covers authority; finite parser/consumer
fixtures are the direct alternative for external status formats. This does not
prove every CLI version, native account/SSH outcome, or viewport interaction;
platform/browser checks and the batch's complete gate remain required.


### Failed-host cache and SSH recovery (Q02, Q03, Q43)

A lifecycle report may retire only its exact connection/generation; cached data
must stay stale and non-actionable during discovery and after an older response.
A later ready status is insufficient to restore actions without a fresh admitted
snapshot. Direct invalidation/runtime-store, Board projection/defer and Town
open/motion tests exercise these presentation and consumer boundaries. Existing
runtime authority models remain unchanged; native availability is not inferred.

Profile-service controlled timers exercise default recovery through eight
classified transient failures followed by success, with bounded exponential
jitter, stable healthy siblings, explicit finite retry policy and stop/remove/
replacement/cleanup cancellation. Continuing default retry does not establish
infinite progress or model OS/network failure. Static markup/injected recovery
verbs check explicit truthful controls; real viewport and SSH outcomes remain
closing browser/platform acceptance. See coverage/ for the required tests.

`ssh-preflight-recovery.test.ts` exercises the actual remote HOME discovery,
subprocess error boundary and profile scheduler together. Synthetic local child
processes return eight exit-255 timeouts before success; forwarding and socket
readiness are simulated. Permanent authentication/host-key failures, non-255
exits, invalid HOME output and arbitrary timeout-looking errors cannot acquire
retry. Disconnect/removal fence queued callbacks and in-flight results without
replacing a healthy sibling lease. `process-utils.test.ts` checks structured exit
facts and unchanged messages without serializing captured output. These direct
fixtures extend the existing classification consumer mapping, not its model or
generic-error allowlist, and do not establish live SSH availability, version skew
or a real-device viewport outcome. The closing batch retains full-gate acceptance.

### Native plugin fixture lifecycle (Q36)

The native compatibility fixture awaits the existing bounded, yielding cleanup
after its body settles. Persistent and nonretryable cleanup failures remain
fatal; a dual failure retains the original body and cleanup errors, rather than
letting a finally exception hide an assertion. Direct portable lifecycle tests
and controlled transient/persistent filesystem denial exercise this test-harness
boundary. Existing Windows held-file tests and the HTTP/HTTPS compiled fixtures
supply separate native evidence. No installer policy, model, production launcher
or release authority changed. Local filesystem fixtures do not identify the
lock holder in an earlier Windows run or establish that run's body succeeded.

### Committed Town building signs (Q39, Q43)

Sign refs register only committed DOM nodes and request a renderer frame. Their
registration identity prevents a retiring ref from removing a newer node for the
same host. Pure lifecycle and isolated React DOM tests cover cold commit,
status-only ref stability, culling/remount, late cleanup and suspended renders
that never commit. Roof opacity continues to come from the normal renderer.
The maintained Town browser suite includes phone/wide cold-mount and camera-cull
cases that require visible failed/healthy building signs and receptions without
changing topology or overriding CSS. These browser cases require closing-batch
execution; DOM fixtures alone do not establish pixels, camera/GPU behavior or the
unchanged 200 ms responsiveness budget.

### PR detail freshness (Q43, #372)

Successful list reads do not renew detail authority. Exact head/list-stamp
matching, a bounded original read/expiry time and complete detail coverage are
required; expired, failed, partial and deferred detail cannot pass findings or
screenshot readiness or admit a merge. Cached links remain qualified display
evidence. Source reconfiguration isolates cache writers, and a generation or
expiry change during the live native pre-merge check prevents dispatch.

Injected clock/process regressions in `pullRequestFreshness.test.ts` exercise
expiry plus failure, unchanged cache reuse, changed head, null/missing sections,
partial batches, recovery, 10/20 bounds and unread-tail ordering, disable/window
reconfiguration cache races, source failure and pre-merge expiry/retirement.
Shared wire/readiness and browser decoder/static card fixtures independently
check malformed qualification and stale-versus-current presentation. Existing
isolated mounted-card expiry tests advance the observing clock and invoke its
scheduled deadline without another source snapshot: readiness and fresh detail
presentation retire, an open merge sheet closes, read provenance stays unchanged,
and unmount cancels the deadline. These are actual React consumer checks; the
service retains its independent expiry and native admission checks. Existing
native review/head action tests remain mandatory. This bounded cache/projection
boundary is directly exercised with controlled clock/deferred responses rather
than a new model that duplicates those external-format rules. It proves no
complete GitHub history, network liveness, or operation rollback after native
dispatch; full behavioral verification and browser/CI acceptance still apply.


### Mobile transport presentation (Q06, Q07, Q08, Q16, Q43)

A transport epoch retires operational authority without retiring a same-runtime
presentation. Fresh catalogue admission governs owner removal and generation
replacement; a newly completed qualified focused list governs resource absence.
No terminal input or uncertain mutation is replayed, and the no-frame watchdog
has no automatic navigation action.

`WorldTerminalHandoff.*.test.ts` exercises the production React tree through
incomplete catalogue, unavailable owner and reconnect sequences, retaining
Inspector and split-renderer identities, and retiring only a replaced host.
`mobileTerminal.browser.test.ts` checks last-frame retention, retired push callbacks,
one listener set after reconnect, input suppression, three no-frame failures
and explicit local retry at both phone widths. `WorldInspectorWorktree.test.ts`
preserves cached previews through an outage while still fencing same-path
worktree replacement. `WorldInspectorResourceResume.test.ts` mounts the real
Inspector, Files/Changes children and gate, retaining three file rows through
null worktree binding and delayed same-target readmission, while rejecting
late old-binding responses after replacement. These runners are explicitly
mapped to Q06, Q07, Q08, Q16 and Q43 in `coverage/`. Layout, endpoint-presentation and recovery unit tests
cover exact geometry owners, stale parser completion and bounded retry budgets.
These direct browser and consumer checks are needed for DOM lifetime and event
timing; the existing ownership models and their mandatory consumers remain
binding. Real OS page discard, every mobile scheduler and cross-reload UI
restoration remain outside this evidence.

### Missing-only Herdr installation (Q36)

The generated World formula has no mandatory Herdr dependency. It installs only
World and a launcher into its keg. Normal local startup uses the compiled
runtime's read-only status lookup to preserve any existing Herdr, regardless of
version or installation owner, and any `hc`/`herdr-core` (issue #926). With neither runtime, a generated Unix bootstrap embeds
`scripts/herdr-core-install.sh`: core's release list over HTTPS, the target
archive checked against its published SHA-256, `--version` confirmed, then core
started now and at login and a `core-local` connection saved through
`connections add --core`. Nothing downloaded runs as a script. This path supports
the immutable 0.2.7 binary without calling its upgrade command; a World that
refuses `--core` gets a Manage connections hint. The standalone installer embeds
the same block, checked against the canonical shell. A strict 0.2.7 fixture must
still end with an installed core.
`scripts/herdr-core-install.test.ts` runs the script against a local fixture
release (fake archive, fake `systemctl`/`launchctl`, isolated HOME and PATH):
install, checksum and version refusals, an existing core left alone, and
start-at-login units. The installer tests cover none, TUI only, core only,
both and skip. Explicit installations
and bootstrap diagnose a blocking non-executable entry without modifying it or
repeatedly downloading. Discovery's installed label alone is not admission:
`assertHerdrBinaryRunnable` validates the selected CLI path, and the shared shell
presence check validates the exact selected path from status before early success.
The standalone presence check runs before capability selection, so a reachable
server without a discoverable binary also prevents a second installation. Explicit
upgrades retain their behavior. Metadata,
management and remote/custom-endpoint invocations do not bootstrap. A failed
check or installation warns with retry/opt-out guidance and still starts World,
so remote profiles and in-app setup remain available.

`scripts/generate-homebrew-formula.test.ts` executes the generated Ruby install
method and emitted shell launcher. Its process matrix covers older/current/newer
and externally managed runtimes, missing installation, detection/install failure,
metadata/management calls, remote configuration and opt-out. Controlled schedules
publish older/newer runtimes after status, during download and after the final
lookup; atomic publication preserves them. Checksums and version failures warn
and still start World. The checksum test tampers with a version-valid payload,
and disabling checksum admission independently fails that regression. `server/src/herdr/missing-install.test.ts` independently
exercises the real CLI/upgrader, concurrent installers, PATH discovery and late
file/symlink publication. The standalone
installer regressions independently cover missing-only behavior and owner/version
preservation. These direct process alternatives test the actual shell/Ruby paths;
an abstract model would not establish PATH detection or package ownership.
`scripts/herdr-bootstrap-discovery.test.ts` runs the real discovery and CLI status
producer for default, PATH and explicit candidates (directory, non-executable and
executable controls), and for a running server with no binary. It requires warnings,
no downloads, preserved entries and World startup for blocked paths. The standalone
regression separately records that running status skips the new CLI operation.
The archive-stage check validates the launcher and World inputs. The tap and
Release native CI use `scripts/check-homebrew-runtime.rb` to launch a temporary
World listener with an isolated HOME and PATH: a fake `curl` serves a fake
herdr-core release, so the launcher's real install steps (manifest, SHA-256,
unpack, `--version`) install a fake core that is started once and only logs. It
then reinstalls World and confirms that the existing core's digest stays
unchanged and that it is not started again; nothing real is downloaded or run. World's own connects never start core; only this missing-runtime setup
does. Native acceptance belongs to the exact CI head;
Linux harness results alone do not prove native Homebrew installation acceptance.

### World update notification lifetime (Q36)

Browser-origin/profile notification history is separate from the current update
installation offer. Maintained history and store tests cover repeated/manual
checks, simulated page reinitialization, later versions, restricted storage,
dismissal, disabled automatic checking, failed installation retry and successful
installation clearing. `updateNotification.browser.tsx`, selected by
`uiScale.connections.browser.test.ts`, exercises the real App/Toast/Menu at the five reference sizes,
including accessible attention, visible Upgrade, a blocked channel and the
existing explicit install request header. These bounded UI/storage transitions
use direct tests rather than an OS update model. Fake update replies do not prove
native replacement/restart; existing server/native platform checks remain binding.
The review-repair browser cases add an actual IndexedDB read/write interleaving
and two independent same-origin contexts with exactly one winner, plus actual
menu rechecks with polling disabled and rendered mobile channel guidance. Held
pre-install replies (both available metadata and HTTP errors) cannot replace a
successful-install state; later checks remain admitted. Persistent-storage denial
retains only best-effort legacy markers and page-lifetime deduplication, while a
slow persistent claim fails closed instead of racing a fallback.

## User asks extension (#472)

The existing World question ledger remains the system of record. Direct CLI and
service regressions cover caller-scoped cause keys, withdrawal authority, answer
preservation and wait cancellation. The watcher consumes it through the CLI and
uses its existing action ledger only for receipts; crash/retry, one answer read,
same-head clearing, blocked-seat recovery and held/scoped PR cases are exercised
through that real seam. Qualified-target and queue/marker tests plus actual Town,
Board and Desk browser suites cover the presentation. Notification tests bind the
original terminal/session, reject a reused pane, suppress initial-backlog and
duplicate announcements, reject obsolete socket replies, and retain local OS
notices when Web Push is selected. These are finite ledger and direct consumer
schedules; a separate model would duplicate those rules. Existing endpoint,
lease, navigation, browser and protected verification gates remain mandatory.
No OS delivery while every browser is closed is claimed by client announcements.

Review-repair cases cover lost creation or recreation replies followed by a
cleared cause, successful withdrawal with a lost reply followed by recurrence,
permanent refusal retired with one feed explanation, and answer read-back once.
Acknowledged-answer variants cover lost replies, process crashes and withdrawals
that never reached World. Pending recreation followed by a hold, scope removal or
head replacement retains its receipt without reading the old answer again.
Legacy superseded rows without receipts make no CLI call or feed entry; keyed
not_found cleanup never claims that the old occupant's question was withdrawn.
These bounded schedules consume the real watcher store and existing CLI seam.
The real CLI/ledger tests check self-scoped withdrawal by key without creation,
retained answered repeats and explicit human withdrawal output. A real projection
with six finishes checks shell-question priority, and the Town browser consumer
checks its bounded reception entry and single-action original-terminal route.

Placed, named and dismissed asks (#493) stay on the same ledger. A caller the
service cannot verify keeps an unverified actor, no cause keys and the shared
allowance; the service records its claimed pane's connection, runtime, terminal
and session only when exactly one local Herdr has that pane, so remote, unknown
and ambiguous claims stay in the question list. Every competing local read must
explicitly prove absence: actual CLI regressions cover a match plus timeout,
unavailability, unsupported method or malformed reply in both host orders, a
malformed sole-local reply, confirmed absence, and exclusion of unknown remote
hosts. The caller stays unverified and retains the shared allowance and cause-key
restrictions. User dismissal is a closed
state beside answer and withdrawal: service, CLI and watcher cases check that
waits end, answers are refused, a keyed repeat returns it until the asker
withdraws, and the watcher does not re-ask a dismissed cause. The service asks
Herdr before its synchronous cause, allowance and insertion step, and a
slow-Herdr case checks concurrent keyed repeats and the shared allowance. Rail markup, pure
naming and the Town browser consumer check one unverified mark, Open agent, and
reception clearing on Dismiss without an answer. These are finite ledger states
in the existing consumers; no model or new authority is claimed.


### Browser startup and ask notification composition

Fresh-process coverage initializes browser storage, imports the asks model first,
and then requires application state and its saved notification preference to load.
The real `main.tsx` entry also runs through Vite in Chrome with isolated synthetic
proxy endpoints: uncaught startup errors, rejected imports and ErrorBoundary output
fail acceptance before the mounted shell is credited. Both checks reproduce the
reported initialization failure before repair. Late notifier installation on the
existing shared model retains quiet backlog loading and one announcement per new
ask; the existing notification-policy consumers retain runtime/session authority.
These are direct JavaScript/module and browser consumers, with no abstract-model
claim about arbitrary import graphs or live external runtimes.

### Board attention, appearance and pane moves

Board's Next selector consumes the existing qualified aggregate and shared
questions placed on their pane, including shell questions. Direct fixtures cover
native order, wrapping, shells and stale hosts. Appearance fixtures validate the
surface and five independent status colours; the real Board browser checks
palette changes, reset and persistence without modifying shared card colours,
plus the Help entry point.

The pane-drag consumer uses the existing shared gesture machine and a
qualified World `placement` command (the service's pane move). Its direct request tests reject foreign, stale and
replacement-runtime targets before dispatch and preserve uncertain outcomes.
The Board browser checks mouse and touch hold, cancellation, stationary source
cards, refusal of tabs hidden by overlays and last-room confirmation. Existing
service move, rollback and string remapping checks remain mandatory; these
consumer checks add no model claim
about native Herdr execution or arbitrary pointer schedules.

The native-input/CDP production harness also runs the documented maximum scale:
three hosts, eight workspaces per host, fifteen tabs per workspace, using its
existing seventeen-pane tab load. Board and the Town baseline run at 1440 px and
390 px with the same work-ceiling checks and input acknowledgement measurements.
Initial projection and a fresh observation with two stalled hosts are
included; every input retains its original host and runtime. This is a repeatable
synthetic Chrome workload, not a network or runtime latency guarantee. Existing
larger dense cases and their work ceilings remain unchanged.

Board review repair (#222): the direct Next tests retain native position after an
answered pane and include shared questions placed on shells. The appearance test
compares every default with the CSS palette for both themes and surface overrides.
The Board browser scenario uses a real single-pane source in another room, derives
the fake service's last-room refusal from that topology, and checks the separate
card gesture, mouse/touch pane gestures, cancellation and explicit confirmation.
These extend Q22/Q42/Q43's existing direct consumer evidence; no new authority or
ordering state machine is introduced.
The maximum-scale Board input acceptance records p95 and worst-event input
delays alongside work-ceiling checks. Dense room summaries batch same-status squares into SVG paths;
direct rendering tests check every agent/shell contour in 17- and 255-pane rooms,
both zoom geometries and a bounded path count. The same batching covers small
nonempty rooms on large boards, while empty rooms draw no surface. The actual
concurrent-context consumer bounds each summary's drawing nodes and retains its
complete workload and input-delay measurements at desktop and phone widths.
This preserves status and pulse presentation without thousands of independently
animated DOM nodes. CPU-throttled before/after runs
supplement the native-input consumer and its deterministic work ceilings.

### History input and mobile shell launches (Q09)

History Details Chat shares the terminal's in-memory runtime-qualified draft and
submission lock. AgentHistoryComposer DOM regressions cover image-path recovery,
IME, touch release, failure restoration and a separate busy/unknown-agent
confirmation, including unknown Codex readiness. Pure status fixtures cover absent
and unrecognized Codex statuses; repeated Enter cannot confirm terminal dispatch.
The AgentHistoryDrawer browser consumer deliberately gives the transport epoch
and admitted runtime different numbers: History must read the terminal draft,
send once to its captured pane, and refuse/restore after client retirement.
AgentLauncher DOM and TerminalView input-mode consumers cover target replacement,
per-connection saved commands, single-line validation, empty-draft admission,
exactly one command with Enter and recovery after failed sends in both input modes.
These direct native-input consumers extend Q09's accepted alternative; no abstract
shell-execution guarantee is added. Q25's conversation fingerprint, read-only Codex
inference and receipt boundaries remain mandatory for primary Chat.

### Headless conversation identity (Q25)

`process-transcript.test.ts` checks finite combinations of writable/read-only,
regular/non-regular, unique/ambiguous/duplicate/deleted native descriptors,
start-time changes, truncated/oversized evidence and invalid process IDs. It
executes the production host command against real synthetic writers on Linux
and macOS, beside a newer unrelated transcript. NUL-delimited macOS `lsof`
fixtures cover field framing and filenames; SSH-port fixtures verify the exact
captured destination and refusal on failed host reads. They do not claim native
macOS or SSH execution on Linux.

`herdr-core/headless-chat.test.ts` uses the testing-only `?coreFixture=headless`
scenario: real disposable file holders and synthetic foreground records, with
no model calls. Production discovery feeds Chat/History and the same TUI
transcript readers, including a live append and occupant replacement. Existing
history/agent-session tests retain process-record precedence, missing evidence,
launch references and reused-pid isolation. These direct OS/parser/consumer
checks cover the added evidence boundary; another abstract state model would
not establish file ownership or external transcript semantics. Runtime lease and
input authority models remain unchanged; the full verification gate is required.

### Captured Chat prompt choices and text destinations (Q25)

The allowed transition is a checked, current prompt selecting its own choice,
then the same pane/session exposing that choice's empty editor before text is
submitted. A replaced question, session, agent or terminal, a missing editor,
already-active native editor, existing native draft, invalid text and concurrent answer to that pane must
receive no text. Selection can already have happened when the editor check
fails; the refusal says so. Input text does not acquire command authority.

`pending-prompt-captured.test.ts` uses sanitized real Codex 0.164.0 and Claude
Code 2.1.312 screens captured in an isolated Herdr 0.9.5 session. It checks
approval hints, question dialogs without hints, logical-key dispatch rather than
pasted digits, complete-frame admission,
wrapped descriptions, inline editor selection and preservation of native drafts,
including real inline/plan drafts after their cursor moves away. The captured
empty and multiline composers check the complete frame, not only its first row.
`prompt-answer.test.ts` drives the real parser and answer implementation across
inline answer, plan feedback and discussion transitions, including invalid RPC
text, replacement races, duplicate in-flight submissions and unchanged-screen
receipts, screen-read state/title/status races, placeholder-prefix drafts and
post-write discussion progress. The prompt operation leaves status and sequence
unchanged in the harness; a subsequent bounded wait supplies asynchronous
working evidence or a completed idle/done turn with two sequence advances.
Timeouts without evidence, a single idle/done sequence advance and replacement
owners remain unconfirmed without resending. Existing `conversation-answer.test.ts` retains its complete original
prompt/session/state admission and acknowledgement matrix after extraction of
that implementation into `prompt-answer.ts`.

`promptAnswers.quick.browser.test.ts` uses real Chrome at desktop and phone widths to check
selection without dispatch, exact typed text, editable-digit isolation, disabled
in-flight controls and draft retirement when the question or owning host changes.
The full Chat component also verifies that text reaches its answer RPC and that
the returned literal text appears in its receipt, and that post-selection
refusals survive question replacement or disappearance without crossing owner
scopes. The native
captures verify the external protocol itself; fixtures and controlled transition
cases test forbidden states that cannot safely be induced against live user work.
These direct parser, state-transition and browser checks add evidence beyond the
maintained runtime-lease models; those models do not encode harness screen strings
or inline editor semantics. No new model or broader native-platform claim is made.
Herdr still has no atomic conditional input, so a change after the last check
remains outside the guarantee. A successful input write alone never proves the
answer was accepted.

### Chat command menus and composer keys (Q25)

The allowed transition is a key the shown command menu names, pressed while the
same session and exact menu are on screen (idle/done, or blocked with no
question and no open transcript tool call) and the pane is
unchanged across two reads; or a composer key control under a Herdr key name
for the same session. Another session, a working or blocked agent, a changed or
closed menu, a key or digit the menu does not offer, multi-line or control-char
field text, a pane change between reads and a concurrent answer must send
nothing.

`command-menu.test.ts` reads sanitized real screens of Claude Code 2.1.312
(full-screen and inline rendering) and Codex 0.164.0 in an isolated Herdr 0.9.3
session: `/model` (windowed, scrolled), its Codex effort step, `/permissions`
with its tabs and search field, the rule field and save-location steps, Codex
permission modes and its full-access confirmation above the idle composer, and
closed menus. It checks digit admission against longer option numbers and text
fields, footer key controls, cut-off panels, two cursors, numbering gaps,
footers without Escape, and that every question and composer capture is not a
command menu. The captures showed that a Claude Code `/model` digit saves the
default for new sessions immediately and that Codex digits select without
Enter; both are stated on the card's footer rather than inferred.
`menu-keys.test.ts` drives the real parser and key action across those
transitions: next-step and closed-menu replies, session, status, menu and
second-read refusals, field text and the per-pane lock shared with answers;
`conversation-answer.test.ts` covers the same through the Herdr conversation
source, including Claude Code's `/permissions` list that Herdr's screen rules
report blocked: a menu without a question or open tool call, a question
otherwise, and never a menu for Town. The real parser and key action were also
driven natively against the isolated session: Claude Code `/permissions` to a
saved project-local rule and back, Codex `/model` with its effort step and
`/permissions` with its confirmation, and a Claude `/clear` after which a key
from the old session was refused. A menu drawn above Codex's composer that the agent's last message quotes, as
an agent describing the confirmation would, is rejected at the parser and
source levels. `chatKeys.test.ts` maps every Terminal key control to Herdr's
names and checks printable Shift/Alt combinations against the Terminal's own
encoder; Herdr 0.9.3 was observed sending `shift+1` as `1`, so Chat sends
the shifted character.
`chatMenus.quick.browser.test.ts` uses real Chrome at desktop and phone widths to check the
whole Chat chain: menus requested only by Chat, the reread after a slash
command, cursor marking, arrow-only options, the qualified press parameters,
card keyboard keys across successive redrawn menus, focus back on the card
after a clicked key but left in the composer when moved there while the key
was pending, a composer key's late redraw caught by the reread,
refusal notices retired by a session change, field typing,
composer draft retention and the ellipsis key controls. No model is added: the
property is the same check-then-dispatch admission as prompt answers, directly
tested; the race after the last check is the documented Herdr gap.

### Repository PR/MR report retention (Q25)

The actual WorkspaceInspectorLocation popover is kept open while its branch,
workspace, checkout, cwd, connection, admitted runtime, worktree binding or agent
checkout selection changes. ModalDialogs DOM consumers require the old request
to disappear both during the new read and after that read fails. A negative
control with the unkeyed production popover reproduces the retained old request.
Existing same-association manual-refresh cases keep the current request while
pending and mark the last success after transport or retryable provider failure.
This direct cache/React identity boundary adds no provider or Git concurrency
model; existing qualified request and runtime-lease consumers remain mandatory.

## Shared terminal appearance

[The appearance consumer contract](contracts/shared-appearance.md) derives
admission, continuity, field-preservation and native-name failure properties from
the approved tab-only scope. A direct 64-case handler matrix, real store reopen
and move/migration tests, delayed-acknowledgement consumer and two isolated Chrome
profiles cover the actual service and UI compositions. The existing runtime
lease model is reused through its captured-currentness consumer obligation;
no additional abstract model substitutes for the actual native read boundaries.
The browser fixture's native responses/event stream are synthetic. Existing
transport, current-generation and window/handoff consumers remain mandatory,
and neither arbitrary upstream atomicity nor authenticated principals is claimed.

The shared-appearance review regressions additionally drive the actual Spaces
window adapter and mobile app bar, refusing draft retargeting after a pane move.
Real handler/store tests cover lost move replies after native close cleanup,
launch on a reused tab, complete-current absence pruning, held-read edit races,
cached-live topology, response timing, coalesced native reads and historical
churn beyond the record cap. These are bounded consumer checks;
unknown or retired observations still provide no deletion authority.

Move-colour schedules include explicit edits and resets both before and after
native close cleanup. Closed-tab colour/pin tests interleave unrelated writes at
both native absence reads, require fresh checks after revision conflicts, preserve
a replacement tab, and cover runtime retirement and the three-attempt bound.

### Revision-qualified capture (Q39)

Allowed sequence: committed surface/mount and requested viewport → required
fonts/images → owner draw without pending semantic layout/materialization →
browser paint opportunity → current receipt → screenshot → unchanged receipt →
artifact. Obsolete asset/frame callbacks, hidden/retired owners, held reflow,
pre-resize evidence and deadline failures cannot authorize output. Actor/ambient
motion need not stop. Revision includes semantic commits and viewport epochs;
it is local to a mount, not the aggregate transport's snapshot generation.

`drawReadiness.test.ts` directly controls resources, frames and deadlines, including
revision/resize replacement, hidden/unmounted owners and bounded coalesced resource
work. Revision/deadline cancellation abandons obsolete waiters: replacement captures
succeed without releasing an old image/font promise. `captureAssets.test.ts` checks
that cancellation removes browser load listeners, and stale decode cannot complete
a retired waiter. `BoardView.quick.browser.test.ts` registers the actual production Town/Board/Desk consumer
in `testing/captureReadinessBrowser.ts`: held image/font responses, current-dimension
receipts, valid empty views, missing/blank output, screenshot-time replacement and
never-ready failure with an empty output directory, then same-user recovery after
removing the still-unresolved image.
The same consumer exhausts the materialization budget after the scene is baked:
elapsed frame time without deferred buildings cannot invalidate a ready receipt.
The actual optional Board writer has a missing
card negative control that leaves no PNG; populated handoff, Board and answer-gallery
entry points all supply visible content expectations. Optional five-size evidence
uses the same helper. Manual-clock Board evidence drives scene frames from
`TestClock.real` native callbacks and uses native paint barriers; its clock regression
keeps simulated draw work separate from native paint delivery. This direct alternative is appropriate for browser/GPU
integration; no new Quint model is claimed. Existing Q39 lifecycle and Q43
layout/work-bound consumers remain required, including all Town groups and dense
production contexts. Sampled colour sanity is only a cheap negative control;
it cannot establish semantic scene completeness or arbitrary device/load behavior.

### Current Desk stops and durable reviews (Q24/Q51)

The [terminal-mark contract](contracts/terminal-marks.md#current-stop-coverage-and-retention)
derives current-stop identity, display-only expiry, verified known-session restart,
unknown no-carry and current/history/byte accounting before mapping. Real SQLite,
production RPC, two browser stores and compiled fault controls cover the finite
identity/persistence boundaries. Maintained 10-source inputs fit the unchanged
frame with headroom; dense native input is explicitly refused before capture,
without a composed dense success claim. These checks complement existing binding
and runtime models; no SQL abstraction replaces actual savepoint/worker evidence.
Schema 10 retires the completion-seen row kind, RPCs and browser fallback;
the [draining-archive evidence](contracts/terminal-marks.md#draining-legacy-review-archive)
covers qualified transfer, deferred receipt retention and bounded retirement.

PR #622 review repairs add real SQLite recovery re-entry, durable unknown-owner
supersession across restart, atomic canonical-capacity refusal, shrinking-before-
growth admission and whole-list malformed native input refusal to Q24/Q51.
Four additional compiled controls demonstrate sensitivity. The binding validator
is exported for shared ingress validation without changing its acceptance rules;
its existing model contract is unchanged. Full required verification and the
independent revised consumer-mapping review remain required.
Whole-host observation age is checked before native ownership/absence admission
and again when queued work runs, preserving newer accepted review authority.

### Roamgate transport candidate (Q03, Q05, Q33, Q40)

The existing runtime-leases/control/drain models retain their accepted bounds.
Candidate direct consumers add same-destination master isolation, generation-scoped
forward list/close/retirement and attempt replacement, authenticated explicit owner
admission without a forwarding-specific peer gate, bounded interactive/background
queues, deadlines, retry-safe reads and no replay of mutations. Maintained direct
consumers exercise an actual runtime's queued file mutation across retirement and
same-destination peer continuation, actual workspace Files uploads, streamed searches,
remote path inspection and the shared worktree synchronization adapter. Allowed
current, forbidden retired and independent sibling controls cross session acquisition
and spawn for each of those adapters. Consumers also cover queued terminal
upload/cleanup cancellation, retained
failed-start child ownership and health-check abort/deadline slot release. A single 14-path table also reaches transitive ignore marking after its directory
read, both forwarding scan directions, launcher readiness/skills and integration
version enrichment; it checks current dispatch, queued-owner retirement and an
independent already-queued sibling. Required runner call sites are recorded in the
[bounded audit](../docs/reviews/roamgate-runner-audit.md). The independent lifecycle
and direct-adapter repros also pass; these claims remain consumer-level,
not new abstract-model or native-platform acceptance. Real OpenSSH `-G` resolves the generated policy; a controlled
SSH executable checks process execution and retry, not a live remote server.
Herdr framing fixtures exercise UTF-8 and the exact 1 MiB boundary on Bun.connect
and node:net while retaining runtime-stop cancellation. The store consumer checks
inactive-host status pushes, obsolete generations and an overlapping older catalogue.

Direct protocol/process/consumer fixtures answer these new concrete boundaries more
accurately than adding SSH or byte parsers to a lifecycle model. They do not establish
all OS/OpenSSH behavior, arbitrary scheduler interleavings, live remote forwarding,
GatewayPorts enforcement or native agent acceptance. Those remain platform and
isolated integration evidence in the [whole-system plan](../docs/reviews/roamgate-sync-test-plan.md).
Full applicable CI and independent consumer review are required; this candidate
extends evidence, not the historical promotion approval.

### Ranger and transcript integration candidate (Q25–Q28)

Direct transcript consumers check Claude continuation provenance, remote append and
replacement, Pi/OMP records and World's Pi folder claim. World retains the 32 MiB
text-cache budget, bounded full trajectory consumers and lazy older history; this
is not a claim of upstream peak-memory parity. Native send/answer/session fences
remain mandatory for inferred history.

The existing Ranger recovery/authority models retain their stated run-local
capture and recovery bounds. Driver/MCP tests exercise token/tool isolation and
teardown; actual service consumers check captured show scope, cancellation across
awaited reads and interrupted Claude recovery. The browser client rejects foreign,
repeated and old-service show requests, and shared Inspector Chrome checks exercise
current and stale-generation navigation. All-workspace task consumers select fresh
membership for each new run while retaining fixed-scope recovery controls. These
are concrete adapter claims; they do not promote arbitrary catalogue churn,
provider behavior, native CLI/SSH or whole-system resource acceptance.

The Ranger/transcript repair adds direct Q25/Q27 consumers for structured, bounded
Claude continuation provenance and current remote UUID/path validation, local
process retirement/cancellation, SQLite schema migration, dynamic proposal
confirmation, restart admission and completed-run omission notices. Existing
manual per-workspace grants remain the permission fence. These consumers do not
extend the abstract models to filesystem/provider semantics or establish native
SSH, local configured-root parity, UI smoothness or final integration acceptance.

### Roamgate web candidate (Q06, Q09, Q34, Q42, Q43)

PR3 ports Roamgate's web changes through `2b16e991` with direct consumers and
changes no model. The terminal-attachment model keeps its accepted bounds. The
production dispatcher test makes the browser that typed through the pane API the
clipboard owner, and bridge tests keep at most 20 recently viewed streams warm,
close one nobody returns to within ten minutes and reuse warm streams on a split
reattach. Warm streams live in the per-runtime bridge; no new ordering claim
across generation retirement is made. Worktree consumers run command templates
with hostile values through a real sh and bind Ranger's preview to the displayed
location and command. Composer, preference, cache and rendering consumers are
listed under Q09, Q42 and Q43; the navigator worktree browser case covers
desktop, phone and an inert stale host. These do not establish phone smoothness,
real speech engines, native PDF viewers or live multi-server acceptance, which
remain in the [whole-system plan](../docs/reviews/roamgate-sync-test-plan.md).

## Town render-time lookups (Q43)

Direct fixtures preserve native-name priority, first-match roster order and label
fallback across cooperative search batches. Controlled scheduler tests drive the
actual docking hook through replacement rosters, name/mobile changes and unmount,
refusing stale results and preserving once-per-visit docking. Mobile lookup and
empty-question tests reject any roster access. These bounded presentation checks
add no connection authority or new abstract ordering protocol. Production-context
animated Town browser tests at desktop and phone widths retain their complete
synthetic workload, live animation and native-input acknowledgement measurements;
controlled scheduler evidence alone makes no latency or native-platform claim.

## Inspector popup focus (Q21)

The real Chrome pane-map consumer queues the actual qualified Inspector terminal
focuser before keyboard opening, then releases its animation frame while the map
is open. The map and its focus must survive; a later handoff after dismissal must
still focus the admitted terminal. The unguarded implementation fails this
controlled schedule. Full terminal-handoff browser acceptance retains split-pane
selection and terminal identity checks. These DOM/animation-frame consumers add
evidence beyond the maintained window-ordering model, whose membership and
restore rules do not encode Radix focus dismissal. No new authority or arbitrary
browser-scheduling claim is introduced.

## Weather cache candidate (issue #1040)

The [weather contract](../openspec/specs/world-weather/spec.md) uses direct finite
schedules and real consumer tests as alternative evidence. It owns no runtime
connection or mutation authority and introduces no durable effects/recovery queue.
A new Quint model would duplicate the isolated generation/cache state without
adding evidence about HTTP parsing, permission or settings persistence. The Q37 service owner is touched to register local CLI admission and cancel the
weather flight on stop, so the complete `verification:gate` is required alongside
consumer checks. No inventory or model/adapter mapping is changed.

`server/src/weather/weather.test.ts` enumerates lookup/read completion crossed
with disable/location replacement/close, plus new-before-old completion, deadline
and cache-expiry/failure cases. `http.test.ts` covers queued settings saves, failed
persistence, API and production loopback/token/no-Origin admission. Provider
fixtures cover all documented WMO codes, malformed/missing fields and response
size bounds. The actual Sources dialog DOM test checks no permission on mount,
one-shot permission, coordinate reduction and manual precedence; source store
tests check unavailable on service failure. The CLI tests cover parsing and output.
These checks do not establish live Open-Meteo availability, geocoding accuracy,
OS permission UI, or future Town visuals. Existing delivery checks and independent
review remain required.
