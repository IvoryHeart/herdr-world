## Context

See proposal.md for the owner's revised #1454 scope. Existing CI test jobs already produce per-batch retry JSON; the existing Delivery job can consolidate their artifacts without starting another workflow.

## Goals / Non-Goals

Keep scoped retry recovery and make every accounting operation informational. Report the latest 24-hour window in one issue. No frequency enforcement, quarantine policy, per-cause issues, receipt cache, per-run trigger or commit status remains.

## Decisions

- Delivery's native `needs` graph owns waiting and binds every required child to
  the same immutable event run. Reusable workflow calls join their matrix children;
  current-run artifact downloads do not select another run or a moving branch.
  Do not wait for the enclosing CI workflow from inside Delivery: that parent
  includes Delivery itself. The timing reporter labels its own parent and is
  non-blocking even if reporting fails. The reported runs 46188732937 and
  46194093547 rejected completed static/combined and World failures respectively;
  their later `in_progress` parent observations were not the failure cause.
  Workflow graph and artifact/config checks establish the dependency boundary;
  direct verdict regressions retain those failures. GitHub's hosted scheduler
  remains platform acceptance, rather than a simulated scheduler or polling loop.
- Keep the existing JUnit proof and isolation guards. Record attempted retries before executing them, including a second failure. The report retains recovered cases separately. Older reports without the attempted list fall back to their recovered cases during rollout.
- Existing test jobs summarize their runner reports and upload small flaky.json files. Delivery downloads them into separate directories, consolidates the small reports and uploads one artifact per run attempt. All summary/download/upload steps use continue-on-error; there is no token or history lookup in the reporting command. Consolidation avoids daily downloads of every shard.
- The replacement workflow runs once daily at 04:17 UTC or manually on the default branch. Checkout explicitly selects the default branch; no candidate code executes with the issue-write token. Concurrency permits one active and one pending run, coalescing bursts without cancelling the writer. Candidate CI has no issue/status write permissions.
- Discover completed ci.yml runs created within the last 24 hours, continuing through short pages until an empty page. Admit only same-repository head identities with a branch, excluding cancelled/skipped runs before artifact reads. Read only the consolidated delivery artifacts, including retained attempts. Decode only the flaky.json ZIP member without extracting paths; validate test identity, scope and size.
- Recompute a 24-hour snapshot rather than maintaining a mutable occurrence ledger or cursor. Counts deduplicate by test and immutable run/attempt, so replay and discovery order commute. Publish one managed section in a single Flaky tests issue labelled flaky, preserving owner text. Search open and closed issues so lost creation replies cannot cause duplicates; reporting never changes issue closure state. Existing legacy issues and statuses are left intact.
- Artifact read errors do not discard other runs; publish an incomplete-evidence warning and fail only the daily job. A manual rerun recomputes the snapshot. No new application store, table or data file is introduced: reports use existing CI artifacts and the existing GitHub issue store.
- Direct subprocess fixtures cover recovery and ZIP decoding; exhaustive failure subsets cover independent run failures and replay. Workflow tests establish trigger, privilege and non-blocking boundaries. GitHub owns scheduling and merge eligibility, so two hosted PRs and a hosted daily report remain platform acceptance rather than an abstract GitHub model.

## Risks / Trade-offs

- Daily schedule delays or missed days can leave gaps outside the 24-hour window. Seven-day artifacts permit inspection; manual dispatch refreshes the current window. This replaces the former seven-day event catch-up by explicit owner direction.
- A cancelled CI run has no daily accounting; test summaries produced before cancellation remain on its jobs. Reused/docs-only runs have no retry data.
- Rollout activates when the workflow reaches the default branch. Old pending/failed Delivery commit statuses stay on their original SHA; affected PRs need a new commit, since rerunning preserves that SHA.

## Combined execution (#1484)

Keep the sixteen-job graph and browser ownership from #1472. Bring the three-way
core control partition and memory/time packing from #1478 onto the padded
reservations and hard resource envelope. Refill a worker only while its reservation
fits; cancellation stops admission and drains every started part.

Use measured whole-part durations from run 46155401222 rather than checker-only
estimates, accounting for the diagnostic control in initial placement as well as
refinement. Keep every padded memory reservation. Combined runners publish their
actual lane outcomes independently; Delivery also requires the runner verdicts,
so one web timeout cannot impersonate unit/static/security failures or hide a
setup/artifact failure. The 41-context uiScale file runs in disjoint browser-only
case groups, with a complement for future names and separate JUnit/retry receipts,
under the unchanged file deadline. The unit executor remains unchanged.

