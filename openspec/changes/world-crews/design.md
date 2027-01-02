# Crew design

## Context

See [proposal](proposal.md) for scope. This is a contract proposal, not delivered
behaviour. Groups already have durable identities and bounded rosters in
`board_groups`. World has an asynchronous SQLite writer, outbox, fenced runtime
bindings, result records, profile storage and one snapshot/write path. None is a
crew scheduler today. #1971 supplies the kind-first CLI/palette grammar and
channel authority; it is a design dependency, not assumed shipped on this base.

## Goals / Non-Goals

The design covers any shared work, including pane-less members, people, nested
crews and foreign read-only crews. It makes state, authority and unknowns visible
before adding automatic execution. It does not introduce a workflow engine,
decide which work matters, choose workers, judge content, implement #2007's loop,
or alter tracker ownership. All implementation tasks remain open.

## Decisions

### Storage for independent approval

All rows below live in the existing `world.sqlite` through its one writer. World
owns each row; external facts referenced by a row retain their external owner.
These are the proposed entries for `server/src/storage/catalog.ts`, not a schema
migration in this PR. Counts are per World database unless qualified otherwise.

| Table | Holds | Identity | Admission / retention |
| --- | --- | --- | --- |
| `board_groups` (exists) | Crew kind and durable Member references; foreign attachments keep a source crew ref, not a copied roster | group ID | Existing 500 groups, 32 members; local crew membership is never automatically pruned |
| `crew_definitions` | Exact saved text and immutable version | name + version | 200 versions total; 64 KB UTF-8 each; never trim |
| `crews` | Frozen starting text, answers, role bindings, grant and grantor, optional speaker, pause attribution and durable activation installation witness | crew ID, unique group link | 64 open; closed rows retained |
| `crew_work` | Local title, notes, done-test, version, parent, dependency links; for tracker work only source-qualified link | work ID; unique tracker source + source ID | 2,000 open; closed rows retained |
| `crew_duties` | Work/place, make/check/lead/speak, holder, owed-to, due time, late mark, closure and runtime target when applicable | duty ID; unique open work + duty kind + place | 32 open per item; closed rows retained |
| `crew_runs` | One attempt's duty, member, qualified runtime target, profile/version, work version, start, last evidence, end | duty ID + increasing attempt; unique run ID | Mandate's tries per duty; all attempts retained |
| `crew_records` | Typed comments, handovers, exact-version verdicts, result/question/file links and attributed changes | record ID; unique source event when supplied | 4,000 characters per envelope; 500 comments per item; verdicts/result/end links exempt from comment count; retained |
| `crew_actions` | One outside change, target, logical action reference, related runs and recovery evidence | action ID, stable across all its tries | Kept with runs; no automatic trimming |
| `crew_rules` | Validated wakes/waits and last committed timed occurrence | crew ID + rule ID | 32 per crew; removal deactivates a retained rule |

`outbox` holds wakes and other admitted effect intents, not another queue. Its
existing attempt/effect rows retain their contracts. Group limits remain as
today, not an extra 500 crews allowance. Saved versions count across names; closed
crew/work/duty history does not count as open. Definition edits create a version;
crew edits append attributed Records and update the current row with compare-and-set.
The existing `agent_profiles` row body gains the owner-set level; its ID identity
and 64-profile limit stay unchanged, and its catalog entry must name that field.
Existing `outbox` and `results` entries must also name crew wakes and protection.

Keep nine named tables. Combining definitions with crews would couple immutable
versions to live grants; combining duties with runs would conflate obligation and
attempt; combining actions with records would lose stable effect identity across
attempts. A generic `facts` encoding could hold the data, but obscures unique
open-holder constraints and transactional admission. Reuse Groups, results,
questions, IDs, bindings, history and outbox instead of duplicating them. No new
file, browser key, second database or automatic deletion is needed.

For a tracker, `crew_work` stores its link and World work ID only: no cached title,
body, tracker state, local clone or World-edited tracker version. Crew duties,
records and dependencies refer to that World ID in their own rows. Fresh source
observations provide display text/state/version. A failed observation is unknown
or stale, never a local issue tracker. External references include integration
connection, source entity kind and immutable native ID, not just a URL or label.

