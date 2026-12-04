## ADDED Requirements

### Requirement: Delivery uses completed current-run dependencies
Delivery checks SHALL wait through GitHub's dependency barrier for all required
jobs in its current immutable event run, including reusable-workflow matrix
children, before issuing a verdict. Completed required failures or cancellations
SHALL remain fatal. Timing snapshots SHALL remain advisory, including incomplete
or unavailable observations; they SHALL NOT supply a Delivery verdict.

#### Scenario: A required child is still queued or running
- **WHEN** a required current-run job or reusable-workflow child is unfinished
- **THEN** Delivery remains pending behind its dependency barrier
- **AND** no timing snapshot can turn that incomplete state into failure or success

#### Scenario: The parent includes the running aggregate
- **WHEN** every required child has completed and Delivery reports timings
- **THEN** the report identifies its own enclosing CI parent, whose active status is expected while Delivery runs
- **AND** completed child failures remain fatal regardless of the parent's active status
- **AND** advisory workflows and repeated PR events on the same head do not replace current-run results or delay the verdict

### Requirement: Accountable flaky test recovery
CI SHALL retry each failed unit test file or browser case at most once in its existing job, without rerunning passing files or unrelated browser cases. A recovered test SHALL pass its job. A second failure SHALL fail the job. Model, static, privacy and PR-description checks SHALL never retry.

#### Scenario: One transient failure
- **WHEN** a unit file or browser case fails initially and succeeds on its sole retry
- **THEN** its job succeeds and lists the retried file and case in its own summary
- **AND** only failed files or cases consume retry test execution

#### Scenario: Failure persists or recovery evidence is missing
- **WHEN** the retry fails or does not prove the failed test executed successfully
- **THEN** the job fails and any attempted retry remains reportable

#### Scenario: Non-test check fails
- **WHEN** a model, static, privacy or description check fails
- **THEN** no flaky-test retry runs

### Requirement: Informational daily flaky test reporting
Existing CI test jobs SHALL write their retried tests into job summaries and small flaky.json artifacts, including retries that fail again. The existing Delivery job SHALL consolidate shard evidence into one flaky.json artifact per run attempt. Reporting SHALL never gate a job, PR or merge, read issue history for a merge verdict, or publish commit statuses. The ruleset SHALL require only the Delivery checks check run.

#### Scenario: Reporting is unavailable or a test recurs
- **WHEN** retry history recurs any number of times, or summary, artifact or daily issue reporting fails or is late
- **THEN** reporting SHALL NOT change the test verdict or delay merge eligibility after Delivery checks succeeds

#### Scenario: No per-run accounting workflows
- **WHEN** any CI run starts or completes, including cancellation or skipping
- **THEN** no flaky-test workflow SHALL start from workflow_run events
- **AND** no pending or final accounting commit status SHALL be published

### Requirement: One daily trusted retry report
One daily scheduled workflow, also available through workflow_dispatch, SHALL read flaky.json artifacts from completed CI runs created in the last 24 hours on this repository's branches and update a single Flaky tests tracking issue. Each test SHALL list its retry count and a link to its latest run. Cancelled, skipped, fork and unidentified source runs SHALL be excluded before artifact download.

#### Scenario: Trusted report publication
- **WHEN** the daily or manual report runs
- **THEN** it SHALL execute default-branch code, treating artifacts only as validated data
- **AND** only this serialized workflow SHALL have issue-write permission; candidate CI reporting SHALL require no issue or status writes
- **AND** concurrent requests SHALL coalesce to one active and at most one pending report

#### Scenario: Repeated evidence and manual reruns
- **WHEN** a test occurs in multiple shard reports for one run attempt, or the daily report is run again
- **THEN** each run attempt SHALL count once for that test in the 24-hour snapshot
- **AND** repeated reports SHALL update the same issue, preserving owner text outside its managed report
- **AND** different attempts of a run SHALL count separately

#### Scenario: Short pages or unavailable evidence
- **WHEN** CI run discovery returns short intermediate pages or one source artifact cannot be read
- **THEN** discovery SHALL continue until an empty page and other runs SHALL still be reported
- **AND** unavailable evidence SHALL be visible in the daily issue and daily job failure, with manual rerun recovery independent of CI or merge verdicts

### Requirement: Bounded deterministic test execution

CI SHALL preserve every maintained test and model within at most sixteen default
CI runner jobs. Browser cases SHALL share a browser process with isolated case
contexts. Behaviour fixtures MAY omit raster work behind the renderer interface,
but pixel, animation and native performance checks SHALL retain their real renderer.

#### Scenario: A fixture clock stops advancing
- **WHEN** file evaluation, a hook or a case hangs with a stopped injected clock
- **THEN** a parent-owned real-time file deadline SHALL fail and name that file
- **AND** the failure SHALL NOT depend on the stopped clock

#### Scenario: A killed file leaves another World worker waiting
- **WHEN** a World case batch reaches its hard file deadline while another worker is still pending, including before its loader starts
- **THEN** the runner SHALL retain the killed file's named failure, cancel active sibling workers and stop admitting cases into the shared session
- **AND** it SHALL close that session and exit without depending on the pending worker's own file marker
- **AND** ordinary assertion failures SHALL still execute later cases