Download all attempts' combined-runner receipts into separate artifact directories.
Select the newest whole receipt per shard; reject duplicate shard/attempt pairs,
missing shards and invalid outcomes. This supports partial reruns without filling
a newer missing or failed lane from older evidence. Delivery retains full commit
history with blob filtering; historical source blobs are not needed for its
source-name comparisons and current-tree fingerprints.

Admit all three existing World case workers in CI. Native tracing remains
exclusive across the shared Chrome, while behaviour cases may use the other
slots. Locally retain the CPU-count bound capped at eight: larger batches queue
behind native tracing beyond existing case deadlines. Keep all assertions,
per-case and per-file deadlines, model memory reservations and CI job counts.
Retain raw fixture/context phase records with JUnit. Admission wait is not scene
execution and must not be double-counted when refreshing scheduling estimates.
Standalone capture tools join an existing managed Chrome or own one queued
session, with isolated contexts and explicit disposal. Golden repetitions share
one owner. Smoke, warm-up and hardware probes use the same native launch module.

A parent-owned file watchdog observes atomic worker markers in the existing run
temporary folder. Native file events and parent timers stay outside fake clocks
and Bun parallel worker contexts. It covers evaluation and all hooks, and names
the file before failing the batch. A regression proves each phase with stopped
clocks in sequential and parallel modes. A deadline or cancellation retires the
owned POSIX process group, including nested test and Chrome descendants; a pipe
closure regression verifies that the supervisor cannot exit leaving them alive.
Fixture completion receipts work even when Bun's agent reporter hides pass lines.
The watchdog preserves the exact child
command, environment inputs and scheduling arguments; only that wrapper is removed
when comparing scheduling code. No twenty-pair executor or assertion is removed.

Use injected clocks/frames and event completion instead of fixed browser dwells.
Retain the light behaviour renderer and production renderer for pixel/performance
checks. Short polling dwells are also removed. Four real-runtime absence checks remain explicitly explained; no test is
skipped or given a longer timeout to pass. Phase summaries retain native input and
frame work instead of charging unfinished work to a later phase.

Snapshot projection yields through an injected native task-turn port rather than
the elapsed-time scheduler. Manual fixture time may stay stopped while I/O makes
progress; lease validation still follows the yield. Real snapshot regressions
cover stopped scheduling and retirement during a held construction turn.

## Root-cause testing (#1487)

Checker supervision takes process and time ports. Logic cases use a resistant
fake group with inherited pipes and a manually advanced clock; two native port
sanity cases retain stdout/status and real process-group drain evidence. Runtime
startup is observed before advancing a simulated timeout. Usage inventory fixtures
set timestamps and mtimes explicitly instead of racing file creation against a
module-evaluation timestamp. Test discovery stays within each case's folder unless
peers explicitly select one scratch registry, on every platform.

Chat delivery deadlines likewise use the injected clock/scheduler and await an
observable completion callback instead of a fixed number of IO turns. The shared
scheduler retains optional unref so the production process lifetime is unchanged.

The native Town frame/raster suite moves intact from behaviour shards to the
existing latency workflow's performance lane. Three serial runs must each pass
quiet CPU admission and every original budget; no retry or averaging hides failure.
The workflow remains advisory and adds no runner job. Explicit browser paths must
report the reviewed Chrome version before fixtures start.

Ordinary Bun discovery always excludes performance suites, including flags-only,
directory and explicit-file selections. A direct World budget selection requires
the dedicated performance runner's admission marker, passed only after its quiet
check. Caller exclusions remain in effect. Synthetic subprocess fixtures execute
the real wrappers without starting Chrome or World services.

Quiet admission reads Linux's allowed CPU list and sums only those per-CPU
counters. The CPU identity must stay fixed across samples. Missing affinity or
counter data, counter rollback, non-advancing samples and changing affinity fail
setup; the host aggregate is never a fallback. The existing 90% idle threshold,
three consecutive samples, 60-second bound and three independent measurements
remain unchanged. Injected file reads and sample advances cover saturated and
quiet affinity sets on a synthetic 64-CPU host without wall-clock waits.

