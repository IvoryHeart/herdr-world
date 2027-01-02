## Purpose

Give every group sharing agent work one durable, source-owned model across
harnesses, runtimes and views, with explicit authority and recoverable attempts.

## ADDED Requirements

### Requirement: Eight words for shared work

World SHALL use Crew, Member, Work, Duty, Run, Record, Rule and Mandate for all
crews. A Crew SHALL hold its work, limits and speaker; a Member SHALL be an
agent, person, program or crew. Work SHALL say what is wanted and its done-test.
A Duty SHALL state who owes what to whom until when. A Run SHALL be one attempt.
A Record SHALL retain something said or shown. A Rule SHALL declare wakes and
waits. A Mandate SHALL come from outside the crew. The main duty SHALL be make.

#### Scenario: Different ways of sharing work
- **WHEN** a maker/checker pair, two researchers/editor or an outside crew is opened
- **THEN** every spec and screen uses these eight words with the same meanings
- **AND** World Crew is a template of these words, including lead and speak duties,
  rather than a separate model or a special way-of-working field

### Requirement: One owner for each crew fact

World SHALL own local crew definitions, bindings, mandates, work without a
tracker, duties, runs, records and rules. A tracker SHALL own its item's title,
text and state; World SHALL store only its qualified link. An outside crew
system SHALL own its duties and runs. Observations SHALL name their source and
freshness; missing facts SHALL be unknown. Commands SHALL go through World to
the fact's one owner without a local substitute.

#### Scenario: Tracker or outside crew cannot be read
- **WHEN** a tracker stops reporting an item or an outside crew omits run liveness
- **THEN** World retains links and labels observations stale or unknown, never
  synthesizes a title, state, duty, run, failure or local replacement
- **AND** read-only sources offer no writes; writable sources receive qualified
  commands only for the abilities they actually support
- **AND** outside identity, definition and membership remain source-owned; the
  local Group stores the attachment reference, not a second authoritative roster

### Requirement: Shared waits and surface parity

World SHALL derive waits, readiness, limits and completion once on the service
and publish them with source, reason and evidence under one snapshot revision.
All views and the CLI SHALL display that publication and write through World.
Waits SHALL distinguish met, unmet and unknown; unknown SHALL block dependent
work. Cycles and invalid references SHALL be refused before activation.

#### Scenario: A dependency or its evidence changes
- **WHEN** a dependency ends, its version changes or its source becomes stale
- **THEN** CLI, palette, Town, Board, Desk, phone, Spaces and Herdr app display
  the same wait and its reason from one revision, including unknown evidence
- **AND** no browser timer, local store or surface derives a second readiness value

### Requirement: Portable untrusted crew definitions

World SHALL accept one UTF-8 YAML or JSON document in the closed `crew/1` format
defined in this change's design. It SHALL name roles, never concrete agents,
models or projects, and reject unknown keys, invalid references and unsafe
constructs. Starting SHALL freeze the exact input text with separate answers,
bindings and grant evidence. Importing SHALL neither execute nor grant authority.

#### Scenario: Smallest crew and unknown words
- **WHEN** the mandate's minimal login-fixes definition is read
- **THEN** it validates without extra fields or concrete role bindings
- **AND** adding a model, agent, project, way-of-working or unknown nested key is
  an error naming its path, with no partial saved crew or effect

#### Scenario: Definition contains instructions or executable text
- **WHEN** imported text includes a command in a description, a YAML tag, duplicate
  keys, aliases, multiple documents or an include
- **THEN** descriptions stay inert text and unsafe syntax is refused; nothing is
  fetched, expanded, started or authorized
- **AND** creating from a saved version keeps its exact bytes even after a new
  version is saved; edits require a new immutable saved version

### Requirement: Ordinary creation and profile levels

The new-crew screen SHALL expose exactly the 21 ordinary settings enumerated in
the design, with remaining controls behind Advanced. The owner SHALL classify
each agent profile as quick, standard or strong once, with explicit later edits.
Crews SHALL request a level, never a product or model. World SHALL show eligible
bindings and support without choosing a member, upgrading a level or judging work.