Protect `results` by durable `crew_records` links to open `crew_work`. Register
the result and link atomically; compute protection in the writer's transaction.
`world-storage.ts` excludes protected IDs from its trim candidates and
`world-writer.ts` refuses deletion while any open work refers to one, alongside
existing unresolved-outbox protection. Retain above 1,000 when protection requires
it; trim only otherwise eligible rows using today's ordering. Closing the final
referencing work removes this protection, not its Record. Reopening must recheck
that required evidence still exists or obtain a new source link; it cannot revive
an expired result by copying its body. The catalog must describe the protected
exception and count. Crew history links may outlive expired ordinary results.

### Fact ownership and the one publication

| Fact | Sole source of record | World treatment |
| --- | --- | --- |
| Local crew identity, membership and role bindings | World, Groups plus crews | Persist once; no terminal-name identity |
| Saved and frozen definition text, start answers | World | Immutable starting bytes; no file sync |
| Mandate and grant evidence, optional current speaker, pause attribution, activation installation witness | World on the owner's verified instruction | Crew cannot widen it; restart does not revoke it |
| Current installation continuity evidence | Local OS/filesystem observation, outside the database | Compare to activation witness; missing evidence is unknown |
| Local work content, done-test and version | World, only without a tracker | Mutate through World commands |
| Tracker title, text, state and revision | Tracker/forge | Read fresh at source; link only in durable crew storage |
| Local duties, runs, rules and structured records | World | Serialized mutations and durable evidence |
| Outside crew identity, definition, membership, role bindings, duties, runs, rules, mandate and speaker | Outside system | Source-qualified observations; commands forwarded only when supported; no authoritative local copies |
| Runtime entities, execution and end evidence | Entity's runtime/harness integration | Qualified observation, never inferred death from silence |
| Profile level and saved profile configuration | World, granted by owner | Add level to existing profile record, not a new store |
| Result/question/file bodies | Existing result/question/file source | Record links only; original retention/permissions apply with result protection |
| Wait reasons, readiness, completion and limit assessment | World service derivation from the above owners | Publish once, never persist a competing view value |
| Supported action meaning and ability names | World catalog | Adapters supply suggestions and support evidence |

External observations name source, source revision where available, observation
time, freshness and capabilities. World-owned local attachment/grant data does
not claim ownership of an outside crew's policy. Missing fields are unknown;
unsupported differs from unknown. Foreign commands use their source's current
revision and return observed outcome or uncertainty, never optimistic local state.
For a foreign attachment the Group keeps a stable source-crew reference and
World-owned attachment metadata. Its displayed foreign roster comes from that
source, not persisted local members; the local 32-member limit does not truncate
an outside roster. Larger foreign rosters use bounded source-qualified reads.

Publish `crews` in `world.snapshot` alongside Groups: stable IDs, ownership,
members/bindings, duties/runs, source links, permitted records, mandate summary,
speaker, wait assessments, limits, supported actions and availability. Large logs
use bounded revision-qualified reads of the same World object. Derive waits once
from a graph of work dependencies, current-version records, ended runs and owner
answers. Evaluate each as met/unmet/unknown with evidence; cycles are invalid.
Unknown never enables admission. Presentation may keep selection, drafts and
scroll, never a second copy of readiness. Every accepted mutation and outcome
joins `ledger_changes`; no-op reads/ticks advance no revisions.

### One vocabulary owner

Keep **Work** (`work`) for now; the owner has not settled its name. Implementation
will declare its display label and token once in a shared crew vocabulary entry.
Definition-key validation, command registration, published labels/help and skill
generation consume that entry; views consume World's published vocabulary, with
no local fallback label or synonym. The examples and contracts use the current
spelling, not independent naming decisions. Internal entity IDs and table names
are stable identities, not display labels. A future rename changes the one entry
and assesses versioned `crew/1` and command compatibility there; this PR neither
renames the word nor invents an alias. Test all consumers against that entry.

### Closed definition format `crew/1`

One UTF-8 YAML 1.2 safe-data document or JSON object, at most 64 KB. No duplicate
keys, aliases, tags, merge keys, includes, interpolation, multiple documents,
executable predicates or network reads. Description strings are plain untrusted
text, never instructions to the importer. Unknown keys at every level are errors.
`format` is the literal `crew/1`. The complete key grammar is:

| Path | Type / values | Default or requirement |
| --- | --- | --- |
| `format`, `name`, `purpose` | Format literal; nonempty name and purpose strings | Required |
| `members` | Map of 1–32 unique role names to `{does, level?}` | Required; `does` nonempty text; `level` quick/standard/strong, default standard |
| `duties` | Map with only `make`, `check`, `lead`, `speak` | Required; make/check required; lead/speak optional |
| `duties.make`, `.check`, `.lead`, `.speak` | Role name; make/check also accept nonempty lists of distinct role names | All references must exist; lead/speak singular |
| `work` | Object with only keys below | Required |
| `work.item`, `work.done` | Nonempty description and done-test strings | Required |
| `work.intake` | `manual` or `linked` | manual; actual source links are start/work answers |
| `work.route` | `take` or `assign` | take; assign requires a bound lead or owner action |
| `work.visibility` | `all` or `duty` | all; duty restricts content to involved members and owner |
| `work.check` | `required` or `owner-disabled` | required; disabled is only a request until owner grants it |
| `work.parallel` | Integer 1–32 | 1; a request bounded by the mandate |
| `rules` | List of rule objects, at most 32 | Empty; World still wakes a duty's owed recipient on a result |
| `rules[].id` | Unique nonempty crew-local identifier | Required |
| `rules[].on` | `result`, `question`, `verdict`, `late`, `work-ready`, `owner-answer`, `schedule` | Required event kind |
| `rules[].wake` | Nonempty list of declared role names | Required; no concrete addresses |
| `rules[].wait` | List of `{kind, role?}` | Empty; kinds result/pass/ended require role; owner-answer/dependencies forbid role |
| `rules[].every`, `rules[].at` | Positive integer seconds, or RFC3339 UTC instant | Exactly one for schedule; neither for other events |

Role names and rule IDs use lower-case letters, digits and hyphens, start with a
letter and have at most 64 characters. Other strings are nonempty, bounded by
the document cap. `name` uses that identifier syntax. Nulls and extra keys fail.
Rules refer to the current work and version; dependencies bind through Work
commands, never project IDs in a definition. Pass means the verified independent
pass on that version. Result/ended refer to the named role's applicable duty/run,
not any past result. Imported waits that cannot be satisfied stay unmet/unknown,
not guessed. The minimal file in #2041 is valid without any optional key.

Reject agent IDs, profile IDs, harness/model/product names as binding fields,
project paths, mandates and a way-of-working discriminator. Opaque descriptive
prose is not a binding. Actual members, work links, profile revisions and owner
grants are supplied separately at creation. This lets the same file describe a
maker/checker pair or researchers/editor. Optional check disabling still requires
a check role in the definition; the grant records why it is unused for small work.
Omitting `duties.speak` is valid and means no speaker, not an inferred make/lead
binding. No speak Duty or notification target is created. If supplied, speak
must reference a declared role. The current speaker binding may be absent and
cleared explicitly; the frozen definition is never rewritten to insert a default.

Freeze exact starting bytes, format and saved-version link (if any) in `crews`,
separately from normalized validated data and answers. Saving a newer definition
does not alter a running crew. Rules may be changed within mandate after start,
with revisioned Records; frozen text remains the original. Role bindings use
stable World entity IDs, not display names. A profile binding freezes its revision
and requested level in each Run; owner profile edits do not rewrite past attempts.

### The 21 ordinary settings

One form uses the same settings on desktop and phone. These are exactly its
ordinary controls; a control may edit a roster/map rather than one scalar:

| # | Setting | Definition path or start answer |
| --- | --- | --- |
| 1 | Saved definition/version | Start choice, optional |
| 2 | Name | name |
| 3 | Purpose | purpose |
| 4 | Roles and what each does | members.*.does |
| 5 | Who makes | duties.make |
| 6 | Who checks | duties.check |
| 7 | Who leads | duties.lead |
| 8 | Who speaks (optional; None) | duties.speak; omission means none |
| 9 | What work is wanted | work.item |
| 10 | How we know it is done | work.done |
| 11 | Where work comes from | work.intake; link supplied separately |
| 12 | Take or assign | work.route |
| 13 | Who sees work | work.visibility |
| 14 | Independent check | work.check; disabling needs owner grant |
| 15 | Parallel work | work.parallel |
| 16 | When to wake whom | rules on/wake; schedule details in Advanced |
| 17 | What to wait for | rules wait |
| 18 | Requested profile levels | members.*.level |
| 19 | Who fills each role | Start bindings; owner/manual choice |
| 20 | Owner mandate | Start grant summary and approval; detailed limits in Advanced |
| 21 | Start paused | Start answer; default yes |