The dense production-context reproduction exposed a positive feedback loop:
independent real-time input continues for longer on slower rendering, generating
an increasingly large RPC backlog. Functional production/concurrent runs use 16 ordered native key
pairs per phase through the same CDP/Bridge boundary and retain every assertion,
work ceiling and the 5,000 ms RPC deadline. Unit tests control completion and
failure with promises. Latency/tracing retains the original independent 75 ms
producer; latency CI requires quiet admission. This changes workload scheduling,
without removing the native workload or substituting a product/view workaround.

## Merged-main Board and admission repairs

Merged main5855c269f exceeds the unchanged30s Board deadline in hosted run
46176618691, twice. The unchanged local reduced-motion case also exceeds it
under eight pressure workers sharing four CPUs; four-worker execution takes
about26s. Its29 independent scenarios each unmount, drain test-time work, reset
the fake store and mount anew. Split them into seven named journeys at those
existing isolation boundaries, each in its own test file so the unmeasured-case
complement cannot recombine them under one file watchdog, keeping all three full viewport/motion matrices
and every focused control case. Ten file registrations own at most four scenarios each, so untimed complements
cannot accumulate the full scenario matrix under one file watchdog.
Fixture checks establish exact scenario ownership
and report completed names; the host asserts exact completion. No Board product
state, World ownership, scenario implementation, assertion or timeout changes.

Admitted performance cases must survive both wrappers' selection. A subprocess
regression uses the real World planner, wrapper and Bun executor with only Chrome
and bundle ports faked; all four case names must execute exactly once, and a
negative control preserves failure. Ordinary discovery keeps its exclusions.

Per-CPU idle cannot prove capacity under a shared bandwidth quota: peers outside
the affinity set may exhaust the same quota. Read cgroup membership and mount
identity, verify every non-root ancestor's cpu.max and require no cpu.max at the
mounted root (an exposed file means ancestors may be hidden),
and refuse finite quotas or hidden, unsupported, missing or invalid telemetry.
Only fully visible unlimited cgroup v2 hierarchies are admitted by this sampler;
no host-wide or affinity-only fallback substitutes a verdict. Recheck on every
sample. Three serial measurements and all quiet/budget limits remain unchanged.

The three-worker pressure run also reproduces capture views/recovery failures on
unchanged main capture sources. React's mounted notification preceded cold native
renderer initialization; the first capture's existing35s startup allowance sat
inside a20s CDP query deadline. The fixture now reports mounted only after a real
draw receipt, using the existing30s mounted-startup guard. Failed setup is posted
explicitly. Host checks the receipt before capture queries begin. All native
pixels, slow assets/fonts, view/resize/recovery controls and numeric deadlines
remain. This is a fixture startup boundary, not a product/view workaround.

A residual four-workflow phone group still exceeded30s on repetition3 after two
passes. Each fresh scenario is now a distinct test case (96 native cases plus the
three unchanged capture cases), rather than another arbitrary group. Registration
checks prove exact ownership and bounded files. Install the fixture clock before
React dependencies can capture timer/scheduler ports, and commit fixture remounts
explicitly before resetting fake stores; an added assertion proves unmount. On
failure, report current scenario/step/check count without extending its deadline.
All scenario bodies and existing assertions remain byte-identical to main.

