# Design

Use release-please's standard simple strategy and generic annotated TOML updater,
in PR-only mode. Squash-merged fix/feat titles replace fragments. The owner tags
before the next release-please run. GITHUB_TOKEN-created PR checks are dispatched
automatically by resolving its same-repository standard manifest PR branch.
The pinned release-please CLI's `release-pr` command preserves PR-only mode and
passes a dispatched `release_as` through `--release-as` in manifest mode. The v4
action reads that input but drops it in its manifest loader. Validate explicit
versions with the publication version pattern before invoking the CLI; omit the
flag for scheduled/default runs. Keep overrides ephemeral and configure the
package with release-please's `versioning: "always-bump-patch"`: every release
bumps the patch by default regardless of the fix/feat mix; minor and major
versions require an explicit `release_as`. Direct workflow/config subprocess
tests and upstream dry runs check version selection; the real tag-plan fixture
checks RC promotion.
After all channels publish, the tag workflow completes release-please's label
lifecycle on the single merged release PR whose merge commit equals the validated
tag commit. Pending and already-tagged labels permit an interrupted relabel to
retry; absent or ambiguous PR identity fails closed. Block markers around the TOML
version retain Windows installer's plain-assignment parsing.

Only tags and nightly build native candidates. Acceptance consumes exact native
archives and npm tarballs, running upgrades and real-agent starts. The standard
immutable Actions artifact seals the tested package set within that workflow run;
reruns reuse it or rebuild and repeat all acceptance when unavailable. The seal job
runs only when every contract job succeeded (cancelled is not success) and writes
`seal.json` with each contract job's result; Release reuses retained bytes only
when that record belongs to the same run and is all green, otherwise it rebuilds.
No cross-run main authorization, receipt or custom publisher remains.

