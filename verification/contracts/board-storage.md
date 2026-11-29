# Durable Board concerns

Requirement: [World storage](../../openspec/specs/world-storage/spec.md), with
unchanged [identity policies](../../openspec/specs/world-identity/spec.md).
Q50 is candidate direct evidence; independent review and native CI are required.

Allowed: one worker stores separate Board concern rows and complete identity
captures in the same savepoint/transaction. The compatible document and note/Group
conflict responses remain unchanged. Cache, replies and events advance after
COMMIT. Independent edits accumulate; a refused patch changes nothing. Planning
callbacks read acknowledged state, recheck captured authority and conditional
undo never overwrites a later admitted edit. Native probes invalidated by a Board
edit are retried before move reconciliation. Close drains accepted writes.
Plans reserve retained input bytes before admission, including unvalidated RPC
params. Guard wrappers inherit reservations; accepted, refused, skipped and
uncertain outcomes release them while preserving delayed validation/authority.

Forbidden: optimistic publication, partial records/bindings, lost independent
edits, weakened runtime guards, stale-note overwrite, undo over a newer edit,
replayed import, overwritten backup, resurrected deleted notes, late writes after
close or database reopen from a closed read. Layout positions/folds,
workspace/host colours and pins without a witnessed tab target create no bindings.
Witnessed desk pins keep their own capture under the declared close policy.
Runtime claims, configuration and secrets must not become Board records.

## Registered element references

The Board row family also stores memory/log/document/link references. Source
content stays outside the database except explicit inline documents. Element
revisions survive delete/recreate fencing by using at least the next Board
revision; native records and bindings retain their existing policy. New sources
read only the named current connection generation and discard a result after an
element, request or runtime changes. These read-only Files consumers introduce
no new external effect or recovery state machine.

## Concrete evidence

- `storage/board-schema-upgrade.test.ts` pins main's Apartments versions 14/15
  and Board elements at 16, upgrades release v13, main v14/v15, the collided
  Board-only preview v14 and current v16, and checks row/backup preservation,
  repeated production startup, rollback and retry. Unrecognized missing-table
  damage still refuses. This is a single startup transaction; the finite schema
  layouts and before/after-failure SQLite checks cover recovery without a new
  concurrency model.
- The same schema-upgrade consumer starts from a pre-agent SQLite Board with
  appearance/colour bindings and an unbound desk pin, with and without colour.
  An unrelated note edit fills the missing persisted capture atomically even
  though the document's capture signatures match. A SQL refusal rolls that
  repair back; repeated edits and startup preserve all existing binding IDs and
  witnesses. These finite missing/present and refusal/retry cases use the real
  writer and require the full verification gate; no new identity path is added.
- `storage/board-elements.test.ts` checks old-schema migration, mixed native/element
  atomic rollback/reopen, independent order permutations, per-element conflicts
  and delete/recreate stale-edit refusal. `rpc/board-elements.test.ts` checks
  committed-only acknowledgement/event ordering through the real SQLite worker,
  browser/CLI shared state and explicit conflict/refusal results.
- `world/board-element-service.test.ts` reads real synthetic files and saved logs,
  checks directory/UTF-8/concurrency bounds, project symlink confinement and all
  element/request/runtime retirement boundaries. `service/board-element-sources.test.ts`
  enumerates TUI/core exact-connection/generation acquisition and no fallback.
  These direct consumer checks supplement Q50 without modeling the SQL engine;
  the unfiltered verification gate and existing runtime models remain required.

- `storage/board-writer.test.ts` exhausts all 24 orders of independent note,
  appearance and refused edits against SQLite, then reopens each result. A SQL
  trigger refusal checks actual rollback of rows, reserved IDs and binding
  captures while neighboring accepted patches commit. Unchanged rows retain
  their row revision; layout preference rows have no binding.
- `service/board-storage.test.ts` exercises the real root and worker: exact
  private backup, once-only marker, unchanged source, committed cache, independent
  notes/stale-note conflicts, planning/CAS, malformed/conflicting-backup recovery,
  deletion without resurrection and a valid multibyte patch exceeding 4 MiB.
- `rpc/board-storage.test.ts` exercises commit/reply/event ordering, note/Group
  conflict wire responses, forbidden client operations and queued authority
  retirement with the real root. `world/board-storage-consumers.test.ts` exercises
  queued appearance edits during native moves and CLI history compensation
  racing an admitted browser edit.
- `storage/board-port.test.ts` compares explicit and guarded planning admission
  for four valid multibyte patches exceeding the queue budget in aggregate. It
  checks release after commit, no-op, revision mismatch, planning/write refusal,
  note conflict and uncertain outcome, and refuses an unmeasured callback.
  `rpc/board-admission.test.ts` reproduces that budget boundary through the actual
  deferred RPC path. Groups' eight browser viewports and the shared appearance
  desktop/phone browser exercise current HTTP-request predicates and the retained
  production guard.
- `world/snapshot-board-storage.test.ts` uses the maintained dense World fixture
  above 16 MiB with a real SQLite root. Small spawn updates and actual snapshot-RPC
  legacy colour adoption use compact reserved observations. Dense partial reads
  retain prior claims; complete current reads reclaim them. Queued edits precede
  planning, retired runtimes cannot change records, and incomplete or previous
  generations cannot authorize appearance adoption. Unrelated token metadata is
  excluded from relationship projection; native IDs and witnesses retain policy.
- `storage/board-crash.test.ts` kills source and standalone compiled processes
  before/after write/import COMMIT and after worker acknowledgement. It checks
  complete records/bindings/ID reservations, marker atomicity, integrity, repeated
  recovery, 33-operation close drain and closed cached reads. The executable runs
  from an empty directory with its embedded worker and reports actual SQLite
  identity. Native installer CI runs this suite on Linux, macOS and Windows.
- Existing Board domain, recipient, Group, move, pruning, CLI authorization and
  browser consumers remain mandatory. Two actual services use distinct SQLite
  Board rows while keeping decoy HOME untouched. The verb registry and all six
  actor policies remain intact.

Real SQLite/process recovery is used instead of a new SQL state model: finite
operation permutations establish the ordering oracle, and actual worker/native
process schedules establish persistence. Existing binding and runtime models
remain required within their accepted scope. Run complete consumer files and the
unfiltered `bun run verification:gate`; focused cases are diagnostic only.
Assertion controls must fail a named assertion; a loader/parser failure does not
count as sensitivity evidence. Candidate controls break transaction-local reads,
import atomicity/idempotence/backup validation, RPC acknowledgement ordering,
conditional compensation and committed-only cache publication.

Excluded: physical power loss, arbitrary disk corruption, latency guarantees,
atomic external Herdr effects, persisted runtime claims or a new ID-creation
protocol. Existing browser-supplied note/string/Group IDs survive and are reserved
against future generated reuse. Native-keyed preferences deliberately retain their
existing identity boundary. Independent implementation/mapping review and native
CI acceptance remain separate from this local evidence.
