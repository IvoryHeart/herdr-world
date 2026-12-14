## One World command surface

The CLI parses arguments and renders responses. World owns caller verification,
target resolution, capabilities, project placement, launch admission and
history. Browser launch and CLI launch use the same World command and
launcher, including the profile and readiness owners. Adapters translate
typed operations into native calls. The runtime remains the source of status,
screen text and native lifecycle. Town, Desk and Board consume the same World
identity, placement and parent relation.

## Proposed command shape

All examples use synthetic identities. Each command has `--help` and an
explicit `--json` format using the World response envelope. Human list output
shows names, location, state and the copyable canonical URI as the default
target. JSON returns the same URI in `uri` for scripting. Successful plain
screen reads print only screen text, including through a pipe.

| Command | Arguments | Outcome |
| --- | --- | --- |
| `runtime ls` | `[--connection ID]` | Group connections by host. Include ID, generation, kind, version, availability, per-verb capabilities and reasons. A native manual pointer is optional reference material. |
| `agent ls` | `[--connection ID]` | Bounded current census. Each row includes URI, name, home, project when known, location, runtime status and actionability. Mark cached observations stale and identify missing or incomplete connections. |
| `agent read` | `TARGET [--lines N]` | Visible screen, optionally last 1–10000 lines. Native history reads that can inject input are excluded. |
| `agent send` | `TARGET TEXT` | One direct send with visible, escaped sender attribution. Success records runtime acceptance, never recipient comprehension or task completion. |
| `agent wait` | `TARGET [--until settled\|ready\|idle\|done\|output TEXT] [--timeout S]` | Default settled (idle, done, blocked or error if reported), positive runtime-backed readiness for the bound launch, exact native idle/done, or literal newly observed output. Return matched state or condition. Default 180s, positive fractions through 86400s, timeout exit 5. |
| `agent start` | `--room ROOM [--cwd DIR]` or `--connection ID (--project PROJECT \| --cwd DIR)`, then `[--name NAME] [--reason REASON] (HARNESS \| --profile PROFILE) TASK` | Return the child URI after confirmed launch without waiting for its first turn. |

A room from World discovery selects its exact connection, with an optional
directory on that connection. Connection mode takes exactly one project
location or target-side directory and uses the shared launcher's placement
rules. Resolve the project using #1647's git identity and location rules.
Reject an ambiguous project or a conflicting room/connection before dispatch.
The task travels as harness launch arguments. World discovers which published
harnesses support that operation on the selected runtime. Reuse Claude and
Codex support from #1507 and refuse unsupported combinations before creating a
desk. A TUI prompt-readiness failure can leave a shell for inspection. A
profile uses the same stored settings, host-local readiness and supported
skill/MCP attachment as the browser launcher.

Example workflow:

```sh
herdr-world runtime ls --json
herdr-world agent ls --connection example-core
herdr-world agent read agent://w-example1.world.internal/a-helper --lines 30
herdr-world agent send agent://w-example1.world.internal/a-helper 'Summarize the test results.'
herdr-world agent wait agent://w-example1.world.internal/a-helper --until settled
herdr-world agent start --connection example-core --project example-project codex 'Review the tests and report back.'
```

## Identity, authority and failure

- Resolve #1647's `agent://w-<id>.world.internal/a-<id>` using the World
  identity record and current binding. Home is the World that launched or
  adopted the agent. An authorized move can change placement while preserving
  the URI. An admitted operation stays on its original occupant and route.
  The URI is an identifier, and World resolves it internally without DNS.
- Accept an explicit agent ID, a unique exact name or bare native address,
  and #1389's percent-encoded `CONNECTION/ADDRESS` as conveniences. Match
  bare names and addresses across actionable connections, deduplicate by
  URI, and refuse ambiguity with canonical candidates. Incomplete coverage
  makes shorthand resolution unavailable. Explicit qualified addressing
  never falls back. Preserve #1647's one-release legacy Pod read and unique
  rewrite-on-save policy in the Pod owner.
- Lists follow the existing `cli:ls` visibility policy. Read, wait, send
  and start require a verified caller or the owner's authorized World
  surface. Any verified agent may send or start subject to route and target
  admission. The Town master flag gives zero extra authority. Across hosts
  apply #1647's destination opt-in and native-parent reach rules. The launch
  key verifies only the specific remote report route, and grants no
  general-purpose CLI access from that host.
