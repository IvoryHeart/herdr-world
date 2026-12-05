## 1. Recovery

- [x] 1.1 Preserve scoped in-job retry and positive JUnit/isolation proof; record all attempted retries, including persistent failures.
- [x] 1.2 Keep model/static/privacy/description checks outside retry recovery.

## 2. Revised accountability (#1454)

- [x] 2.1 Replace frequency/history gate with informational summaries and small flaky.json artifacts inside existing jobs; make every reporting step non-blocking.
- [x] 2.2 Replace workflow_run triggers and all commit statuses with one daily schedule and default-branch manual dispatch, coalescing concurrent reports.
- [x] 2.3 Update one Flaky tests issue from the last 24-hour same-repository run artifacts; deduplicate attempts, preserve owner prose, exclude cancelled/skipped/fork/unidentified sources, continue short pages and show incomplete evidence.

## 3. Delivery

- [x] 3.3 Preserve the current-run dependency barrier, distinguish the enclosing active parent from completed child verdicts, keep timing failures advisory, and retain fatal child-result regression controls (#1487 owner review).
- [x] 3.1 Update CI docs/ruleset notes, capability Code paths and verification mapping; validate OpenSpec and focused checks. Local delivery additionally requires the full unit inventory, quick typecheck and complete verification gate.
- [ ] 3.2 Independent review and owner acceptance after merge: two real PRs become mergeable when Delivery succeeds without pending Delivery commit statuses or per-run Flaky test tracking runs; the daily report lists retried tests and run links.

## 4. Combined execution (#1484)

- [x] 4.1 Combine the sixteen-job base, shared browser and demand-rendered fixtures with three-way core model controls and memory-bounded packing.
- [x] 4.2 Migrate fixed fixture waits, explain remaining real-runtime absence checks, and add stopped-clock file watchdog regressions plus phase summaries.
- [ ] 4.3 Complete local delivery and record timing, assertion/skip inventory, threshold changes and unresolved performance limits in the PR.
- [ ] 4.4 FirstMate independently verifies green hosted execution, literal job start offsets and the six-minute wall target before merge.

## 5. Root causes (#1487)

- [x] 5.1 Reproduce each in-scope report against the stacked target under CPU pressure; name proven causes and distinguish CI-rework evidence.
- [x] 5.2 Introduce deterministic checker process/time ports and preserve two native sanity checks; seal service registries and usage fixture time.
- [x] 5.3 Separate intact native budgets into three quiet pinned performance runs and document testing guidance.
- [ ] 5.4 Complete twenty pressure runs per fixed file, quality/threshold comparison, required local checks and the stacked PR handoff.
- [ ] 5.5 Dispatcher verifies three green hosted runs and independent review; repeat main reproduction after #1484 merges.
- [x] 5.6 Repair review findings: exclude native budgets from every ordinary selector and require workload-affinity quiet admission; verify wrapper/telemetry regressions and twenty pressure runs without changing any budget.

- [x] 5.7 Repair merged-main Board journey accumulation and nested performance admission; refuse effective shared CPU quotas and retain every scenario/budget/deadline with positive and failing regression controls.
- [x] 5.8 Bound the required twenty-pair unit comparison to affected deterministic boundaries once, retain ordinary unit coverage, move merge/size checks before heavy fan-out, make exhaustive stress manual-only and report measured wall/runner time before another full run.


## 6. Round-three non-browser causes (#1706)

- [x] 6.1 Reproduce the grouping timeout on unchanged main under pressure; preserve every schedule while replacing guessed microtask flushing with observed completion and separate independent scenarios and both first-connection orders within unchanged file budgets.
- [x] 6.2 Reproduce killed-file sibling starvation through the real World and test wrappers; cancel held workers, stop admission and retain named failure and session teardown regressions.
- [x] 6.3 Identify the dependency-update and release-workflow content failures and the deadline fixtures already repaired by #1674; avoid speculative changes.
- [x] 6.4 Run twenty consecutive pressure repetitions per fixed file and twenty serial/parallel pairs over the changed dispatcher/wrapper boundaries; deliver scoped checks and a ready PR candidate.