Root admission normalizes the cgroup path before comparison, so a process in the
genuine root is not rejected for a trailing slash. The mounted root must expose
the CPU controller without a cpu.max file: a namespace can hide either controller
availability or ancestors. Descendants without CPU distribution may legitimately
lack cpu.max; controller availability proves that absence, and traversal still
checks every parent. A finite parent remains rejected. Root/uncontrolled-child
positive controls and hidden-root/finite-parent negatives cover these cases. See
[Linux cgroup v2 controller availability](https://docs.kernel.org/admin-guide/cgroup-v2.html#controlling-controllers)
and its cpu.max contract.

Capture inputs are sealed too. The standalone fixture previously retained live
Sources/Shipyard polls (including15s/60s callbacks) and failed bridge reads, while
usage freshness increments a React tick every30s. Under load, a screenshot crosses
those commits and correctly loses its receipt. Shared observation/bridge fakes
now hold those source facts stable for Town, Board and Desk. API tripwires reject
unplanned reads. Logical interval ticks and wall time use the fixture clock;
native monotonic time, one-shot deadlines, renderer timers and RAF remain live,
so ambient animation and real pixels are still exercised. A separate native
clock case advances30s to a controlled World topology update during screenshot and requires the unchanged revision
fence to reject it, with no wall wait. Clock port units prove graphics/deadline
ports remain unchanged and logical clocks/cancellation belong to each fixture.


Capture resources use the CDP Fetch boundary: the fixture pauses image/font
requests until its explicit release, then Chrome decodes and paints the real
bytes. An HTTP server idle timer must not release or abort a deliberately held
resource. Eight native controls have four disjoint owners, at most two controls
per file: assets/materialization, Board/Desk, background/revision rejection,
and obsolete-image recovery/logical source publication. Each keeps the original
90-second guard and every original assertion; no control accumulates another
independent native journey. Registration tests enforce exact ownership.

Capture-start acknowledgements carry their monotonically increasing request
identity. The host arms the next expected identity before starting a capture;
late prior notifications and duplicates cannot release the replacement step.
The recovery control observes that exact boundary before removing the old image,
then requires the same capture owner to produce new valid evidence.


Bun can invoke the file loader concurrently for aliases of the same resolved
path. A path-only staging name allows one rename to consume the other's file;
a path-only completion can also disarm a still-running alias. Each loader start
now gets an immutable token used in both the marker identity and its injected
cleanup. The parent retains the unchanged 120-second deadline for every load.
Fake-clock/filesystem tests exhaust both alias completion orders, including a
lost removal event; native wrapper pressure still exercises the actual loader.

## Bounded unit-comparison repair (#1487)

Run 46207779127 spent 70m43s wall and about 266 runner-minutes repeating the
entire selected unit pool in twenty serial/parallel pairs on every shard, before
the size ratchet failed. Configuration edits select the full pool, so this gate
magnified one ordinary pass into forty on all four runners. The owner canceled
46214237512 and authorized one bounded correction to this gate.

Every shard now runs its ordinary selection once. Shard 1 additionally runs all
twenty alternating comparison pairs over an explicit intersection of the affected
selection and the repaired deterministic logic boundaries. The named set covers
process/time ports, Chrome pinning, deadline markers, quiet/budget admission,
Chat completion, private registries, usage time, input and Board/capture ownership.
Native sanity/browser coverage stays in its ordinary lanes and recorded pressure
campaigns. Full-pool selection cannot expand the repeated set. The comparison
keeps first-attempt JUnit, multiset/skip/failure checks and retry evidence; the
ordinary and comparison outcomes both contribute to the unit verdict.

Validation scope uses its existing complete history checkout to resolve merge
ancestry and run size before heavy jobs fan out. The default graph remains
sixteen runners with the existing unit/case concurrency and job/test deadlines.
An explicit manual `unit_stress` dispatch retains exhaustive twenty-pair shard
comparison and its existing long job allowance, outside blocking PR feedback.
No PR event or label can select exhaustive stress. Comparison receipts and
summaries expose local wall and single-runner elapsed time; they do not claim
hosted feedback or aggregate cost of unrelated CI jobs. Measure before a full
run and preserve the eight-minute median-feedback target.

## Non-browser round three (#1706)

The grouping schedule fixture replays all 963,876 schedules with the real service
and browser migration ports. Delivering a script answer now awaits that script's
completion instead of flushing twelve guessed microtask turns after every action;
exact pre-repair schedule counts prevent accidental loss of interleavings. Each
independent scenario has its own file registration: together they still exceed
the unchanged 20-second file budget under pressure after removing the flushes.
The concurrent-save scenario additionally partitions the two possible first
connection actions (231,660 schedules each); four-file pressure evidence still
put that single scenario just over 20 seconds. A guard requires exactly two root
actions, and exploration never advances outside its chosen root. Five file
registrations retain all four original case names, 30-second case limits and
assertions, plus the second first-connection partition.

A World file watchdog previously retired only its logical queue. The dispatcher
still awaited every other worker, including one stalled before its loader and
therefore outside a file watchdog. A hard file deadline now aborts shared dispatch,
forwards cancellation to the active nested runners and admits no more cases.
Owned children drain before the session closes. Ordinary assertion failures and
other queue-local crashes keep their existing continuation rules. Native wrapper
regressions use a real SIGKILL and a pre-loader stalled sibling with synthetic
Chrome/bundle ports; deterministic dispatcher controls cover one and two slots.