- Capture the immutable connection ID, runtime generation and, where
  applicable, the bound relay ID/generation, machine identity and occupant.
  Check authority and fences before dispatch and when publishing results.
  A disconnected, retired or replaced route is non-actionable. A late
  write reply after possible effect is uncertain. Expose stable JSON reason
  codes and useful text for ambiguity, incomplete inventory, unknown target,
  unverified or denied caller, stale/unlinked route, unsupported verb,
  blocked/self target, timeout and uncertain effect.
- Use native event waits with a bounded deadline and release subscriptions
  on match, timeout, disconnect or retirement. Output waits require a
  reliable post-admission output boundary or report unsupported. Readiness
  uses the shared launcher's positive evidence for the bound launch. A runtime
  without reliable readiness evidence reports unsupported. Confirmed launch
  returns the child URI immediately so the caller can wait separately.
- Send refuses blocked and self targets. Send/start record actor, target,
  route and attempt/outcome in World history before a possible effect,
  following #1647's launch provenance and existing payload rules. No
  queue or automatic retry. Inspect the screen or history after uncertainty.
  Reconcile a lost linked launch reply only by its unique launch label.

## Linked herdr-core and reporting

Use #1647's capability-gated core machine line and its tested-range warning.
Direct observation can supply a census where available. A linked launch's
steering and waits use its recorded route regardless of direct visibility.
Owner-started linked agents use World's line terminal as native parent and
survive it. Agent-started children use the verified calling terminal as
native parent and end with it by default. Refuse where that relationship
cannot be established. Worlds do not forward caller-supplied native methods,
machine addresses, shell commands or arguments to internal helpers.

World-side discovery and steering need only the runtime on the target host.
The optional installed World executable enables #1647's remote ask/result
line. It uses the fixed line commands, launch-scoped signatures, process
ancestry, in-memory hold and acknowledgement from that design. The launching
World records the report and answers through the waiting command or the
fenced typing path, including attachments. A report without acknowledgement
is unconfirmed. Remote host access stays within runtime APIs and those
fixed executable entry points. Agents install skills locally through the
normal harness flow on each host. World does not install on the remote host.

Proposed first-release scope keeps `line` and future `sync` internal.
Ask/result still address their launching World. General remote-originated control is outside this release. Full sync is
the separate #1647 follow-up.

## Verified parent reports over existing runtime reach

Use a typed World operation (`herdr-world agent report-parent TEXT`) for
an agent-started child. World derives the sole recipient from the recorded
launch and its verified native parent binding. The caller supplies no
recipient, runtime route or native arguments. A local child uses World's
existing local caller verification. A linked child submits a parent-report
entry through #1647's signed, sequence-fenced collect path. The launch key
authorizes that entry type on that route only. An owner-started child uses
`result` for World reporting.

After verifying the child and the exact parent binding, World records the
report once with the existing result/history owners and attempts one typed
delivery through the parent's recorded runtime lease and occupant/foreground
checks. Confirmed delivery means the parent runtime accepted the report.
If the receiver refuses or the reply is lost, the receipt distinguishes
recorded, refused and uncertain delivery. Duplicate collects return the
existing receipt, including a pending attempt after interruption. A report
aimed at a retired or replaced parent fails admission. The old native
child-to-parent fallback is withdrawn from the redesign and must be
reconciled in #1647 before implementation.

### (a) Verification without the World executable on the remote host

A bare `hc send` doorbell is feasible as a wake-up hint within hc's reverse
reach. #1647 observes that input to a plain program has no sender stamp, and
reverse reach identifies a machine's allowed destinations. World can invoke
`machine.exec` over its bound route, but the exec process's ancestry identifies
the collector. Child verification requires evidence from the reporting
process itself, such as the holder's OS-authenticated socket peer ancestry
plus a launch-signed payload. A screen read, launch label or claimed PID
cannot supply that evidence.

With hc alone, the current design therefore cannot accept a verified
report. Verification without the World binary is feasible in principle
if hc provides authenticated report submission bound to the sending
process and current terminal occupant, with payload integrity and replay
protection. Reassess if that capability exists. For the proposed release,
use the existing World holder and fixed collector executable with no
additional host scripts or service.

