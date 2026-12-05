# Ask answer delivery

## Purpose

Deliver one stored ask answer to its verified original asker while preserving
retrieval, explicit authority and honest uncertain-effect recovery.

Delivered in PR #589; the [November audit](../../../verification/architecture-audit-2026-11.md)
reconciles its clean follow-up review, merged Delivery checks and current crash
consumers. No Herdr exactly-once delivery or downstream deduplication is claimed.

## Requirements

### Requirement: Answer attachments retain their upload authority

An owner MAY attach files or screenshots to an answer. The answer SHALL carry
their temporary stored paths as plain text under `Attached files:`, identically
for saved retrieval and automatic delivery.

#### Scenario: Attachment placement and limits

- **WHEN** an owner attaches files or screenshots to an answer
- **THEN** Uploads SHALL use the placed asker's
  qualified connection, or that same saved connection's current ready runtime
  when unplaced. Only an asker with no connection placement MAY use a ready local
  World connection. A known unavailable remote host SHALL NOT fall back locally.
  Existing upload limits, retention and answer-length limits SHALL apply.

#### Scenario: Attachment upload or answer validation fails

- **WHEN** an upload fails, the asker's host is unavailable, or the combined answer exceeds its bound
- **THEN** the answer is not submitted as though all attachments succeeded;
  the owner sees the failure and can retry or remove the attachment

### Requirement: A distinct state-conditioned answer verb

World SHALL declare world.ask.deliver-answer as a queueable, opaque verb that
delivers exactly one ask's stored answer to its bound asker. The intent SHALL
reference ask and answer occurrence, not copy answer text. Chat sends and
terminal input SHALL remain direct and non-queueable.

#### Scenario: Answer without a waiting CLI
- **WHEN** an eligible bound ask receives an authorized answer without --wait
- **THEN** one reference-only delivery intent commits with the stored answer
- **AND** dispatch reads that ask's stored text through the existing guarded path

#### Scenario: Existing answered records
- **WHEN** this capability is enabled on an existing database
- **THEN** historical answered asks are not backfilled into pane delivery

### Requirement: Capture and recheck the original bound state

World SHALL retain the original qualified terminal and answering authority, and check that the ask still awaits delivery. Foreground admission SHALL use the current program rather than the original asking agent/session.

#### Scenario: Answer delivery qualification

- **WHEN** World records or attempts answer delivery
- **THEN** an offline/unobserved host keeps delivery pending until the qualified runtime can be checked; an outage is not a permanent refusal
- **AND** World rechecks answering authority, terminal identity, preconditions and operation version before dispatch

#### Scenario: Answer recorded during an outage

- **WHEN** the owner answers an ask while its host is offline
- **THEN** the answer remains pending and retrievable, and sends only after the qualified host returns and its current foreground passes admission

#### Scenario: Reused pane or generation after restart

- **WHEN** the original terminal ended or its qualified runtime was replaced
- **THEN** no fallback or replay targets another terminal or connection, and ask get retains the answer

#### Scenario: Owner-only authority remains owner-only

- **WHEN** the answering actor no longer satisfies the ask policy
- **THEN** dispatch does not begin

### Requirement: Opaque attempt recovery and plain-text submission

A claim SHALL precede authorization/binding/version rechecks. World SHALL then
persist dispatching before submission. A crash after claim alone SHALL permit
reclaim after checks; any doubt after dispatching SHALL become uncertain without
automatic replay. Submission SHALL retain guarded lease/session/input admission
and a fixed plain-text prefix so owner text cannot become a command.

#### Scenario: Crash after possible submission
- **WHEN** a process stops after dispatching but before recording decisive evidence
- **THEN** delivery is visible uncertain and requires an authorized decision

#### Scenario: Command-like answer text
- **WHEN** an answer starts with a slash, exclamation mark or memory directive
- **THEN** the delivered message is prefixed plain text and does not invoke that command

### Requirement: Verified asker acknowledgement after output

Only the original verified asker SHALL settle an intent by acknowledging its
exact answer occurrence. The CLI SHALL acknowledge only after successfully
writing that answer to stdout. Other readers and stale acknowledgements SHALL
not suppress delivery. An already-started pane send cannot be retracted.