Use softprops for GitHub assets, npm publish --provenance for tarballs and mislav
for the tap proposal. Mislav updates only the first URL. Our existing product
Formula generator owns all four platform URLs and the launcher; the standard
create-pull-request action completes mislav's same branch with those tested inputs
and the tap's own install check. Only `homebrew-pr` uses the tag-only `release`
environment, where `HOMEBREW_TAP_TOKEN` lives; npm keeps OIDC trusted publishing
without an environment. Find/reuse an existing proposal before invoking
mislav; serialized release runs prevent duplicate proposals. The same job then
merges the proposal (#1926): Release already installed this Formula on both Macs,
so the tap's own `Herdr reuse` check only confirms it. The job polls that check on
the head whose tap files match the tested bytes for at most 60 minutes and
squash-merges with `--match-head-commit`; anything else leaves the PR open and
fails the job, which keeps label completion behind it. Polling stays in the job
rather than tap auto-merge, which would need tap settings and required checks and
would report no failure back to Release. Compare existing
GitHub bytes/npm integrity before skipping them.
Explicit job status conditions keep downstream publication running when a full
rerun skips the candidate because its tested artifact was retained. The summary
accepts only that intentional skip, requiring every publisher and label job to
succeed.

Linux PR jobs retry failed test steps once within the job. Main reports immutable
PR proof; absence stays visible in the main-red issue. Delivery encodes its proof
as ordered bounded log records with a digest, refusing missing, duplicate or mixed
parts. Reuse carries the original run and attempt through scope outputs to Delivery.
Main validates that named CI origin, its current successful attempt, checkout tree
and applicable/full proof even outside recent-run discovery; aliases alone never
authorize a tree. Origin IDs strictly decrease and newer failed tree verdicts remain
barriers. Main and opened/synchronize/reopened PR events share the selector that
extends branch/event-filtered candidate discovery through the
complete unfiltered suffix from the newest workflow run to the candidate,
including fresh full/scoped runs. A later failed dispatch on any branch refuses
reuse. A failed, cancelled or timed-out run with unknown checkout tree remains a
barrier even without a scope or execution job: missing jobs do not prove that no
code ran. Verified description-only rejection and held-result jobs retain their
no-code exception; a known unrelated tree retains its independent verdict.
Recovery may be newer than a held main run being rerun with its old ID.
Resolving an alias then reads the unfiltered CI workflow history through
both alias and origin, including intervening pages, before accepting the older
proof. At most ten 100-run pages are read, shared within the selection command;
missing endpoints, unreadable pages, repeated/out-of-order IDs or exhausting
that budget refuse reuse. Require consecutive immutable workflow run numbers
through both newest-to-candidate and alias-to-origin intervals: deleting a row can otherwise shift the next offset
page past a failed verdict while all visible IDs remain ordered. Missing or
malformed sequence metadata also refuses reuse; reruns retain their run number. A direct origin lookup alone cannot establish the
absence of a newer failed verdict. Legacy proofs still require a discoverable
fresh same-tree origin.
When commit-to-PR association metadata lags the push, discover recent CI runs
across branches and retain the identical immutable tree and origin requirements.
A successful unfiltered main CI dispatch can supply exact-tree recovery when PR
association or origin evidence is unavailable. Neither a held report nor failed
recovery becomes passing evidence. Real Git-tree and producer/selector subprocess
fixtures cover unchanged-tree reuse and changed-tree fresh scoped validation
through base update/squash, off-page failure barriers and refused origins; hosted
Actions availability and actual recovery remain platform acceptance. Direct
selector checks enumerate all three unsuccessful conclusions with absent scope
and absent, successful or unsuccessful execution jobs. Real producer/selector
checks cover fresh full/scoped PR proof on synchronize/reopen, later cross-branch
failures, missing/unreadable/stale history and sequence gaps, and an unrelated-tree
control. These deterministic immutable-history decisions need no additional
model of externally owned GitHub execution; full verification and hosted review
remain required acceptance evidence.
An independent main-only
job warms per-model evidence caches for PRs. Its model jobs use four TLC workers
and a 400% CPU quota (owner approval, 2026-11-26); other lanes and the local
resource command retain their existing envelope. Each model has its own content
closure and exact tool identity. IDE lifecycle splits into replay plus three
exhaustive check parts, core runtime into replay plus three fault-control parts,
and space admission into its original replay/checks plus two disjoint groups of
host-order sensitivity checks. The latter retain all five original orders and
5,103 configurations per order, positive replay and mutation detection. Other
models each have a part. Thirty stable parts pack onto the same four runners;
new space-order parts append to the inventory without renumbering other owners.
Each key/restore/save/execution command builds one immutable dependency graph and
observes the actual tool versions once, selecting each model's independent closure
without mutating that graph. Separate commands rebuild the snapshot so checkout
or tool changes cannot inherit an old key. Cached-part aggregation shares that
one graph without substituting Delivery's unpinned tools for admitted origin tools.
World case dispatch shares pending invocations across free scene slots instead
of reserving a slot for each timing-derived logical queue. Initial invocations
remain interleaved by logical queue; receipt worker/index identities and selectors
stay fixed while physical slots refill. Assertion failures retain later cases;
a crash retires its logical queue and other work drains before error reporting.
The required diagnostic control runs after group two's models, including on
complete cache hits; that owner installs the locked tooling and checker even
when no model misses. Group one retains maintained types/notices. This removes
serial diagnostic work from its observed critical tail without overlapping
model processes or changing resource limits. Exact hosted and local timing
acceptance remains separate from scheduling projections.
The 2026-11-29 acceptance decision allows hosted CI below seven minutes
(wall <420 seconds), with work starting within 60 seconds and at most 16 active
jobs. The local World 120-second target is waived; retain its complete green
run, actual elapsed time, load and queue evidence. Unit <=60-second and web
<=90-second targets remain. Complete local delivery requires a green
`check:delivery` run with every gate intact and each lane's elapsed time reported;
this PR has no aggregate delivery-time target. Local model-result reuse when
model inputs are unchanged belongs to #1494; changes to modelled parts still
require the full gate. Do not implement that reuse here or alter existing code
limits. Unfinished mixed-delivery acceptance remains open, and every test,
assertion, check and deadline remains binding.
The local delivery gate retains the shared runner's default of up to eight
available CPUs for its browser-free unit lane. Explicit overrides and case
concurrency remain authoritative. The ten-worker prototype passed twenty local
serial/parallel boundary pairs, but complete mixed delivery did not finish
within the earlier measurement bound. It is not accepted or enabled automatically.
Native pressure and complete mixed delivery remain required safety evidence
for any increase. A standalone timing is insufficient.
The uiScale browser cases are split into `web/src/uiScale.*.browser.test.ts`
files that each fit the browser file budget; the two existing web runners
alternate selected files, each file once. Space admission overlaps independent exhaustive
verification and sampling. Partial scopes never substitute for canonical evidence;
Delivery requires every expected part, complete origin receipts and resource proof.
Only main saves caches; PRs validate them before tool installation, and misses
run the affected checks. Queue, nightly and release model execution stays fresh.
Merge-group checks run the existing Linux graph with a full selection on the
queue commit. The non-PR selector never queries PR reuse for a merge group;
the required aggregate keeps the exact `Delivery checks` name. Checkout uses
the event SHA and static ratchets use the queue base SHA. Only CI subscribes
directly; reusable browser/behavioral workflows stay in its graph and side
workflows retain their existing triggers. GitHub owns approval, queue ordering,
rebuilding groups and merging; repository settings stay with the owner.
Pages uses the common pinned-Chrome installer before browser tests and film
rendering. Its exact browser cache has no fallback, the installer exports the
verified path through `GITHUB_ENV` and retains the CI sandbox profile, and the
pin participates in the workflow's push filters and exact film cache key.
Nightly provides native/storage/plugin and running upgrade signal without a gate.
Keep stable Homebrew opt registration and owned-service migration before cleanup.

Direct workflow graph, real subprocess/retry/registry fixtures and OS channel
acceptance cover the ordering/recovery boundaries more directly than an abstract
model of GitHub/npm/Homebrew. Hosted token, native service and RC behavior remains
platform acceptance. No local test claims to execute publication or owner merges.

The initial full Board journeys reserved the common launcher's exclusive Chrome
lease after concurrent rendering crossed the unchanged fixture deadline. The
merged flaky-test recovery now separates independent scenarios into short cases
through the shared Board fixture and managed Chrome launcher. Retain its scenario,
viewport, assertion and deadline coverage rather than restoring the long case.


The local unit-capacity prototype is not accepted. Standalone20-worker runs
crossed native fixture failure boundaries, and mixed20-unit/eight-browser work
overbooked the available20CPUs. Preserve the existing default unit limit and all
explicit overrides until native pressure and complete-delivery evidence justify
an increase. Every deadline and negative check remains unchanged.

Metadata identity probes accept the existing supervisor clock/process ports.
The cold-start control advances injected time past five seconds and verifies
the unchanged thirty-second deadline, output identity and group cleanup.
Native unsuccessful-exit and cancellation checks remain in the ordinary lane.
