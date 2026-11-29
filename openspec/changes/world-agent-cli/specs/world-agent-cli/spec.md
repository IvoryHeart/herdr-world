## ADDED Requirements

### Requirement: Runtime-neutral discovery

World SHALL expose `herdr-world runtime ls [--json]` through its authenticated local
CLI route. Per host, it SHALL report each connection's immutable ID, generation,
runtime kind, version or unknown, state, actionability and supported agent verbs
from declared runtime capabilities. It SHALL name a runtime's native skill command
when available as a documentation pointer, never as command forwarding.

#### Scenario: Mixed runtimes
- **WHEN** World observes Herdr TUI and herdr-core on local or SSH hosts
- **THEN** runtime ls names both connections, kinds, versions, states, actionability,
  supported verbs and the respective `herdr --skill` and `hc --skill` pointers

### Requirement: Runtime-neutral agent listing

World SHALL expose `herdr-world agent ls [--connection ID] [--json]`, listing the
agents on every selected actionable connection through its typed listAgents port.
Each row SHALL include a qualified target, connection ID, generation, native address
and observed status (unknown when absent). Unsupported or failed listings SHALL
report their reason; cached stale topology SHALL NOT become an actionable listing.

#### Scenario: Repeated addresses
- **WHEN** two connections each contain address t2
- **THEN** agent ls returns two distinct connection-qualified targets

#### Scenario: Explicit unavailable connection
- **WHEN** agent ls selects a disconnected or stale connection
- **THEN** World refuses it as not actionable without reading a sibling connection

### Requirement: Qualified targeting and refusal vocabulary

World SHALL resolve qualified or uniquely matching agent targets to one immutable connection ID and generation, retain that ownership through publication, and refuse ambiguity, unknown targets, unavailable connections and unsupported verbs without fallback.

#### Scenario: Qualified targeting and refusal vocabulary acceptance rules

- **WHEN** World handles this agent command
- **THEN** World SHALL accept percent-encoded `CONNECTION/ADDRESS` targets for agent commands.
  It SHALL accept a bare native address only when exactly one agent matches across
  all actionable connections. Resolution SHALL capture the selected immutable
  connection ID and runtime generation and retain them through dispatch and reply.
  World SHALL refuse ambiguous addresses with all matching qualified candidates,
  unknown targets as `unknown target`, stale or retired connections as `not actionable`,
  and undeclared verbs as `not supported by runtime kind X`. It SHALL never substitute
  another connection or publish a retired generation's reply.

#### Scenario: Ambiguous short address
- **WHEN** agent read t2 matches two actionable connections
- **THEN** World refuses as ambiguous and lists both qualified candidates without reading either screen

#### Scenario: Selected connection reconnects
- **WHEN** a selected connection changes generation while listing or reading
- **THEN** World refuses as not actionable and never returns replacement or retired screen text

#### Scenario: Unknown target
- **WHEN** the named address is absent from the selected current connection
- **THEN** World reports unknown target without trying another connection

#### Scenario: Unsupported runtime verb
- **WHEN** a runtime does not declare the requested agent verb
- **THEN** World reports not supported by runtime kind X before invoking that verb

### Requirement: Verified screen reads

World SHALL expose `herdr-world agent read TARGET [--lines N]` through the runtime's
typed readTerminal port. It SHALL return current screen text, optionally limited to
the last N lines (an integer from 1 through 10000), without requesting native scrollback
that changes the terminal. Default output SHALL be plain screen text even when piped;
explicit --json SHALL return the World envelope.

#### Scenario: Read core through World
- **WHEN** a verified caller reads a qualified core target
- **THEN** World prints that terminal's screen from its exact runtime port

#### Scenario: Sensitive text from an unverified caller
- **WHEN** an unverified caller requests agent read
- **THEN** World refuses before acquiring any target screen text

### Requirement: Agent command authority and integration guide

`cli:runtime ls` and `cli:agent ls` SHALL have the same actor policy as `cli:ls`.
`cli:agent read`, `cli:agent send`, `cli:agent wait` and `cli:agent start` SHALL allow any verified local agent and deny unverified callers.
The versioned World skill SHALL document these commands and targeting/refusal rules.
No command SHALL forward arbitrary native RPCs or execute a runtime's CLI.

#### Scenario: Verified agent on another connection
- **WHEN** a verified agent requests an actionable target on another World connection
- **THEN** screen-read policy permits it without Town-master authority

### Requirement: Verified direct sends

World SHALL let verified local agents send one visibly attributed plain-text message through a typed target. It SHALL record the caller and outcome in existing history, refuse blocked or own-pane targets, and report uncertain delivery without replay.

#### Scenario: Verified direct sends acceptance rules

- **WHEN** World handles this agent command
- **THEN** World SHALL expose typed `herdr-world agent send TARGET "TEXT"` to any verified
  agent. It SHALL attempt exactly one native delivery on the captured connection ID
  and generation, never automatic replay after uncertainty. Before dispatch it SHALL
  record the attempt with the caller as actor in existing World history, finishing
  that entry with the observed outcome when available. No message log, inbox or receipt
  store SHALL be introduced. The text SHALL include a visible JSON-escaped World agent
  marker naming its sender and qualified target as display data, never provenance or authority.
  Text SHALL remain plain input rather than a native command or arbitrary RPC forwarding.

  World SHALL refuse its caller's own pane as `own pane`, a runtime-reported permission
  or person wait as `blocked` with advice to read it and ask the owner, with no override
  flag, and stale/non-actionable or unsupported targets using the shared refusal vocabulary.
  A lost reply, retirement after possible dispatch or missing delivery confirmation
  SHALL be reported `uncertain`, exit 1, advising the caller to read before sending again.