#### Scenario: Required level has no eligible profile
- **WHEN** a crew requests strong and no owner-classified available binding matches
- **THEN** World shows the unmet requirement and waits for an explicit selection
- **AND** an unclassified profile has unknown level, not an inferred classification

### Requirement: Owner grants authority

A Mandate SHALL count only with a channel-verified owner grant identifying its
crew, scope, limits, revision and grantor. Import, self-attested identity and
membership SHALL grant nothing. Members SHALL change rules only within the
grant; they SHALL NOT change or widen the mandate. Revocation SHALL block new
effects. Grants, refusals and changes SHALL remain attributable records.

#### Scenario: Agent requests a broader mandate
- **WHEN** a member changes a rule to allow a payment or raises its tries or spend
- **THEN** World refuses the widening without an explicit verified owner grant
- **AND** an owner-only terminal request waits for approval on a signed-in owner
  device as in #1971; a claimed from field is never authority

### Requirement: Taking work is atomic

Assigning, taking, releasing and handing over SHALL act on Work and create or
close Duties atomically with records and required wake intents. Each place on
the work SHALL have at most one open holder. Commands SHALL compare the shown
revision and holder; retries SHALL carry a stable request identity. A release or
handover SHALL NOT free a place with an active or unknown Run.

#### Scenario: Two members take the same work
- **WHEN** two eligible members concurrently take the same unheld make place
- **THEN** exactly one receives it and one Duty is created; the loser gets a
  conflict naming the current holder, with no second duty, run or wake

#### Scenario: Handover during an unresolved run
- **WHEN** a lead tries to release or hand over work whose run has not ended
- **THEN** the holder remains and the request is refused; end evidence followed
  by an explicit new command can close the old Duty and assign the next one

### Requirement: Run evidence cannot cross attempts

Every attempt SHALL have a new Run identity, increasing attempt number and
captured duty, member, profile revision and work version. A result SHALL name
that identity. Evidence from another attempt SHALL remain historical and SHALL
NOT satisfy the current attempt. Silence SHALL mean unknown liveness, never
proof of death. Retry admission SHALL require end evidence for the preceding run.

#### Scenario: Run one reports after run two begins
- **WHEN** ended run 1 delivers a late result after run 2 was admitted
- **THEN** its Record links to run 1 only and run 2 remains unsatisfied

#### Scenario: A run is silent
- **WHEN** its last sign of life becomes stale without authoritative end evidence
- **THEN** World publishes unknown, retains its place and concurrency reservation,
  and neither retries nor reassigns it on elapsed time alone

### Requirement: Completion binds an independent pass to a version

Done SHALL require a pass on the exact current work/result version by someone
other than its maker, unless the owner explicitly disables checking for small
work in the mandate. World SHALL use checkable caller identity to enforce the
difference; without it, verdicts SHALL be labelled unverified and SHALL NOT
establish a verified pass. World SHALL never judge the content itself.

#### Scenario: Version changes after passing
- **WHEN** the work's done-test, content or linked result version changes after a pass
- **THEN** the old pass remains history and a new independent pass is required
- **AND** a tracker item without an observable version is unknown, not done

#### Scenario: Maker claims to be the checker
- **WHEN** a channel-verified maker submits its own pass, or an unverified caller
  claims a different name
- **THEN** World rejects the verified self-pass; the unverifiable claim is retained
  only as unverified evidence with the enforcement limitation shown
- **AND** an owner-disabled check is explicit in every view, with grant evidence,
  and never presented as an independent pass

### Requirement: Late duties retain their holder

When a duty's due time passes World SHALL mark it late and wake its lead, or
the owner when no lead is bound. Only authoritative end evidence SHALL release
its run reservation; lateness SHALL never prove the run ended. Time SHALL come
from the injected clock and scheduler.

#### Scenario: Deadline passes while a run still works
- **WHEN** a duty becomes late and its run has not been observed ended
- **THEN** one late occurrence wakes the lead and the place stays held, even after
  restart or further ticks; an ended observation allows explicit release

### Requirement: Runtime operations stay qualified

