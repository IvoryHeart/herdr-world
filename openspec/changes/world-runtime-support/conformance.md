# Provider acceptance and verification plan

This is required future evidence, not new executable tests in this design PR.
Public API documentation cannot establish control races or process lifetime.
Every advertised ability needs real provider conformance as well as a model.

## Existing models and consumers to retain or extend

| Boundary | Existing evidence anchor | New-provider obligation |
| --- | --- | --- |
| Connection lifetime, restart, retired completion, drain | `quint/runtime-leases.qnt`, `quint/runtime-control.qnt`, `quint/runtime-drain.qnt`; `verification/coverage/Q01.json`–`Q04.json`; `server/src/connections/{manager,profile-service,runtime-observation}.test.ts` | Replay the new manager's replacement/disconnect/shutdown paths; late read/start cannot restore retired authority. Prove discovery never starts a server. |
| Bounded aggregate, partial listings, events and observation epoch | `quint/observation-base.qnt`; `verification/coverage/Q10.json`, `Q11.json`; `server/src/world/{snapshot,host-read,host-watch}.test.ts` | New source shares fair bounds, explicit completeness, stale authority and event-gap/poll repair; no provider stalls healthy siblings. |
| One publication and command settlement | `quint/world-write-path.qnt`, `quint/world-write-path.test.ts`; `verification/coverage/world-write-path.json`; `server/src/world/world-cross-view.test.ts` | Replay optional desk resources, level/abilities, seven states, pending command and post-ACK read fence across every surface, browser replica and CLI. |
| Conversation/occupant identity and durable binding | `quint/agent-identity.qnt`, `quint/binding-resolution.qnt`; `verification/coverage/agent-identity.json`, `Q45.json`; `server/src/world/{binding-resolution,binding-consumers}.test.ts` | Explore exact-ID merge, namespace collision, conflicting owners, nested terminal and occupant/ID reuse across restart. Preserve unconfirmed/ended captures; no heuristic reattachment. |
| Effects, uncertain send and recovery | `quint/effect-recovery.qnt`, `quint/effect-recovery.test.ts`; `verification/coverage/Q49.json`; `server/src/world/effect-restart.test.ts` | Real send, exact-answer, interrupt and typing dispatch cases cover pre-send swap, accepted-but-lost reply and read-only reconciliation. An uncertain runtime control is never replayed. |
| Core ordering and shared app state regression | `quint/herdr-core-runtime.qnt`, `quint/herdr-core-seen.qnt`; `verification/coverage/Q52.json`, `Q53.json`; core consumer suites | Retain these for core, including mirror, shared app document, seen/pin and size/seat ownership. They do not certify another provider. Add that provider's own ordered mirror model if needed. |
| Optional move and UI preparation | `quint/agent-move.qnt`, `quint/browser-preparation.qnt`, `quint/space-admission.qnt`; `verification/coverage/Q57.json`, `Q20.json` | Only advertised move/creation abilities require these consumers; same connection/generation checks through preparation. Absence is a tested refusal. |

The identity merge and ability narrowing introduce independently completing
sources and an authority boundary. Extend the relevant identity/write-path model
and map its actual new consumers in the implementation PR; use exhaustive finite
schedules only with an explicit bounded coverage argument. Do not label an old
Herdr/core model pass as new-provider acceptance. No model or coverage owner is
changed by this documentation PR.

## Shared conformance matrix

Register each new fixture with `adapterConformance` in
`server/src/adapters/testing/conformance.ts` through
`server/src/adapters/conformance.test.ts`; retain both Herdr and Synthetic.
Extend `server/src/adapters/runtime-consumers.test.ts` and actual provider tests.
The suite already covers instance-qualified native IDs, complete versus partial
listings, reset/reuse, event repair, limits, retired owners and disabled sources.
The following admission cases extend it and its real consumers:

| Level or boundary | Required positive and negative cases |
| --- | --- |
| Watch | All eight needs present; runtime version unknown explicit; same native ID on two instances; ID reuse after restart; occupant replaced at stable desk; bounded bytes/rows/concurrency; truncation and partial page never end missing desks; duplicate/missing/reordered events repair; fake-clock polling/backoff/cancellation; disabled provider makes no calls; unknown harness visible. |
| State | Table-driven seven-word mappings from the design, OSC clear/record lifetime, unrecognised states/flags, native versus supplemental conflicts, transient retry versus settled failure, explicit away versus stale unknown. No screen/title/silence-derived state. |
| Read | Screen-only, conversation-only and both; bounded history; no fake terminal; unavailable folder omits Files/Git; rejected stale read cannot publish; attaching a reader respects native size/ownership. |
| Talk | Send accepted/queued/consumed distinct; exactly one question/run revision; withdrawn/replaced question refuses; interrupt targets exact current work; no terminal-key approximation of a semantic answer without proven recipient safety. |
| Drive | Start with explicit creation/vacant binding; stop exact scope; every input batch re-fenced; provider size/seat rules; optional move/rename refused if absent; swapped occupant between preparation and dispatch; lost reply uncertain with zero retries/failover. |
| Coalescing | Exact matching conversation once across terminal and harness; equal IDs from unrelated namespaces separate; near-match IDs never merge; tmux inside Herdr and inverse nesting; conflicting process ownership unresolved; outer terminal remains linked/plain, not an extra agent. |
| Terminal-free paper test | LangGraph thread is desk, run is activity, assistant binding is occupant; no workspace/tab/PTY/cwd invented; question appears once in Needs you; screen/resize/type/Files absent with reasons. |
| One World | Connections, CLI, Town, Board, Desk, Chat, Needs you and Herdr app boundary agree on published identity, status, name, room, level/abilities and stale reasons. No browser storage or view-derived facts. |
| Native transport | Isolated named/runtime state, OS-selected loopback ports, scratch harness configs; existing-only local and supported SSH paths; missing endpoint never starts/installs; disconnect leaves server/agents alive; no secret/private endpoint in output. |

Native runtime and platform checks remain necessary: model state exploration does
not establish a vendor CLI's autostart behaviour, process ownership, SSH framing,
filesystem identity, live size rules or message delivery semantics. Use reserved
synthetic data; never run against the owner's runtime. Rex tests/code remain
blocked on the licence decision; LangGraph native conformance waits for a real
server, so its paper result cannot advertise shipped support.

Local implementation checks stay focused: changed model cases and affected unit/
browser/provider tests, quick type/static checks. Any changed contract owner,
model or adapter requires the full verification gate in PR CI and independent
review, with new consumer mappings delivered in the same PR. Do not run the full
gate locally for this design. Acceptance here is strict OpenSpec validation,
feature-map/doc checks and the crew's required static delivery checks.