Advanced holds due times, timed-rule details, detailed attempts/concurrency/time/
spend/action ceilings, visibility details, version witnesses and source adapter
support. These are structured start/work/mandate answers or the listed optional
rule keys, not unrecognized extra definition fields. Automatic starts and limit
automation are separate later owner opt-ins under Advanced, initially unavailable.
No owner defaults are inferred from an import. Profile level is set once by the
owner in profile editing and may later be explicitly changed; absent means unknown.
A strong request does not select a more expensive model. All supported harnesses
use the registry/adapter ability matrix; inability is planned or unsupported with
a reason, never a hidden two-harness subset.

### Duties, attempts, passes and authority

Work commands name a duty kind and a place (default one place per configured role);
the work/place holds at most one open Duty. A serialized compare-and-set creates
the holder, Record and wake intent together. Handover closes an ended duty and
opens another atomically. A live/unknown run prevents release; a late flag does
not end it. Make and check places are distinct. Multiple makers require the
checker to differ from every maker of the reviewed version.

Every runtime-backed Duty, Run and wake carries connection ID, generation,
entity/binding identity and occupant/continuity witness. Capture when bound;
unbound places cannot target a runtime. Pane-less members retain real World
identities; runtime qualifiers are absent only when no runtime is touched.
Each Run captures a monotonically increasing attempt and exact work/result
version. No effect or late result can advance another attempt. Authoritative end
evidence is a qualified runtime/harness observation or supported source receipt,
not a heartbeat timeout or the worker merely saying it is done.

A local work version changes with content/done-test edits and result references.
External versions come from checkable source revisions, such as an immutable
artifact version, never arrival times. A pass captures the work version, result
references and versions, maker identities and verified checker identity. Any
change invalidates completion; unknown external versions cannot establish done.
For tracker work this is a crew completion assessment, not a stored tracker
state or an implicit tracker close; only an explicit supported command can ask
the source to change its state.
The owner can explicitly waive the check for small work, with scope/reason in the
grant and a visible waiver, never a forged pass. World checks identity and
evidence correspondence, not quality. Without verified distinct principals it
cannot enforce independence: show that limitation and keep the verdict unverified.

Verified channels follow #1971: signed-in owner device, verified agent channel,
or unverified. Crew members can report for their runs and edit permitted rules;
leads can assign/handover within the mandate; the speaker represents contact,
not extra authority. Only the owner grants/revokes/raises limits or enables
automation. A person/program/nested crew needs an equally checkable principal
for authority; a name or shared provider login is insufficient. The service
rechecks current grant revision before every send/start. Direct member contact
creates an attributable contact Record and, only when a speaker is bound, a
speaker notification link with visibility filtering, not a copied chat. An absent
speaker creates no wake, fallback recipient, error or readiness dependency.

The manager is the authorized owner or lead reading the crew, not a ninth core
kind or a privileged agent. Crew detail opens its permitted log/Records, work,
waits and evidence first. A manager uses those records to see what happened and
contacts the speaker only when needed. Merely reading never sends a message,
creates a wake or starts a Run. Explicit crew contact defaults to the current
speaker when present; with none it offers member selection and sends only after
an explicit selection. Direct contact always remains available. Publish the
difference between known absence and a source that has not reported its speaker.

### Wakes, limits, recovery and copies

Stage one derives waits and wakes owed recipients from explicit work/duty events.
It does not choose assignments, launch runs, retry or judge. Ordinary explicit
commands always obey granted permissions and hard storage/run admission limits;
later automatic starts and automatic limit admission are separately owner-enabled.
An unbound recipient remains visibly waiting; an eligible-profile list never
authorizes World to choose a binding.
Reaching a configured limit blocks new starts, retains running reservations until
end evidence and asks the owner once per cause. Local atomic concurrency/tries and
admitted action bounds are enforceable; provider billing, token estimates and
disconnected elapsed-work estimates are labelled estimates, not hard spend caps.
An explicit supported provider hard cap may be labelled enforced with its source.
Time limits close admission; they do not kill a running process.

Rule event identity includes crew, rule revision, work/version, duty/run and source
event. Timed occurrences use rule revision plus due instant, not poll time.
Injected clock/scheduler advances deadlines. Commit the occurrence and outbox
intent together; store last-fired only on an occurrence, not each tick. Coalesce
missed timed wakes to one current occurrence after reconciliation, never a burst
of starts. Dispatch rechecks grant, recipient, generation and binding; changed
qualification waits or refuses according to existing effect contracts. No reroute.