Every Duty, Run and wake that touches a runtime SHALL capture immutable
connection ID, runtime generation, entity identity and binding/continuity
evidence. Dispatch SHALL revalidate authority and qualification. Offline, stale,
ambiguous or changed-generation targets SHALL admit no start or send. World
SHALL NOT fall back to another connection or move work automatically.

#### Scenario: Host is lost or generation changes before dispatch
- **WHEN** the captured host is lost or a replacement runtime reuses its native IDs
- **THEN** nothing starts or is sent there, no replacement host is selected and
  pending evidence stays unknown until qualified observation or owner resolution

### Requirement: Wake-only first stage and bounded admission

At first World SHALL automate only waking whoever is owed a result, never
starting runs, selecting members or judging results. Later automatic starts and
limit admission SHALL require distinct owner opt-ins per crew after the three
example crews work on the same surfaces. At a reached limit new starts SHALL
stop, running work SHALL finish and the owner SHALL be asked. Enforced limits
and estimates SHALL be labelled separately.

#### Scenario: Wake creates an opportunity without choosing a worker
- **WHEN** a result becomes available to its owed checker in the first stage
- **THEN** a qualified wake is queued and the checker can explicitly take work;
  no agent launch, assignment choice, verdict or automatic retry occurs

#### Scenario: A mandate limit is reached
- **WHEN** tries, concurrency, time or observed spend reaches the granted limit
- **THEN** new start admission is refused, existing runs finish and one cause-keyed
  question asks the owner; estimates never claim to cap provider billing
- **AND** a fresh owner grant, not a crew rule edit, is needed to raise the limit

### Requirement: Speaker is the default contact

World SHALL route default crew contact to its current speaker, allow contact
with any member and tell the speaker about that contact. Visibility and mandate
rules SHALL govern disclosed content; a speaker notification SHALL NOT leak
restricted text or grant authority to speak or act for another crew.

#### Scenario: Owner contacts a researcher directly
- **WHEN** a message is addressed to a non-speaker member
- **THEN** it reaches that member through World and the speaker gets a linked
  contact Record, with only the content the speaker is allowed to see

### Requirement: Quiet rules and recoverable outside changes

Rules SHALL use durable event or timed occurrence identities and the existing
outbox for wakes. A quiet tick SHALL write nothing. One outside change SHALL
keep one Action reference across retries, separate from its Run attempts.
Interrupted effects SHALL be observed before any retry, using declared source
deduplication or reconciliation; ambiguous effects SHALL remain uncertain.

#### Scenario: World stops halfway through a send
- **WHEN** World stops after an effect may have happened but before its receipt
- **THEN** recovery reads the target or source with the captured identity first;
  without proof it does not repeat the effect on a guess
- **AND** reprocessing its event or timer neither creates a new Action reference
  nor a second wake occurrence; an unchanged tick adds no rows or revisions

### Requirement: Copied databases start paused

Copying or restoring a database SHALL NOT copy authority to operate crews there.
On a different or unprovable installation identity crews SHALL remain paused,
including timed rules and pending wakes, until the owner explicitly activates
them there with a fresh grant. Ordinary restart on the same installation SHALL
reconcile existing runs before admitting work.

#### Scenario: Database copied while a duty is active
- **WHEN** a second installation opens the copied data with identical crew and run IDs
- **THEN** every crew is paused there, nothing is sent or started, and the owner
  sees the copied origin and pending reconciliation before choosing activation
- **AND** unknown installation continuity never silently refreshes a grant

### Requirement: One action and ability list

World SHALL own one small versioned list of actions and abilities used by crews,
the CLI and palette. Adapters SHALL suggest names and advertise support but
SHALL NOT create executable verbs or authority. Crew, work, run and rule SHALL
use #1971's kind-first grammar, shared reads and properties; Duty SHALL have no
command family. Unsupported actions SHALL be shown with a reason.

#### Scenario: An adapter suggests a new action
- **WHEN** an outside crew reports a verb absent from World's list
- **THEN** it remains descriptive data until World registers its meaning,
  qualification, authority and recovery contract; it cannot execute imported text
- **AND** CLI help and palette completion read the same published list