#### Scenario: Waiting asker receives the answer
- **WHEN** the verified asker writes the exact answer to stdout and acknowledges it before dispatch
- **THEN** the pending intent is settled without a pane send

#### Scenario: Interrupted or failed output
- **WHEN** output fails or the CLI stops before writing the answer
- **THEN** no acknowledgement is sent and constructing the server reply alone does not settle delivery

### Requirement: Owner-visible recovery without reopening the question

World SHALL expose uncertain answer delivery separately from open questions,
without changing their counts. The user SHALL be able to explicitly resend to
the same reverified recipient or close delivery while preserving the answer.
Stale decisions/attempt receipts SHALL not finish a later attempt. Dismissals
SHALL retain retrieval semantics without being sent as invented answers.

#### Scenario: Answered ask has uncertain delivery
- **WHEN** the question is answered but its pane delivery is uncertain
- **THEN** a bounded delivery notice remains available with evidence and user recovery
- **AND** the question is not reopened or counted as unanswered

### Requirement: Ask ownership across World instances

The World instance that records an ask (its home) SHALL remain its only
authority: its ledger accepts at most one answer or dismissal, and answer
delivery SHALL use only the home's own qualified connection and generation.

#### Scenario: Home authority and shared instance visibility

- **WHEN** World records, shares or resolves an ask across instances
- **THEN** A herdr-core or Herdr runtime SHALL NOT hold the ask record.

  World instances running as the same user on the same machine SHALL share a
  private per-user instance registry by default, independently of their data
  folders. `HERDR_WORLD_INSTANCE_REGISTRY_DIR` SHALL override that location;
  question storage SHALL remain in each World's own data folder. Registry
  directories and reports SHALL be user-only (0700 and 0600 on Unix).
  Other World instances that share the home's registry and at least one runtime
  (the same connection target) SHALL show the
  home's open asks for that runtime in Needs you, with the home's name. An ask's
  runtimes SHALL be captured when it is recorded (the asker's connection target,
  and the default Herdr target that alerts for a herdr-core or unplaced asker)
  and SHALL NOT follow later edits of saved connections; the home's report SHALL
  list the runtimes of its open asks as well as the ones it connects to. An ask
  recorded before this capture existed stays in its home only. Each
  registry report SHALL carry a per-run peer token; the home SHALL serve its asks
  only over loopback, without a browser Origin, to that token, and only for the
  runtimes the requester names and shares. Shared asks SHALL NOT carry connection,
  pane, terminal or session identifiers, attachments or delivery evidence. An
  answer or dismissal from another instance SHALL be forwarded to the home, which
  applies it as the owner's; a refusal (already closed) SHALL be shown, not
  retried elsewhere.

  The owner alert SHALL name the home (`<question> (<id>, asked in <World>)`)
  within Herdr's 400-character notification body: a long question is shortened
  with an ellipsis, never the ID or home, and any World name Settings accepts,
  parentheses included, SHALL be read back from the alert. An
  instance that receives an alert whose ask it cannot read SHALL show an
  alert-only entry naming the home, with a link when its registry reports that
  World, and SHALL NOT offer an answer there. Such entries are bounded, held in
  memory and closed by hiding them or once the home shares the ask.

#### Scenario: Answered from another World

- **WHEN** an agent asks through World A and the owner answers in World B on the same runtime
- **THEN** B forwards the answer to A, A records it once and delivers it through its own connection
- **AND** both Worlds stop listing the question
- **WHEN** the owner answers in A and B at the same moment
- **THEN** exactly one answer is recorded and the other is refused as closed

#### Scenario: Different data folders discover by default

- **WHEN** Worlds A and B run as the same user on this machine with different data folders, no registry override and the same runtime target
- **THEN** a question recorded in A appears in Needs you in both Worlds
- **AND** answering in either World closes it in both, with A retaining the only record

#### Scenario: Connection edited after the ask

- **WHEN** an agent asks through saved connection S on runtime A and S is then edited to target runtime B
- **THEN** Worlds on A keep listing the question and Worlds only on B do not see it

#### Scenario: Home down, older or not shared