### (b) What can make the line unavailable

| Case | Effect and recovery |
| --- | --- |
| World executable absent or unusable remotely | The runtime link may be healthy, but a child cannot create a signed holder or World cannot collect it. Report unavailable. A local install on the remote host can restore capability for an otherwise valid route. |
| Line terminal gone | The route can still exist, but the child has no valid doorbell target. An already-running holder can keep a signed report during #1647's hold window. World may collect it through an existing #1647 trigger on the same valid route, or after the line owner restores and reopens reverse reach. Until an acknowledgement, report unconfirmed. |
| Relay generation changed, or linked machine identity changed | The captured route is retired. Refuse the in-flight operation and discard its late replies for admission purposes. Recovery requires a fresh verified binding through the route owner. An old attempt is never forwarded or replayed. |

### (c) Fail closed

Require the exact captured route, launch, signature, sequence and reporting
process ancestry before accepting a remote report. Verify the intended
parent's current binding and foreground before sending. A doorbell alone
creates no accepted report or parent delivery. If evidence is absent,
stale or contradictory, refuse and surface the reason. If dispatch may
have taken effect, record uncertainty and require inspection before a
fresh attempt.

### Can this be done without the runtime?

No. Under runtime-only host access, a remote report needs herdr-core both
to reach back toward World and to let World collect evidence on the bound
route. Removing the runtime would require a separate network path or
another host-access mechanism, outside this design. Removing the remote
World executable is a different question. The runtime can carry a
doorbell by itself, but today it cannot prove which agent submitted the
report.

## Town master guide and adjacent work

Teach a verified `whoami` seat check and the role's coordination routine:
census and read, prefer an existing idle agent, send once, delegate in the
right room or project, wait on events, and report with `result` and
`ask --owner-only`. Teach `task-summary` where the caller supports it.
Explain unknown status, incomplete census, blocked agents, absent line and
uncertain writes. Point to live capabilities and command help. Preserve the
existing workflow boundaries on owner desks, destructive actions, PR merges,
project rules, delegation and private material.

The scripted greeting and lessons in town-master-onboarding do not create
an agent seat. Agent-profiles and agent-university own saved profiles, host
readiness and attachment. This CLI consumes those services and leaves
profile editing to its own follow-up. Agent-runtime-move owns handoff and
relation rehome. URI resolution follows the resulting binding on a new
invocation. Usage-remote-runtime-read owns numeric usage through its own
bounded runtime reader. There is no shared shell or usage data source in
the agent CLI.

## Reuse and review order

| Source | Keep | Rework against current main |
| --- | --- | --- |
| #1389 | Runtime descriptors, typed list/screen ports, bounded screen output, lease checks and read schedules | Conflict resolution against current CLI/skill version. Replace canonical connection/address output with URI and expose partial inventory. |
| #1507 | Typed steering ports, occupant fences, single-attempt history, scheduler-driven waits, task argv and parent projection | Use the shared launcher and #1647 route/parent, project, profile and reason. Carry relevant tests and coverage forward; omit unrelated CI repairs already superseded or outside scope. |
| #1508 | Managed two-guide catalog, shared paths and opt-out, two-file preflight, Settings/CLI status and verified seat lookup | Rewrite guide examples against this contract and current harness registry. Preserve user-owned guides. |
| #1647 | Agent identity, linked routes, native parent, launch provenance, report line and compatibility checks | Reconcile section 14 and the public CLI examples to this contract. Keep sync separate. |

This redesign is stacked on #1647. Hold #1647 open until the redesign is
reviewed and the owner clears the hold. Stack follow-up PRs on #1647's branch
while it is open. After owner approval and hold release, land the reconciled
design contracts before implementation. The first implementation PR clubs
#1389 and #1507 with
the minimum #1647 identity, route and reporting work needed for end-to-end
local and linked use. Carry focused patches and tests from the old stack
and reconcile them with current main when the base lands. Second PR adapts #1508 and verifies the installer,
seat read and guide against the first PR's actual CLI. Keep the old stack
parked until the replacements are accepted. Review any size-driven split
with the owner rather than resurrecting the old stack.