An Action is a logical outside mutation, not a run attempt or a replacement
outbox. Its stable reference is reused across all attempts and supplied to sources
that prove deduplication. Keep each affected target and receipt. Crash recovery
first observes committed domain/outbox state and source evidence. Reconcile or
reattach only where the adapter proves it; an opaque possible effect stays
uncertain for owner resolution. Cancellation/revocation stops future effects,
not facts already observed. A payment/post/import cannot run merely because an
adapter suggests an action name. Start small with wake, work edits, record links
and explicit run controls; external actions need a separately registered contract.

An owner activation is durable and bound to the installation, not a service
process incarnation. The `crews` row retains that activation, explicit pause and
attribution. On ordinary restart with verified continuity, reconstruct state from
committed rows/Records and outbox. Keep grants, holders, Run IDs/attempts, Action
references and last-fired occurrences. Do not pause crews, clear grants, ask for
resume or create new attempts merely because the service stopped.

Recovery observes unresolved effects and reattaches Runs only with authoritative
qualified evidence. A known unsent intent may dispatch after its normal checks;
an intent possibly sent without a receipt is reconciled before any retry. A Run
with no end evidence stays held/unknown. Recompute waits from recovered evidence;
block only dependent actions. Other ready crews continue independently. Preserve
explicit owner pauses and reached limits; restart never grants permission to
resume them. Coalesced timed wakes reuse durable occurrence identities. These
checks apply to stage-one wakes as well as later owner-enabled execution.

Copy safety needs evidence read outside copied rows. At owner activation, store
a versioned, private installation witness in `crews`: stable OS installation
identity, canonical physical data location and database file identity (volume
and file ID where supported). Observe these through an injected platform port;
ordinary restart keeps them, while a copy to another host/location or a replaced
database file changes them. A copied session secret, path string, process ID,
port or database UUID alone is insufficient. No extra file, browser key or table
is needed. Catalog the witness as grant evidence in the proposed `crews` row;
never publish raw machine IDs or paths. A verified local schema migration that
replaces the file must preserve continuity through its controlled handoff;
an unexplained replacement is a restore requiring owner activation.

Before dispatch, compare observed continuity with the crew's activation witness.
Match: recover and carry on. Changed or unavailable: pause that crew, including
pending wakes/timers, and show mismatch/unknown plus unresolved Runs to the owner.
Only explicit owner activation there records a fresh witness/grant and reconciles;
it never assumes a Run ended or moves it to a different host. Platform conformance
must demonstrate stable restart evidence and changed copy evidence before
automatic continuity is supported on that platform; unsupported evidence is
visibly unknown. This is a local database-copy safeguard, not a claim to detect
a whole-machine snapshot that reproduces OS and filesystem identity exactly.
Such an installation restore requires explicit owner activation, not a fabricated
claim of detection. The database alone cannot establish its origin.

### Commands shared with the palette

`herdr-world KIND ACTION TARGET ...` uses #1971's shared parser/executor; Cmd+K
accepts the same text without `herdr-world`. Reads use shared `ls`, `show` and
object queries; properties use shared `get`/`set`. No new parser, runtime verbs,
`duty` family, workflow selector or executable imported command exists.

| Kind | Initial actions and meaning |
| --- | --- |
| `crew` | ls/show; create from validated text and explicit answers; set allowed properties; pause/resume with owner authority; rm/restore as retained closure/reopening |
| `work` | ls/show; create local item or link source item; set World-owned properties; assign/take/release/handover with duty kind/place and expected holder/version; rm/restore retained work |
| `run` | ls/show; start explicitly for a held Duty; record result/verdict links; stop requests supported cancellation but waits for end evidence; retry creates a new Run only after prior end |
| `rule` | ls/show; create/set within grant; rm/restore deactivate/reactivate retained rule |

Examples: `work take WORK make`, `work handover WORK make MEMBER`,
`run show RUN`, `crew pause CREW`. Parser syntax for expected values, properties
and stable request IDs is #1971's shared envelope, not extra per-feature switches.
Remove never erases history or ends an unknown run; restore rechecks capacity,
evidence and authority. Completion is a derived Work fact, not a `done` verb.
Saved definitions are queried/created through crew properties and create options,
not a fifth command family. Help/completion/disabled reasons come from World's
versioned action/ability list. Adapters suggest entries for review, not authority.

## Verification assessment

