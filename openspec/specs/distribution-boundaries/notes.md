# distribution-boundaries notes

[Contract](spec.md). Navigation and usage guidance; contracts live in OpenSpec.

**Surfaces:**

- [Two owner release steps](../../../docs/release.md#two-owner-steps) and the native walk cover tested packages and automatic recovery.
- Installers, updates, releases, contributor delivery and the public documentation site.
- [Homebrew first install](../../../README.md#quick-start): explicitly trust only
  `IvoryHeart/tap/herdr-world` and `IvoryHeart/tap/herdr-world-rc` before installing.
  Homebrew evaluates the RC formula for stable's conflict check even when RC is
  absent. These executable definitions and their future updates require the
  user's consent; do not grant whole-tap trust or disable Homebrew's policy.
  The same step covers stable/RC upgrades; switching channels still requires
  uninstalling the conflicting formula. Other install channels remain available
  when the user declines this trust.
  The public site's Homebrew box displays and copies the same two-command
  sequence, with the consent explanation and a link to the full trust guidance.
- Server feature wiring and presence composition: [contributor guide](../../../docs/development.md#verification).
- `herdr-world service install` prints the login token and tokenized local/LAN
  URLs only when stdout is a TTY. Redirected installs, Homebrew's post-install
  finish and the Homebrew self-repair print the token-file path, plain URLs and
  a pointer to `herdr-world url`. Install creates the macOS and Windows
  stdout/stderr logs owner-only before the service starts and tightens existing
  logs without clearing them. Logs written by older installs may hold the token:
  `herdr-world auth rotate` replaces it.

For ordinary build/fix rounds, every harness runs affected tests,
`typecheck:quick`, `check:changed` and the formatting/privacy pre-push hook; PR CI
owns full acceptance. Full local delivery is reserved for an owner request or a
check CI cannot run. Fixes repeat full timing evidence only when fixing timing;
explicitly mandated broader measurements run once at the end. Historical #1496
measurement evidence remains in that active change. See
[CI guardrails](../../../docs/ci-pipelines.md#test-file-budgets-and-production-timers)
for the 20s/60s file budgets, owner-approved ceiling changes, JUnit refresh and
shrinking production timer counts, and
[daily CI wall time](../../../docs/ci-pipelines.md#daily-ci-wall-time) for the
advisory 50-run report. Bundle-growing PRs may include a reasoned asset-budget
history update; headroom summaries expose exact bytes/file deltas and budget edits.

**Code:**

- `scripts/install-herdr-world.sh`, `scripts/install-herdr-world.test.ts` (standalone installer in a clean fake home: "Starting World..." with up to 30 s of retries before reporting a problem; the last lines say how to run `herdr-world open`, with the `export PATH` line and the full path when this terminal does not search the install folder); `server/src/cli/sign-in.ts` (`open`/`pair` wait up to 30 s for a World that is still starting)
- `scripts/check-delivery.ts`, `scripts/gate-commands.test.ts` (static file-budget command, retained command groups and failure propagation)

- `scripts/test-file-budgets.ts`, `scripts/test-file-budgets.test.ts`, `scripts/check-test-budgets.ts`, `scripts/test-file-budgets.json`, `scripts/test-file-timings.json` (per-file CI observations, lane ceilings, owner approval ratchet and current-run JUnit enforcement using the newest available attempt per shard; `scripts/unchanged-renames.ts` preserves proven source identity across exact moves and imports of byte-identical moved modules for both cached and current observations)
- `scripts/ci-wall-time-report.ts`, `scripts/ci-wall-time-report.test.ts`, `.github/workflows/ci-wall-time.yml` (daily advisory wall-time/job percentiles, independent per-job queue/execution observations and one managed tracking issue); `scripts/ci-timing-data/1663-2026-12-04.csv` freezes the round-two sample
- `scripts/check-clock-ports.ts`, `scripts/check-clock-ports.test.ts`, `scripts/clock-ports-allowlist.json` (existing production timer guard and shrinking exact counts)
- `scripts/web-asset-headroom.ts`, `scripts/web-asset-headroom.test.ts`, `scripts/check-web-assets.mjs`, `scripts/check-web-assets.test.js` (reviewable same-PR budget edits and growth summaries)

- `web/src/testing/nativeTouch.ts`, `web/src/testing/nativeTouch.test.ts` (native touch delivery fence before fixture time advances)


- `scripts/testing/file-deadline.ts`, `scripts/testing/file-deadline.test.ts`, `scripts/test-temp-preload.ts` (parent-owned hard file deadlines across module, hook and case hangs; loader-only starts, token-checked expiry after missed file events and source-line-preserving cleanup, independent of fixture clocks)
- `scripts/ci-unit-schedule.ts`, `scripts/ci-unit-schedule.test.ts` (exact command/argument/concurrency comparison, excluding only the failure watchdog)
- `server/src/terminal/runtime-grouping-schedules.fixture.ts`, `server/src/terminal/runtime-grouping-concurrent-saves.test.ts`, `server/src/terminal/runtime-grouping-concurrent-saves-browser-two.test.ts`, `server/src/terminal/runtime-grouping-migration-choice.test.ts`, `server/src/terminal/runtime-grouping-concurrent-migrations.test.ts`, `server/src/terminal/runtime-grouping-refused-save.test.ts` (all 963,876 grouping schedules, observable script completion and independent scenarios and both first-connection partitions in bounded files with unchanged deadlines)
- `scripts/world-case-phases.ts`, `web/src/world/testing/casePhases.ts` (World case phase records and job-summary tables)
- `web/src/testing/advanceableClock.ts` (held unit clock on the shared browser clock port)


- `scripts/coverage.ts`
- `scripts/coverage.test.ts`
- `scripts/archive-changes.ts`, `scripts/archive-changes.test.ts`, `scripts/ci-workflow.test.ts`, `.github/workflows/ci.yml` (archive regression fixtures retain first-parent merge dates; combined runners fetch blob-filtered commit history before units and reuse it for static ratchets)
- `quint/models.ts`
- `scripts/ci-model-plan.ts`, `scripts/ci-model-inputs.ts`, `scripts/ci-model-cache.ts`, `scripts/ci-model-cache-roundtrip.test.ts` (independent model input closures, command-scoped graph reuse and complete main-only evidence round trips)
- `scripts/ci-model-scope.ts`, `scripts/ci-model-scope.test.ts`, `.github/workflows/ci.yml` (unchanged-input scheduling hint and complete validated cache-only groups 3/4 admitted in PR scope; partial/missing evidence retains the original runner, groups 1/2 retain current-tree controls, and canonical Delivery aggregation is unchanged)
- `scripts/ci-model-groups.ts`, `scripts/ci-model-groups.test.ts` (four time-packed runner groups, memory-bounded admission of up to four parts, shared resource receipts and per-part cache admission)
- `scripts/ci-model-diagnostic.test.ts`, `.github/workflows/behavioral-verification.yml` (group-two diagnostic ownership after models, including cache-hit tool/checker setup; group one retains maintained tooling checks)
- `scripts/world-browser-cases.ts`, `scripts/world-browser-cases.test.ts`, `scripts/run-world-tests.test.ts` (shared pending World dispatch, exclusive-context cases first and alone, unchanged logical receipt identities and selectors; exhaustive four-task completion priorities, bounded scenes and crash drainage; fatal file deadlines stop admission, cancel held siblings before their loader and close the shared session)
- `scripts/ci-world-tests.ts`, `scripts/world-browser-cases.ts`, `scripts/world-browser-cases.test.ts` (six timed case shards with one known case per invocation and an unknown-case owner, one Chrome with three isolated contexts, complete fallback selection)
- `scripts/testing/browser-tls.ts` (job-only generated TLS pin and bounded per-context origin tunnel for native security fixtures)
- `web/src/world/BoardView.quick.browser.test.ts`, `web/src/world/testing/BoardView.ts` (Board journeys use the common managed Chrome launcher; independent scenario cases from the flaky-test recovery retain every viewport and deadline)
- `scripts/testing/browser-session.ts`, `scripts/run-browser-tests.ts` (one owned Chrome, isolated context routing/lifecycle, event readiness and phase receipts)
- `scripts/town-golden.ts`, `scripts/town-scale.ts`, `scripts/site-screenshots.ts`, `scripts/help-pictures.ts`, `scripts/film-render.ts`, `scripts/scale/run.ts`, `scripts/scale/browser.ts`, `scripts/chrome-warmup.ts`, `web/src/world/testing/chromeRendering.ts` (managed tool contexts; scale/golden repeats share an owner; smoke, warm-up and probes stay in the helper)
- `web/src/world/testing/sharedBrowserBuild.ts`, `web/src/world/testing/assertionPhases.ts`, `web/src/world/testing/browserEvents.ts` (immutable prepared bundles with shared Vite asset imports, retained assertions and event waits)
- `web/src/clock.ts`, `web/src/world/testing/testClock.ts`, `web/src/world/testing/installTestClock.ts`, `web/src/world/testing/snapshotClock.ts` (injectable web time and driven test schedulers)
- `server/src/world/snapshot.ts`, `server/src/world/snapshot-deadline.ts`, `server/src/service/clock.ts`, `server/src/service/world-service.ts` (clock/scheduler ports own snapshot deadlines; the task-turn port admits native I/O independently of fixture time)
- `scripts/check-test-waits.ts`, `scripts/test-waits-allowlist.ts`, `scripts/check-clock-ports.ts`, `scripts/clock-ports-allowlist.json`, `scripts/test-short-polls-allowlist.json`, `scripts/testing/inline-browser-scripts.ts` (browser wait prohibition and shrinking native production time counts)
- `scripts/test-timings.ts`, `scripts/local-verification.ts` (queue-excluded lane measurements and conservative complete local model reuse)
- `server/src/effects/recovery-matrix.test.ts`, `server/src/usage/claude-tap.test.ts`, `scripts/plugin-native.test.ts`, `scripts/install-plugin.windows.test.ts` (native fixture compiles own their temporary working directory, including Bun's intermediate executable)
- `scripts/test-chrome.ts`, `scripts/check-delivery.ts` (local/CI Chrome pin and verification after browser lanes)
- `.github/workflows/pages.yml`, `scripts/pages-workflow.test.ts`, `scripts/test-chrome.test.ts`, `tools/chrome/test-chrome.json` (Pages installs the shared checksum-verified browser before tests/rendering; pin changes trigger a rebuild and invalidate film media)
- `scripts/ci-unit-schedule.ts`, `scripts/ci-unit-schedule.test.ts` (unit scheduling inputs independent of appended static/web/reporting work and step IDs)
- `scripts/ci-web-tests.ts`, `scripts/ci-web-tests.test.ts` (selected web files alternate across both existing runners, each file once; the split `web/src/uiScale.*.browser.test.ts` tables keep every former case)
- `scripts/ci-runner-results.ts`, `scripts/ci-runner-results.test.ts`, `scripts/ci-delivery-result.ts` (newest whole receipt per shard across partial reruns; independent lanes and combined-runner verdicts)
- `scripts/ci-validation-proof.ts`, `scripts/ci-validation-proof.test.ts`, `scripts/ci-reuse-full-check.ts`, `scripts/ci-reuse-full-check.test.ts`, `scripts/ci-evidence-recovery.test.ts` (bounded complete machine records, run/attempt origins across base updates and squash-main, shared PR/main unfiltered candidate suffixes, unknown-tree failure barriers and exact-tree dispatch recovery)
- `scripts/ci-run-history.ts`, `scripts/ci-run-history.test.ts` (immutable different-tree candidate exclusion before expanding bounded unfiltered newest-to-candidate and alias-to-origin intervals; same-second API rows normalize within pages, while missing endpoints, sequence gaps and shifting page boundaries refuse older proof)
- `scripts/ci-tree-identity.ts`, `scripts/ci-tree-identity.test.ts` (immutable checkout parser and consistent local reusable-workflow resolutions; different-tree resolutions exclude unrelated failed runs without supplying passing evidence)
- `web/src/annotations.browser.tsx`, `web/src/filePreviewNavigation.browser.test.ts` (native layout delivery before injected terminal resize time and selection input; desktop and narrow journeys retain every deadline)
- `scripts/ci-run-timing.ts`, `scripts/ci-run-timing.test.ts` (expanded job count and start/end offsets; advisory snapshots identify the parent that includes Delivery)
- `scripts/ci-model-parts.ts`, `scripts/ci-verification.ts`, `scripts/ci-verification.test.ts` (complete split-model evidence, all-attempt receipt uniqueness and canonical aggregation)
- `quint/model-verification.ts`, `quint/model-verification.test.ts` (strict native positive exits and invariant-bearing negative controls shared with the model runner)
- `quint/space-admission-parts.ts`, `quint/space-admission-parts.test.ts`, `quint/sensitivity.ts`, `quint/run.ts` (unfiltered local acceptance; base checks and five exhaustive host orders partitioned across three CI parts)
- `scripts/ci-delivery-barrier.test.ts`, `scripts/ci-delivery-result.test.ts` (current-run immutable dependency/artifact barrier, fatal completed child results and non-blocking timing reports)
- `tools/quint/model-resources.json`, `tools/quint/tlc-ci.json` (owner-approved four-CPU model-only CI envelope)
- `scripts/features.ts`
- `server/src/features/cli-contract.ts`, `server/src/features/cli-catalog.ts`, `server/src/features/cli.gen.ts` (feature-local CLI declarations and ordered discovery; [contributor usage](../../../docs/development.md#verification))
- `server/src/cli/compatibility.test.ts`, `server/src/features/cli.test.ts`, `scripts/features.test.ts` (pre-migration full/per-command help and inventory, API admission and combined API/CLI/Town index-only/source-free discovery evidence)
- `scripts/build-pages.ts`
- `scripts/pages-features.ts`
- `scripts/openspec-notes.ts`
- `scripts/openspec-check.test.ts` (strict requirement lengths and archived-task gate)
- `scripts/unchanged-renames.ts` (byte-identical Git moves preserve ratchet identities and cached timing scope; current JUnit budgets stay enforced)
- `scripts/check-knowledge-map.ts`
- `scripts/check-pr-body.ts` (permits only lossless current-spec length repairs)
- `web/src/features/FeatureHosts.tsx`
- `quint/`
- `docs/design/`
- `docs/history.md` (commit-pinned access to historical specs and evidence)
- `web/*.html`
- `web/*.test.ts`
- `web/vite.config.ts` (one `world-startup` chunk for app modules that Town's first load shares with lazy views; no public source maps, because they would exceed the asset budget and carry the builder's folders; `bun scripts/web-bundle-report.ts` builds hidden maps locally)
- `web/src/world/startupImports.test.ts` (Desk, the Groups body, Apartments and worktree dialogs stay out of Town's first load)
- `web/src/world/groups/GroupsWindow.tsx`, `web/src/world/groups/GroupsBody.tsx`, `web/src/world/apartments/ApartmentsHost.tsx`, `web/src/components/LazyWorktreeLifecycleDialog.tsx`, `web/src/features/desk/mount.tsx` (load on first open)
- `web/public/`
- `server/src/features/`
- `server/src/features/contract.ts`
- `server/src/features/compose.ts`
- `server/src/features/presence/register.ts`
- `server/src/testing/`
- `web/src/features/`
- `web/src/testing/`
- `release-please-config.json` (patch increments by default; explicit dispatch overrides select minor/major releases)
- `.release-please-manifest.json`
- `version.txt`
- `scripts/release-plan.ts`
- `scripts/release-pr.test.ts` (actual workflow shell/config and ephemeral CLI version override; automatic same-repository CI dispatch)
- `scripts/release-pr-notes.ts`, `scripts/release-pr-notes.test.ts` (curated notes: `docs/changelog/vX.Y.Z.md` becomes the release PR's `CHANGELOG.md` section, `docs/releases/vX.Y.Z.md` the GitHub release text in `release.yml`; a stable release without them keeps the generated notes and its release PR description says so)
- `scripts/release-validation.test.ts` (publisher ordering and tag-only Homebrew release environment; npm keeps OIDC)
- `scripts/ci-merge-queue.test.ts` (merge-group trigger, Linux graph and queue checkout, exact Delivery checks name, full validation without PR reuse, side-workflow event audit, and static ratchet targets bound to the actual immutable merge parent)
- `scripts/file-size-ratchet.ts`, `scripts/file-size-ratchet.test.ts` (proposed integration sizes, unchanged ceilings, immutable PR merge-parent targets despite stale stacked metadata, working edits and conflict rejection)
- `scripts/dependabot-event.ts` (GitHub event sender and PR author identity gate)
- `scripts/check-privacy.ts`, `scripts/check-privacy.test.ts`, `scripts/check-privacy-identity.test.ts` (commit identities, Roamgate exemptions), `scripts/check-privacy-metadata.test.ts` (commit messages, PR titles and bodies, pre-push hook), shared `scripts/check-privacy.fixture.ts` (introduced-commit and metadata scanning; PR events exclude published main history even when the event base is stale, retaining deleted-leak checks and strict fallback without the main ref)
- `scripts/dependabot-policy.test.ts` (bot impact-line exemption, exact metadata identities, retained privacy and test scope)
- `scripts/release-publication.test.ts` (publication recovery; `release.yml`'s `homebrew-pr` tap merge: waits up to 60 minutes for both `Herdr reuse` macOS checks on the head whose tap files match the tested ones, squash-merges at that head commit, leaves the PR open on failure, cancellation, timeout or drift, reuses the proposal on reruns and skips an already merged Formula; driven by a test clock)
- `scripts/release-seal.ts` (seal record of every contract job's result; Release reuses retained bytes only from an all-green record of the same run)
- `herdr-plugin.toml`
- `scripts/install-plugin.ps1`
- `scripts/install-plugin.test.ts`
- `scripts/install-plugin.windows.test.ts`
- `scripts/release-walk.ts`
- `scripts/release-walk/observe.py`, `scripts/release-walk/recorder_test.py` (only terminal launches emit launch telemetry; piped harness discovery preserves argv, streams and exit status and cannot satisfy the exact launch-argument check)
- `scripts/release-channel-upgrade.py`, `scripts/release-walk/channel_upgrade_test.py` (independent fresh, installer and Homebrew data; baseline then candidate served-version checks and data preservation)
- `scripts/check-homebrew-install.py`, `scripts/check-homebrew-install.test.ts`,
  `scripts/homebrew-install/install_test.py`, `.github/workflows/homebrew-install.yml`
  (execute the README trust/install commands against the published tap on fresh
  macOS Intel/Apple Silicon and Linux x64/arm64 runners; assert formula-only trust,
  then share the running 0.3.7 upgrade, saved-data, old-keg cleanup and service
  restart contract). Candidate and tap checks retain both conflicting formulas
  and grant the same explicit formula trust rather than testing a one-file tap.
- `scripts/release-walk/main.py`, `scripts/release-walk/historical_test.py`, `scripts/release-walk/world.py`, `scripts/release-walk/world_test.py` (frozen v0.3.5 protocol for the launch negative control; candidate World routes and RPC refusal diagnostics)
- `.github/workflows/release-candidate.yml`, `scripts/release-validation.test.ts` (native npm setup installs Bun without its executable cache, matching native package jobs including Windows ARM)
- `scripts/release-npm-smoke.ts`
- `scripts/test-retry.ts` and `scripts/test-retry.test.ts` (CI-only scoped file/case recovery and JUnit proof)
- `scripts/flaky-test-policy.ts` and `scripts/flaky-test-policy.test.ts` (retry report validation, file/case identity and safe summaries)
- `scripts/flaky-tests.ts` and `scripts/flaky-tests.test.ts` (non-blocking job summaries and consolidated flaky.json artifacts; 24-hour snapshot, same-repository source admission, ZIP data decoding and one idempotent tracking issue)
- `scripts/ci-workflow.test.ts` (daily/manual triggers, default-branch authority and informational reporting independent of Delivery)
- `.github/workflows/ci.yml`, `.github/workflows/world-browser.yml` (retry summaries/artifacts and privacy inside existing jobs; cancellation on superseded heads and PR closure)
- `.github/workflows/flaky-tests.yml` (one daily/manual default-branch issue reporter; no workflow_run or commit statuses)
- `scripts/ci-tests.ts`, `scripts/run-tests.ts`, `scripts/run-tests-performance.test.ts`, `scripts/run-world-tests.ts` (retry opt-in, shared browser assets and retained default/explicit unit capacity)
- `scripts/local-unit-capacity.ts`, `scripts/check-delivery.ts`, `scripts/run-tests-performance.test.ts` (local delivery browser exclusion, shared eight-worker default and explicit overrides retained until complete mixed-delivery capacity acceptance)
- `scripts/ci-unit-shards.ts`, `scripts/ci-unit-timings.json`, `scripts/ci-unit-timings.ts` (four timed unit partitions, build consumers and JUnit timing refresh)
- `scripts/ci-unit-shards.test.ts`, `scripts/ci-unit-comparison.ts`, `scripts/ci-unit-comparison.test.ts`, `scripts/ci-unit-comparison-workflow.test.ts` (complete ordinary inventory, twenty required serial/parallel controls partitioned five per existing runner over affected deterministic boundaries, manual-only exhaustive stress, early merge/size checks and measured comparison wall/runner time)
- `scripts/pipeline-retry.ts`, `scripts/pipeline-retry.test.ts`, `.github/workflows/pipeline-retry.yml` (release/nightly infrastructure retry: one rerun for failed setup/download signatures; up to two for jobs GitHub cancelled because no hosted runner was acquired, read from the check-run annotation; reruns only admitted jobs and their dependants, read from the run's workflow graph, and refuses when another failure needs none of them)
- `server/src/config/service-executable.ts`
- `scripts/generate-homebrew-formula.ts`, `scripts/generate-homebrew-formula.test.ts` (Homebrew upgrade opt-out forwarding through its filtered environment)
- `server/src/config/service-install-admission.ts` (automatic service ownership, loaded-job refusal and inactive/opt-out preservation)
- `server/src/config/service-automatic.test.ts`, `scripts/npm-postinstall.mjs`, `scripts/npm-postinstall.test.js`, `scripts/stage-npm-release.ts`, `scripts/stage-npm-release.test.ts` (automatic global package service lifecycle, opt-out and exact generated-service ownership)
- `scripts/release-channel-upgrade.py`, `scripts/release-walk/channel_upgrade_test.py` (independent fresh standalone/Homebrew/npm journeys, running upgrades, authenticated served-version checks, preserved data and persisted service paths)
- `server/src/config/service-manager.ts`, `server/src/config/service-manager.test.ts`
  (TTY-gated access output, owner-only service log preparation; a network
  listener says so and names `HOST=127.0.0.1` in the config file to keep it local)
- `server/src/cli/update-finish.ts`
- `server/src/cli/rollback-schema.ts`, `server/src/cli/update.ts`, `server/src/cli/update.test.ts` (rollback schema probe, frozen release schemas and refusal)
- `server/src/config/homebrew-handoff.ts` (Homebrew upgrade restart from the post-install sandbox, signalling only the launchd job for World's label or the systemd unit's main process; startup move of a keg-pinned definition)
- `scripts/release-walk/`
- `server/src/config/service-discovery.ts`
- `server/src/config/service-uninstall.test.ts`
- `scripts/`
- `.github/workflows/behavioral-verification.yml`, `scripts/ci-workflow.test.ts` (current-tree type/notices checks on group 1, complete model evidence, and the sixteen-job full graph budget)
- `scripts/ci-model-plan.ts`, `scripts/ci-model-plan.test.ts`, `scripts/ci-model-groups.ts`, `scripts/ci-model-groups.test.ts` (memory-safe pools packed by recorded memory and time, diagnostic allowance on runner 1, complete cache-subset inventory and failure/cancellation admission)
- `.github/workflows/cancel-closed.yml`, `.github/workflows/label-pull-requests.yml`, `.github/workflows/dependency-maintenance.yml` (on `pull_request`, since GitHub refuses `pull_request_target` on public repositories by default; same-repository and Dependabot PRs only; no PR code executed)
- `scripts/check-workflows.ts`, `scripts/check-workflows.test.ts`, `.github/actionlint.yaml` (`check:workflows` static check: pinned, checksum-verified actionlint schema validation of every workflow, after refusing invalid negative controls)
- `scripts/workflow-startup.test.ts` (repository rules for workflows GitHub would refuse to start: `pull_request_target`, unpinned actions, unresolved local reusable workflows or inputs, nested permissions above the caller's grant, invalid permission levels, jobs without steps, unknown `needs`)
- `.github/workflows/discord-release.yml`, `scripts/discord-release-workflow.test.ts` (called by `release.yml`'s `discord` job once `publish` succeeds, also after retained-byte recovery skips `candidate`, since its token-published releases start no release event; `release: published` covers releases a person publishes; only this repository's release or `v*` tag push; a rerun skips when an earlier attempt's send step succeeded; posts only the tag and release URL, prereleases marked; send step skipped without the secret; sender has no permissions or checkout)
- `.github/workflows/`
- `.githooks/`
- `site/`

- `scripts/verification-process.ts`, `scripts/verification-process.test.ts`, `scripts/verification-metadata.test.ts`, `scripts/verification-process.sanity.test.ts`, `scripts/testing/manual-clock.ts`, `scripts/testing/verification-process.fixture.ts` (injected time/process supervision, cold-metadata/deadline clock controls, native metadata failure/cancellation and two native port sanity checks)
- `scripts/run-performance-tests.ts`, `scripts/run-performance-tests.test.ts`, `web/src/world/town/TownFrameBudget.browser.test.ts`, `web/src/world/ChatFrameBudget.browser.test.ts` (three serial quiet runs retaining native frame/raster budgets)
- `scripts/run-tests-performance.test.ts`, `scripts/run-tests.ts`, `scripts/run-world-tests.ts`, `scripts/world-browser-suites.ts` (ordinary selector exclusions and dedicated native budget admission)
- `scripts/wait-for-quiet.ts`, `scripts/wait-for-quiet.test.ts` (stable workload CPU affinity, visible unlimited cgroup ancestry and refusal of unverifiable capacity)
- `server/src/service/testing/services.ts`, `server/src/service/testing/services.test.ts`, `server/src/service/world-ask-peers.test.ts` (private test discovery and explicitly shared scratch registries)
- `web/src/world/ConcurrentContexts.{desktop,phone}.quick.browser.test.ts`, `web/src/world/testing/concurrentContextsAcceptance.ts`, `web/src/world/browserInput.worker.ts`, `web/src/world/testing/scriptedInput.ts`, `web/src/world/testing/scriptedInput.test.ts`, `web/src/world/testing/productionContextAcceptance.ts` (finite delivery-driven functional input; original timed producer retained for native latency)
- `server/src/agent/herdr-conversation.ts`, `server/src/agent/conversation-deadlines.ts`, `server/src/agent/conversation-send-race.test.ts`, `server/src/service/clock.ts` (local deadline clocks and observable delivery completion)
- `server/src/usage/collector.test.ts` (deterministic inventory timestamps and mtimes)

**Tests:**

- `scripts/pages-features.test.ts`
- `scripts/pages-workflow.test.ts`
- `scripts/check-knowledge-map.test.ts`
- `server/src/features/compose.test.ts`
- `server/src/service/rpc-dispatch.test.ts`

**Pitfalls:**

- Herdr stays an external runtime. Changes synchronize through reviewed archive PRs.
- Whole-bundle ceilings and reason history live in `scripts/web-asset-budget.json`.
  Feature builders request a separate owner-approved data PR for the exact raise
  printed by Web asset headroom; they leave the budget and checker unchanged.
  Main's commit status and workflow summary show remaining bytes/files, and its
  recorded policy re-judges open PRs after budget-only merges. See
  [contributor guidance](../../../CONTRIBUTING.md) for the unchanged other limits.
- Agent discovery starts with native OpenSpec capability and active-change lists,
  then capability specs, notes and their Code paths. Public feature rendering
  belongs to `build:site`; internal notes parsing also serves source-ownership checks.
- Verified Dependabot PR events waive only description impact lines; both sender
  and author must be `dependabot[bot]` with type `Bot`. The usual test selection
  remains authoritative. Exact bot metadata identities and unchanged license
  attribution rules are documented in [contributor guidance](../../../CONTRIBUTING.md#privacy-before-publication).
- OpenSpec 2.1.1 uses project-scoped skills; keep the adapted `world-openspec-*`
  files unchanged when refreshing ignored stock workflows. `spec:check` validates
  current/active contracts strictly and checks archived task completion.

## Usage reference

- **Merge queue.** After owner approval, a PR joins main's queue and CI validates
  its combined commit with current main under **Delivery checks**, without PR
  result reuse. GitHub merges after checks and review requirements pass. Only CI
  subscribes directly to merge groups; see [CI ownership](../../../docs/ci-pipelines.md).

- **Flaky tests.** Open a test job's summary → Flaky tests, or download the
  `flaky-tests-delivery-<attempt>` artifact for its small `flaky.json`. Reporting
  never gates delivery; a persistent test failure still fails its job. Actions →
  Daily flaky tests → Run workflow (default branch) refreshes Issues → Flaky tests
  with the last 24 hours' retry counts and latest run links. Cancelled/skipped and
  fork runs are excluded. Only the Delivery checks check run is required by the
  ruleset; there are no accounting statuses or per-run tracker workflows. See
  [CI guidance](../../../docs/ci-pipelines.md#flaky-tests) for window, recovery and
  legacy-status rollout details.

- **Unit scheduling.** Open a PR's Checks → Non-browser tests for the four timed
  shards. Scheduling changes must complete twenty serial/parallel pairs in each
  shard; job summaries and `unit-evidence-*` artifacts retain counts, JUnit and
  timings. See [unit evidence](../../../docs/ci-pipelines.md#non-browser-units).

## World update notifications

- An available release notifies once per version in each browser profile and World
  origin, with an atomic IndexedDB claim across windows and persistent history
  across reloads and service restarts.
- Dismissing the notification keeps the red **Menu** attention dot and explicit
  **Upgrade to <version>** action. Failed upgrades keep a reachable retry;
  successful upgrades or a current-version check clear attention.
- Existing installation-channel, confirmation-header and restart safety checks
  remain in force. If persistent storage is blocked, only page-lifetime
  deduplication is guaranteed. Manual checking still gives completion feedback
  and remains reachable beside blocked Upgrade entries with visible guidance.
- A tab keeps running the build it loaded. When the service serves a different
  build (after an upgrade, rebuild, rollback or restart), a notice names both
  builds and offers **Reload** or **Later**; **Later** hides it until another
  build is served. **Menu** shows the tab's build, and the served build when
  they differ. If part of the app fails to load because its files are gone, a
  **Reload** notice appears instead of the page reloading itself, and again
  each time you reopen that part. **Upgrade &
  restart** still reloads once the restarted service is ready.

- **herdr-core first on a fresh install.** A fresh standalone install and the
  Homebrew launcher keep any installed runtime (`hc`/`herdr-core` or `herdr`)
  with its existing version and owner, and install nothing. When neither is
  found they install herdr-core: its release list over HTTPS (a dropped connection is
  retried up to three times; an HTTP error fails at once), the archive for
  this computer checked against its SHA-256 (nothing downloaded runs as a
  script; on macOS a release without the signed Herdr Core.app is refused
  before anything in it runs), `~/.local/bin/herdr-core` plus an `hc` link if
  free, then core starts now and at login (a systemd user unit or a launchd
  LaunchAgent) and World
  gets a `core-local` connection as its default. Homebrew does this on first normal local World
  launch. A World too old to add the connection, or one already serving, says
  to add it under **Hosts → Manage connections**. With npm,
  `herdr-world herdr upgrade --install` does the same when no runtime exists
  (`--json` prints `{"runtime":"herdr-core",...}`), and `herdr-world herdr
  setup` with no Herdr keeps an installed herdr-core (starting it now and at
  login) or installs one; neither ever installs Herdr beside a core. Windows x64
  works the same way with core's own PowerShell steps (System32 `curl.exe` and
  `tar.exe`, the zip checked against its SHA-256, nothing downloaded run as a
  script): `%LOCALAPPDATA%\Programs\herdr-core\herdr-core.exe` plus an `hc.exe`
  link if free, added to your user PATH, then core starts now and at login (a
  shortcut in your Startup folder that World rewrites only if it wrote it).
  World connects to a core on the same Windows computer over its named pipe,
  read from `core.lock` and opened existing-only, as for Windows SSH hosts.
  Windows on Arm has no core build, so there setup stops with "herdr-core has
  no build for this computer". `HERDR_WORLD_SKIP_HERDR=1` skips all of this.
  Explicit runtime upgrades remain available.
  For a preview without core installed, open `?coreFixture=first-run`, then
  **Hosts → Manage connections → Start fixture core**. The success message confirms
  that production discovery saved `core-local` in isolated fresh state; close
  Manage connections to see the synthetic agents in Town. The parameter disappears
  immediately. This fixture does not exercise the operating system's login manager.
- **Finish installer upgrades.** Replacing an existing standalone World executable
  upgrades Herdr and refreshes detected harness integrations and the installed
  World plugin through the same path as `herdr-world update`, then restarts the
  matching running systemd or launchd World service. Output reports the Herdr
  and integration results (updated or current) and whether the service restarted
  or why it did not.
  `HERDR_WORLD_SKIP_HERDR=1` skips Herdr and its integration/plugin changes while
  keeping the World restart. `herdr-world rollback` restores the previous World
  binary, leaving Herdr and integrations as they are. It first asks that binary
  which data schema it reads (`--world-schema`; `server/src/cli/rollback-schema.ts`
  holds a frozen table for releases without the flag) and refuses, changing
  nothing, when `world.sqlite` is newer, naming the matching
  `world.sqlite.v<schema>.<id>.bak` snapshot to restore. It also asks whether
  that binary reads World's vault (`--world-vault`); a release before the vault
  can't read the secrets it took over, so with `vault.json` present rollback
  stops and explains (every browser signs out, Jira and Web Push stay off)
  until `--yes`. `service install` on
  systemd refuses a port another program holds (World's own active unit
  excepted); SIGTERM from a service stop exits 0.
- **Managed installs and upgrades.** Standalone fresh installs and global npm
  lifecycle scripts start and enable World's user service on Linux/macOS.
  The documented Homebrew one-liner runs service setup in the user's terminal
  after installation; bare formula caveats print `herdr-world service install`.
  Bare Homebrew upgrades retain the sandboxed handoff. No `brew services` job
  is added. Automatic setup preserves configuration, tokens and data, refuses
  another installation's or an unmarked service, and leaves stopped services
  stopped. `HERDR_WORLD_NO_SERVICE=1` leaves service management manual,
  independently of runtime/integration opt-outs. Homebrew formula upgrades use
  `HOMEBREW_HERDR_WORLD_NO_SERVICE=1` instead, since Homebrew filters unprefixed
  variables; fresh terminal setup keeps the unprefixed option. npm's
  `--foreground-scripts` shows the login URL and token-file guidance;
  `herdr-world url` retrieves it later. Disabled scripts require explicit service
  setup or upgrade restart.
  Local npm installs and Windows keep explicit startup. Verify authenticated
  `/api/health`, since `--version` only identifies the installed binary. See the
  [commands and browser verification](../../../docs/DEPLOYMENT.md#upgrade-an-npm-managed-service).

## Usage ping (what World sends)

Change: [usage-ping](../../changes/usage-ping/proposal.md) (#1936).

- Off by default; World sends nothing before a yes. While World has never been
  asked, or "Ask later" was chosen before it last started, **Settings** opens
  with a card at the top: the notice, **See what would be sent** (the exact
  JSON payload), and **Yes**, **No**, **Ask later**. The choice is a World
  setting (`ui.usagePing`: `on`/`off`/`later`) changed only by
  `world.command`, so every browser stops asking at once.
- **Settings → This World → Privacy** shows the state, a switch, the payload
  and the last attempt time. Search words: telemetry, usage ping, analytics.
- Payload, nothing else: `schema`, World `version`, `os`, `arch`, install
  `channel` (homebrew, npm, plugin, installer, binary, source) and
  `days_active` (UTC days World ran in the last 7, counted only while on).
- Collector address: `HERDR_WORLD_USAGE_PING_URL` (HTTPS, or HTTP to loopback;
  no credentials, query or fragment). None ships, so a release sends nothing
  even with a yes. `HERDR_WORLD_USAGE_PING=off` (also 0, false, no) turns it
  off whatever was chosen and hides the card. Both are `herdr-world config`
  keys.
- At most one attempt a day: the first within an hour of the yes, then at least
  24 h after the last attempt plus up to an hour's random delay. The attempt
  is saved before the request; a failure is silent and waits for the next day.
  If that save fails (full or read-only disk), nothing is sent and the next
  try is a day later (kept in memory, never a tight loop).
- Stored in `settings.json`: `ui.usagePing` and `custom.world_usage_ping`
  (days active, last attempt time), listed in `server/src/storage/catalog.ts`.

**Code:** `shared/usagePing.ts` (payload, status and choice shapes),
`server/src/service/usage-ping.ts` (schedule, channel, env, send) and its
test, `server/src/service/world-commands.ts` (`usage_ping` publication; a
stored choice tells the ping to look again), `server/src/service/world-service.ts`
(start/stop), `server/src/world/setting-commands.ts` and
`server/src/verbs/rpc.ts` (the `usagePing` setting), `server/src/cli/config.ts`
(config keys), `web/src/world/runtimeDecode.ts`, `web/src/world/runtimeHooks.ts`
(`useWorldUsagePing`), `web/src/settings/privacy/` (card, Privacy page, commands,
DOM test), `web/src/settings/SettingsHome.tsx` (card placement), and the
`usage ping` case in `server/src/world/world-cross-view.test.ts`.