- **WHEN** an older World (including 0.3.5) publishes no registry report
- **THEN** it contributes no peer questions and its absence causes no discovery error
- **WHEN** the home stops, its report leaves the registry
- **THEN** other Worlds stop listing its asks at their next read and refuse to forward answers
- **WHEN** a read fails while the home still reports
- **THEN** the last list stays for at most 15 seconds, then leaves
- **WHEN** an older home, or one with a separate registry, sends an alert
- **THEN** other Worlds show an alert-only "asked in <World>" entry (or "another World") instead of nothing

### Requirement: Owner alerts for herdr-core askers use a Herdr connection

herdr-core has no owner notifications, so an owner alert for a question from a
herdr-core terminal or from an unplaced asker SHALL go through a Herdr
connection: the default connection when it is a Herdr connection, otherwise
the first saved Herdr connection on this computer.

#### Scenario: Captured Herdr alert routing

- **WHEN** a core or unplaced asker records a question
- **THEN** It SHALL NOT target a
  herdr-core connection. The connection SHALL be captured when the question is
  recorded and SHALL also be the ask's alert runtime; dispatch SHALL use only that
  connection's current lease and SHALL NOT fall back to another connection. With
  no such connection, World SHALL record the alert as not sent, and Needs you and
  Town SHALL say under the question that the owner was not alerted.

#### Scenario: herdr-core default host
- **WHEN** the default host is a herdr-core connection, this computer has a saved Herdr connection, and a verified herdr-core agent asks the owner
- **THEN** the owner alert is shown through that Herdr connection

#### Scenario: No Herdr connection can alert
- **WHEN** a herdr-core agent asks and World has no Herdr connection on this computer
- **THEN** no alert is sent to any connection, the question is saved, and Needs you says World did not alert the owner

### Requirement: Caller-scoped question listing

World SHALL support `herdr-world ask ls [--json]` through its existing CLI endpoint,
using the common listing flags and output conventions of `result ls`.

#### Scenario: Question list contents and authority

- **WHEN** a caller lists retained questions
- **THEN** It SHALL
  list the verified calling terminal's retained questions, newest first by creation
  time, with newest insertion first for equal timestamps. Each entry SHALL expose
  its ID, state, nonnegative age in milliseconds and the question's first line.
  Open, answered and withdrawn questions SHALL be included without a state filter;
  existing owner dismissals SHALL retain their dismissed state. Withdrawal SHALL
  take precedence over an earlier answer or dismissal.

  Listing ownership SHALL reuse question withdrawal's immutable connection and stable
  terminal identity, including its stricter fallback for legacy identities. An
  unverified caller SHALL be refused. Listing SHALL NOT mutate questions, acknowledge
  answers, publish ledger changes or send owner alerts.

#### Scenario: Find an open question and withdraw it
- **WHEN** a verified agent asks “Proceed?” and runs `ask ls`
- **THEN** its new question appears with its ID and open state
- **AND** after it withdraws that ID, `ask ls` includes the same ID as withdrawn

#### Scenario: Another terminal or connection lists questions
- **WHEN** a verified caller lists questions after its runtime or session restarts
- **THEN** it still sees its original terminal's questions
- **AND** questions belonging to another terminal or connection are excluded

#### Scenario: Listing output and empty history
- **WHEN** the caller lists its questions interactively or with `--json`
- **THEN** output follows `result ls`'s line-per-object or JSON reply-envelope form
- **AND** an empty interactive list prints `(none)`

### Requirement: Quiet refusal of command-word questions

The CLI and server SHALL refuse a whole question consisting only of an ask
subcommand or `ls`, `list`, `get`, `answer`, `withdraw` or `help`, ignoring case
and surrounding whitespace.

#### Scenario: Command words and ordinary questions

- **WHEN** the CLI or service receives ask text
- **THEN** Refusal SHALL provide a hint naming the appropriate
  command, create no question and send no owner alert, including a CLI fallback
  alert. Valid explicit subcommands SHALL retain their normal behavior; `ask help`
  SHALL point to `ask --help` without asking a question. Ordinary questions and
  multiword text containing these words SHALL remain valid.