All three inventory questions are yes: competing takers, reordered independent
evidence and interruption ambiguity. Existing `quint/world-write-path.qnt`
covers publication/compare-and-set, not crew holder or pass semantics;
`quint/effect-recovery.qnt` covers effect classes, not crew activation and work.
Example tests alone cannot exhaust these schedules. Add a bounded crew model
and real implementation replay in the implementation stage, not this design PR.

Planned `quint/crew-work.qnt` explores two crews, two competing members, two
attempts and versions, two connections/generations, two service incarnations and one copy,
with matching, mismatched or unavailable installation evidence.
Transitions include take/assign, deadline, unknown/end, release/handover, result,
version change, pass, revoke/limit, crash/observe/recover, copy/activate, explicit
pause/resume and wake occurrence.
Invariants: unique holder; no cross-run evidence; done implies exact independent
pass or scoped owner waiver; late/unknown never releases; qualified dispatch;
no admission after limit/revocation/pause; no automatic opaque replay; one wake
per occurrence. Same-installation recovery preserves activation; copies cannot
dispatch without owner activation; an uncertain action cannot pause an unrelated
crew. Required witnesses reach each of #2041's eight failure cases plus ordinary
restart progress, preservation of an explicit pause and independent recovery.
Negative controls remove each relevant guard and must fail the associated property.
Also reject controls that pause on every restart or auto-activate copied data.

Map it through a planned `verification/coverage/crew-work.json` and contract to
the actual SQLite writer, crew service, command admission and outbox consumer.
Replay generated traces through real transactions, not a copied state machine.
Reuse the write-path/effect models only with explicit consumer mappings and
actual driver tests; generic model success does not prove crew conformance.
Full verification gate is required in implementation PR CI when these owners,
models, adapters or consumers change; local runs select changed model cases only.

| Acceptance evidence in implementation | Required observations |
| --- | --- |
| SQLite/concurrency tests | Two takes yield one holder; stale CAS no effects; atomic duty/record/wake; every cap boundary; immutable text; reopen/link versus trim; protected >1,000 results |
| Crew replay/model | All eight failure scenarios, pass identity/version, run end reservations, owner authority, ordinary restart progress without grant renewal, explicit pause preservation, copy pause, independent recovery, limit admission and no reroute |
| Effects/crash consumer tests | Kill before commit/dispatch/receipt, recover committed state with no guessed replay, dedup/reference reuse, unknown receipt, revoke during dispatch; no-op tick and durable timed occurrence |
| Platform/storage recovery tests | Real temporary database restart keeps activation/Run/occurrence IDs; database and full-folder copies, cross-host evidence, file replacement and unavailable evidence require activation; controlled migration preserves continuity; no raw witness publication |
| Definition/property tests | Minimal YAML and JSON equivalence with and without speak, omitted speaker stays omitted in frozen bytes, invalid speak reference refused, complete closed-key validation, malformed/untrusted constructs, no effects on import |
| Adapter conformance | Herdr TUI, herdr-core, pane-less and foreign read-only fake ports; all registry harnesses show support or a reason |
| Cross-view/browser/CLI | One revision for all named surfaces; shared vocabulary entry, 21 settings/Advanced with optional speaker/None, phone Back, manager reads log without sends, direct contact with/without speaker, known absence versus unknown, enforced/estimated limits; three examples before automatic starts |

No executable crew model or consumer exists in this PR. The plan is pending
evidence, not a proof or a claim that existing tests cover new behaviour.

## Risks / Trade-offs

- Retained history and protected results grow → explicit counts, admission limits
  and owner-controlled closure/removal; never silent trimming of crew records.
- Weak source identity or version evidence → show unknown/unverified and block
  automatic admission/completion, rather than infer from names or timestamps.
- Installation continuity cannot be proven by a copied row → compare independent
  platform evidence; verified ordinary restarts continue, mismatches/unknowns
  require owner activation. Whole-machine identity clones need explicit restore
  procedure; unsupported platforms cannot claim automatic continuity.
- Template prose can contain hostile instructions → inert parsing, closed fields
  and separate verified grant; no import executes or spends.

## Migration Plan

Approve this design and table list first. Implement the core records, profile
level field/catalog change and World publication with no automation. Next expose
the same three crews across every named surface, then enable wake-only rules.
Automatic start/limit capabilities require a later reviewed implementation and
explicit per-crew owner opt-ins. #2007's FirstMate/Town-master crew is a template
on this model. Apply additive schema changes through the existing writer, update
catalog/coverage and preserve Team/Pod data. Rollback disables crew actions and
keeps all rows; a binary unable to preserve new rows must refuse write-open.