#### Scenario: Verified non-master sends
- **WHEN** a verified agent sends to an idle qualified target on either runtime
- **THEN** one delivery shows the sending agent and history records that caller

#### Scenario: Permission prompt or own pane
- **WHEN** the target is blocked on a person or is the caller's own pane
- **THEN** no input is delivered; the refusal names blocked or own pane, and blocked advises reading and asking the owner

#### Scenario: Uncertain delivery
- **WHEN** a native write may have succeeded but its acknowledgement is lost
- **THEN** World reports uncertainty and never repeats the send, including after restart

### Requirement: Runtime-owned waiting

World SHALL let verified agents wait for a target through its native wait or ordered subscription, without polling. It SHALL preserve native status and literal-output semantics, release subscriptions on termination, and return timeout with exit 5.

#### Scenario: Runtime-owned waiting acceptance rules

- **WHEN** World handles this agent command
- **THEN** World SHALL expose typed `herdr-world agent wait TARGET [--until idle|done|output TEXT]
  [--timeout S]` to verified agents. Waiting SHALL use the runtime's own wait or ordered
  subscription, never polling. The default idle condition SHALL mean settled: TUI
  idle/done/blocked and core idle/done/blocked/error. Done SHALL match only native done.
  A blocked result SHALL NOT authorize an automatic answer. Output SHALL match literal
  text; core SHALL match new output and MAY terminate early for blocked/error/exit with
  an explicit reason instead of claiming an output match. The default timeout SHALL be
  180 seconds, accepting positive fractional seconds through 86400. Timeout SHALL return
  `timed_out: true` and exit 5 like ask --wait. Runtime subscriptions SHALL be released
  on completion, timeout or retirement. Unsupported waits SHALL be explicit.

#### Scenario: Target reconnects while waiting
- **WHEN** a wait's original generation retires
- **THEN** the wait refuses as not actionable, releases its subscription and never follows the replacement

#### Scenario: Settled state and timeout
- **WHEN** a working desk reports done before its wait deadline
- **THEN** the original wait returns that runtime-owned state without repeated reads
- **AND** a wait whose condition remains unmet returns timeout with exit 5

### Requirement: Verified interactive agent starts

World SHALL let verified agents launch an unfocused interactive child in a resolved room with the task supplied at launch. It SHALL record the verified caller-parent and outcome in existing World stores, print the qualified child target, and never automatically repeat an uncertain launch.

#### Scenario: Verified interactive agent starts acceptance rules

- **WHEN** World handles this agent command
- **THEN** World SHALL expose typed `herdr-world agent start --room ROOM [--name NAME] [--cwd DIR]
  HARNESS "TASK"` to verified agents. ROOM SHALL accept percent-encoded CONNECTION/ROOM_ID,
  or an unambiguous room ID/name across actionable connections, resolved through runtime
  ports. Start SHALL capture that connection ID and generation, run an interactive agent
  in the background without focus and deliver TASK as launch arguments, never print mode
  or a send to a booting terminal. Claude and Codex SHALL be supported; a harness without
  a supported launch-time task argument SHALL be refused before creating a desk. Names
  SHALL match `[a-z][a-z0-9_-]{0,31}` and cwd SHALL be absolute when given.

  World SHALL automatically record the verified caller's terminal as the child's parent
  in its existing shared spawn store, including across connections, so Town and Board
  share the relation. This SHALL grant no native parent, provenance or kill authority.
  Start SHALL print the child's qualified target even when piped (explicit --json keeps
  the envelope) and record its caller and outcome in World history. Each invocation SHALL
  attempt at most one agent launch. Uncertainty or interrupted bookkeeping SHALL exit 1,
  advise listing the room and never automatically relaunch.

#### Scenario: Cross-runtime child
- **WHEN** a verified agent starts Codex or Claude in a room on another connection
- **THEN** the task is its first message at launch, focus stays put, and Town and Board derive the same caller-parent relation

#### Scenario: Unverified or unsupported start
- **WHEN** an unverified caller requests a start, or the harness cannot accept a task at launch
- **THEN** World refuses before creating an agent

#### Scenario: Lost launch reply
- **WHEN** a launch may have succeeded but its reply is lost
- **THEN** the caller sees uncertainty and must list the room before deciding whether to start again

### Requirement: Typed direct-runtime boundaries and recovery

World SHALL classify agent send/start as non-queueable opaque writes and wait as a non-queueable read. Each runtime SHALL use typed ports and reject arbitrary native forwarding, routing and cross-connection substitution.

#### Scenario: Typed direct-runtime boundaries and recovery acceptance rules

- **WHEN** World handles this agent command
- **THEN** Agent send and start SHALL be non-queueable opaque verbs (not repeatable); wait SHALL
  be a non-queueable read. Herdr TUI operations SHALL pass through typed runtime ports,
  which MAY translate to native agent.prompt, agent.wait, pane.wait_for_output, tab.create
  and agent.start without exposing tui.call to the command service. Direct herdr-core
  operations SHALL use typed terminal.send, terminal.run and terminal.wait or its event
  subscription. They SHALL reject on/via, slash-qualified native addresses, machine.*,
  file.*, server.* and terminal.put rather than forwarding arbitrary parameters or verbs.

#### Scenario: Forbidden native forwarding
- **WHEN** an agent command includes on, via, raw native verbs or extra forwarding parameters
- **THEN** typed admission refuses before native mutation and never falls back to another connection