#### Scenario: A listing word is mistaken for a subcommand
- **WHEN** an agent runs `herdr-world ask list`
- **THEN** it receives a usage refusal pointing to `herdr-world ask ls`
- **AND** neither a question nor an owner alert is created

#### Scenario: Flags or direct endpoint calls cannot bypass refusal
- **WHEN** a command word is supplied as question text after flags or directly to the CLI endpoint
- **THEN** the same quiet refusal applies before question recording or notification

### Requirement: Answer delivery checks the current foreground program

Immediately before typing an ask question or answer, World SHALL check only the runtime-reported foreground group leader's executable basename, ignoring arguments and children. Shells, REPL interpreters, editors/pagers, ssh, sudo/su, database clients, tmux/screen/zellij and docker SHALL receive no input. Other basenames SHALL be admitted. Missing foreground information SHALL preserve pre-change behavior without tty or /proc inspection.

#### Scenario: Agent exits to its shell

- **WHEN** the agent exits to bash before answer recording, dispatch or the final native input check
- **THEN** World types nothing, records Not sent with a plain shell reason in Reception, and `herdr-world ask get <id>` returns the saved answer
- **AND** a later program does not revive that refused delivery

#### Scenario: Shell options and nested shell launchers

- **WHEN** the leader is bash --rcfile, bash --init-file, bash -o vi, zsh -o, a shell script/-c launcher, tmux, screen, zellij, docker exec -it with sh, or busybox sh
- **THEN** no input is sent regardless of arguments or stale agent metadata

#### Scenario: Agent has child processes

- **WHEN** an admitted leader has MCP helpers or shell, editor, interpreter or other children
- **THEN** children do not affect admission, regardless of their arguments or stdin
- **AND** a shell started inside a live harness remains a documented limit of this check

#### Scenario: Agent restarts

- **WHEN** a resumed, restarted, different or unknown agent executable now runs at the same qualified terminal
- **THEN** the basename check allows input unless the leader is in a refused category
- **AND** it does not require original-session evidence or hash foreground PIDs

#### Scenario: Runtime provides no foreground information

- **WHEN** macOS, a remote core or a Herdr TUI supplies no foreground leader information
- **THEN** the new check does not block input or probe the host; pre-existing delivery qualification still applies

#### Scenario: Owner recovers an undelivered answer

- **WHEN** an owner opens an undelivered answer in Reception > Outbox
- **THEN** Not sent explains the refused foreground in plain words, offers Copy answer and shows the full `herdr-world ask get <id>` command
- **AND** Put in Terminal composer opens its qualified draft on desktop or phone without sending input, preserving existing draft text

#### Scenario: Foreground changes while core holds a send

- **WHEN** World observes a foreground or qualified-runtime change while core holds input
- **THEN** World cancels the held send and never automatically replays a possible send

### Requirement: Ask refusal and lost reply remain distinct

The CLI SHALL preserve an ask refusal's code, reason and exit status without
sending a fallback owner alert. Ask JSON SHALL distinguish confirmed recording
(`recorded: true`), confirmed rejection (`recorded: false`) and an unknown
recording outcome after a lost reply (`recorded: null`).

#### Scenario: World refuses an ask

- **WHEN** World returns a refusal, including unavailable caller verification or
  a wrong CLI token
- **THEN** human output names that refusal and the CLI exits 3
- **AND** JSON retains `code: refused`, `recorded: false`, `notified: null` and
  the service's reason without a fallback alert

#### Scenario: A transport reply is lost

- **WHEN** the CLI cannot receive or decode World's recording reply
- **THEN** it reports `recorded: null`, `code: unavailable` and exits 1
- **AND** the existing single fallback alert describes recording as unconfirmed
- **AND** it never claims that World rejected or failed to keep the question

#### Scenario: Confirmed recording fails or succeeds

- **WHEN** World reports a recording failure with `recorded: false` and
  `code: unavailable`
- **THEN** the existing single fallback alert retains `recorded: false` and exit 1
- **WHEN** World confirms `recorded: true`, even without a confirmed owner alert
- **THEN** the CLI preserves that evidence and never adds a fallback alert