#### Scenario: Concurrent aliases load the same file
- **WHEN** parallel loader invocations resolve to the same test file
- **THEN** each invocation SHALL publish its own atomic start marker and retain the unchanged file deadline
- **AND** completion of one invocation SHALL remove only its own marker, including when watch notifications are delayed or lost

#### Scenario: One combined runner lane fails
- **WHEN** a unit or browser batch fails or reaches its hard file deadline
- **THEN** unrelated static, security and browser steps SHALL still execute unless the run is cancelled
- **AND** Delivery SHALL retain each lane's actual verdict and require both its evidence and the combined runner verdict

#### Scenario: Only failed runners are rerun
- **WHEN** a later run attempt reruns only failed combined runners
- **THEN** Delivery SHALL require the newest complete receipt for each runner, retaining earlier attempts for runners that did not rerun
- **AND** a newer failed or incomplete lane SHALL NOT inherit an older passing outcome

#### Scenario: Memory-bounded model execution
- **WHEN** a group admits another immutable model part, including after cache reuse
- **THEN** all concurrent padded peak reservations and the supervisor reserve SHALL fit the existing hard memory envelope
- **AND** failure or cancellation SHALL stop admission and drain all started work
- **AND** splitting core controls SHALL retain every maintained fault exactly once

### Requirement: Deterministic and sealed test boundaries

Maintained tests SHALL retain every scenario, assertion and budget while testing
logic through fake process, server and browser ports and injected time. Native
sanity journeys SHALL be short and independent. Each case SHALL own a temporary
folder and isolated registry and ports. Local Linux x64 and CI browser gates SHALL
use the reviewed Chrome pin, including explicitly selected executable paths.

#### Scenario: Unit scheduling changes require stability evidence
- **WHEN** a candidate changes unit scheduling, runner or comparison execution inputs
- **THEN** every selected ordinary unit SHALL execute in its normal shard
- **AND** twenty alternating serial/parallel pairs SHALL additionally execute once over the affected repaired deterministic boundary suites, retaining first-attempt case/skip inventories and failure checks
- **AND** merge-history and source-size checks SHALL finish before expensive fan-out
- **AND** exhaustive full-pool stress SHALL require explicit manual dispatch outside the blocking PR path; comparison wall and runner time SHALL be reported before another full run

#### Scenario: A checker deadline expires
- **WHEN** a logic test exercises checker timeout or cancellation
- **THEN** it SHALL advance an injected scheduler and observe group termination and pipe drain without racing operating-system process startup
- **AND** native sanity checks SHALL retain real output/status and process-group cleanup evidence

#### Scenario: Test services discover peers
- **WHEN** a service test creates independent services
- **THEN** each SHALL use its own scratch registry even when platform state roots are supplied
- **AND** peer tests SHALL opt into a common scratch registry explicitly

#### Scenario: Native performance measurement
- **WHEN** frame or raster budgets execute
- **THEN** a separate performance lane SHALL retain their original cases, assertions and limits on the pinned browser and quiet setup
- **AND** every one of three serial measurements SHALL pass, without retry or averaging away failure
- **AND** a busy setup SHALL refuse measurement

#### Scenario: Ordinary test selectors include native budgets
- **WHEN** ordinary test discovery uses flags, directories or explicit file selectors
- **THEN** it SHALL exclude native performance suites while retaining selected behaviour tests
- **AND** direct budget selection SHALL require admission through the dedicated performance entry point
- **AND** an admitted selection SHALL execute every selected budget through the nested wrappers and propagate its actual verdict

#### Scenario: Workload CPU availability differs from the host
- **WHEN** a performance workload is restricted to a subset of host CPUs
- **THEN** quiet admission SHALL measure only that allowed CPU set; idle CPUs outside it SHALL NOT admit a saturated workload
- **AND** finite shared CPU bandwidth quotas at any cgroup ancestor, hidden ancestors or unsupported hierarchies SHALL refuse measurement even when allowed CPUs appear idle
- **AND** unavailable, changing or invalid CPU telemetry SHALL refuse measurement

#### Scenario: A behaviour phase runs slowly
- **WHEN** a production-context functional phase takes longer under CPU pressure
- **THEN** its finite native input workload SHALL be gated by delivery rather than grow with elapsed time
- **AND** the original independent input cadence SHALL remain in the quiet latency lane with all RPC deadlines and workload assertions retained

#### Scenario: A Board journey accumulates independent scenarios
- **WHEN** a native Board acceptance journey includes scenarios that each start from a fresh Board
- **THEN** each fresh scenario SHALL be its own case, in bounded file registrations retaining every original viewport, motion setting, deadline and assertion
- **AND** the fixture SHALL prove every scenario is assigned exactly once and every selected scenario completed

#### Scenario: Cold capture renderer startup
- **WHEN** a native capture fixture mounts before its renderer finishes initialization
- **THEN** fixture startup SHALL report an actual draw receipt within the existing startup guard before capture queries begin
- **AND** startup failure SHALL be reported explicitly, retaining every CDP/capture deadline, raster assertion and negative control

#### Scenario: Native capture overlaps logical observation time
- **WHEN** a native capture fixture renders static synthetic World inputs
- **THEN** service observations and periodic logical ticks SHALL be controlled by fixture ports while native graphics and deadlines remain live
- **AND** an explicit time-driven World source update during screenshot SHALL still invalidate the receipt through the unchanged revision fence
- **AND** unplanned service reads SHALL fail the fixture
