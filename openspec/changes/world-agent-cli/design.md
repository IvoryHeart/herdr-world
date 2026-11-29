## Context

RuntimeOperations already provides listAgents and readTerminal. Core's host runtime
adapts its mirror and fenced screen reader to these ports. World snapshots establish
connection actionability; the runtime registry retains immutable IDs and generations.

## Decisions

- One World agent service owns resolution and reads. The CLI only parses and renders;
  composition supplies exact runtime leases and declared agent capabilities.
- Canonical targets are percent-encoded CONNECTION/ADDRESS, using the native pane/address
  returned by listAgents. Bare native addresses require uniqueness across all actionable
  connections. A failed listing cannot establish uniqueness. Group agent:// names keep
  their existing semantics and are not accepted as screen addresses.
- Capture a lease matching the current snapshot generation, recheck before dispatch and
  after each await, and refuse retired replies. Never reacquire a replacement for a read.
- runtime ls reports host grouping, kind, version (null when unknown), state, actionability,
  supported verbs and optional native skill pointer. Core declares its implemented read
  capabilities; Herdr's adapter descriptor declares its commands.
- agent ls reads fresh lists through ports, returning only normalized identity/status
  fields rather than arbitrary native payloads. Unsupported or failed listings are explicit
  failures, never evidence that an address is unique.
- Screen reads use visible text, strip ANSI where supported and trim the last N lines.
  Core retains its screen-only native read: requesting history can inject scroll input.
  Successful agent read prints text even through a pipe; explicit --json keeps the usual
  World response envelope. --lines accepts integers 1 through 10000.
- Policy allows runtime ls and agent ls wherever cli:ls is allowed. agent read requires
  any verified local caller, including a verified caller on another connection. Send/wait/start likewise require any verified agent, never Town-master ownership.

## Verification assessment

Reads add no writer, durable intent, retry or recovery state. A connection can retire
while listing or reading: enumerate retirement at snapshot, list dispatch/completion,
read dispatch/completion and publication, including a same-address replacement. Existing
runtime lease and core occupant fences retain their ordering models. Direct finite
consumer schedules and the verb × actor policy matrix cover the new boundary without
a new Quint model. Update the coverage mappings and run the full verification gate.
Real TUI/core transport fidelity remains covered by existing port/host-runtime suites;
no live runtime or World server is needed for these focused checks.

## Write implementation (issue #1387)

- Keep resolution in World, with typed sendAgent/waitAgent/startAgent ports. The TUI
  provider translates agent.prompt, agent.wait, pane.wait_for_output, tab.create and
  agent.start; this path no longer needs a tui.call escape hatch. Core sends reuse
  the existing occupant-fenced native delivery helper. Its recipient is captured
  with the listing, never rebound after an intervening replacement.
- Send/start are opaque and non-queueable; wait is read and non-queueable. One native
  send/agent launch is attempted per invocation. An uncertain outcome never schedules
  a retry. Existing history records an attempt before the first possible effect and
  then its outcome; a crash can leave an explicitly pending outcome, not replay work.
- Sender text is prefixed with a JSON-escaped agent name and qualified sender target,
  marked display only. Blocked means read the target and ask the owner, without override.
- Start selects an unambiguous room through runtime ports. Tasks are launch arguments
  for Claude/Codex; other harnesses are refused before creating a desk. Core reuses
  launchCore with a strict task-at-launch path, exact requested name, optional cwd,
  dispatch authority recheck and no name-collision relaunch. Existing UI launch behavior
  retains its defaults. TUI creates an unfocused tab, waits natively for a shell prompt,
  then starts once with task argv. An unusual shell prompt may time out, retaining the
  created tab and advising inspection; it never retries or types task input into it.
- The groups delta explicitly permits verified World-start parent captures across connections, while manual Teams and native stamps remain on one connection.
- World records the verified parent in the existing Board spawn store, including across
  runtime connections. Views consume the same World relation; no view workaround, new
  table or document field is added. Parentage remains display data.
- Wait default idle maps to settled TUI idle/done/blocked and core idle/done/blocked/error;
  done is exact native done. TUI uses native state/output waits; core status uses its
  ordered event subscription, output uses typed terminal.wait. Timeouts default to 180s,
  accept positive fractions through 86400s and return exit 5. Every subscription cleans up.
  Core status wait deadlines use World's injected scheduler; fixture time drives timeout
  and cleanup without sleeping.

## Write verification assessment

The new writer can outlive its authority and native effects can become uncertain. The
consumer state is a single attempt with no retry transition, queue or second writer.
Exhaust all observable suspension boundaries (snapshot, lease capture, list dispatch and
reply, history admission, native dispatch and reply, parent stamp) for both connection
retirement and caller-authority revocation, and for send/start separately. Assert zero
writes before dispatch, at most one after it, no replacement acquisition or retired
success, and uncertain history after possible effect. Add lost-reply controls on both
verbs and real framed core send, blocked-recipient, replacement and launch consumers.

These finite schedules directly exhaust the added orchestration state. Existing lease,
core delivery and terminal creation models retain native ordering ownership, so adding
another Quint model would duplicate that state without new exploration. Q46 maps the
new consumer tests; run the complete unfiltered verification gate because existing
model-owned runtime/launch paths also change. Native wire tests and mocked TUI ports do
not establish real installed-harness readiness or native shell-prompt fidelity; no live
runtime or World server is used in this run.

## Delivery boundary

Issue #1386 delivered reads; #1387 completes send/wait/start in the same active delta.
Keep synchronization/archive task 2.5 pending until maintainer acceptance and the post-main
archive workflow. Current capability specs are not edited by this feature branch.
