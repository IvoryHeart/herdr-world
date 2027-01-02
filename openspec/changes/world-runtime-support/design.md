# Runtime contract design

## Context

See [proposal](proposal.md) for scope. The baseline is extended by issue #2045 with an opt-in tmux Read provider. Current `RuntimeReader` in `server/src/adapters/runtime-ports.ts` demands
four lists: workspaces, tabs, terminals and agents. `readRuntimeSnapshot` requires
the first three and tolerates agent-list failure. The registry in
`server/src/world/runtime-registry.ts` takes two managers; controls resolve through
their own managers. The [audit](migration-audit.md) records every architecture
debt group against current code, including assumptions without a literal name.

Current `shared/agentStatus.ts` publishes five wire states, maps `error` to
`blocked`, and treats a stale host as unknown. Per the owner decision on #2045, Herdr/core retain this mapping unchanged and tmux keeps its distinct reported error only inside its adapter. The seven-word target below remains a
future coordinated change to publication and every consumer; it is not a claim
that error/away or level badges already exist. The older world-adapters purpose's
"only runtime" wording is historical; these active requirements extend runtime
adapters to multiple sources. Current spec files are not rewritten in this PR.

## Goals / Non-Goals

Make admission, authority and user-visible support explicit before provider work.
Keep one service-derived World object and source ownership across every view.
Do not implement providers, refactor product code, add stored data, certify a
runtime release, or change runtime installation policy in this design PR.

## Decisions

### Desk-first observation at the aggregate seam

Extend the reader/normalised snapshot contract with independent desk records,
optional room references, occupant bindings and optional resources. A terminal
resource refers to the native terminal; a conversation resource carries the exact
namespaced source ID; a host-folder resource carries verified host reach. Neither
a tab nor a terminal is an agent identity. Occupant replacement retires controls
even when a desk and conversation continue; a run ID qualifies activity/question
controls without replacing the stable desk ID.

Keep existing terminal topology as an actual resource projection for Herdr/core,
not the required superclass of all desks. Do not have LangGraph implement empty
or invented workspaces/tabs/panes merely to satisfy `RuntimeReader`. A provider's
bounded desk enumeration feeds the service derivation; `world.snapshot` publishes
one normalised set under one revision. Every browser view and the CLI consumes
it. This seam and all necessary terminal assumptions change together with the
first new provider, even if that provider is terminal-shaped. This avoids leaving
the terminal-free contract as an unenforceable promise for a later provider.

### Abilities are the authority input

The bands below group independent abilities; they are not four permission bits.
Publish the runtime's available bands and highest band, plus exact abilities and
reasons. A desk publishes its narrowed set. Missing lower-band abilities remain
explicit even when a higher-band ability exists. Watch's eight needs are mandatory;
a single Read resource suffices for Read. A screen does not imply a transcript,
typing does not imply semantic message delivery, and resize does not imply move.

| Band | Individual abilities | Acceptance evidence |
| --- | --- | --- |
| Watch | bounded desks, identity, occupant, state, update policy, label | All eight Watch needs; Town/Board/Desk plus connections/CLI parity |
| Read | screen read/watch; conversation read | Bounded content, source provenance, current owner, no unwanted attachment side effects |
| Talk | message send; exact-question answer; interrupt | Exact recipient/question and run; source refusal, consumption evidence if present |
| Drive | agent start; agent stop; live type; resize; optional move; optional rename | Native dispatch/size ownership; generation/occupant fence; completion and uncertainty |

Runtime kind is descriptive. Effective abilities are the intersection of provider,
desk/resource, occupant and current authority; stale sources admit no effects.
Host Files/Git reach is a separate qualification. Existing Herdr app document
ownership, terminal seats, native labels and size rules stay in their provider;
capability flags never transfer that ownership to World or a browser.

### One status translation, with evidence

This is the single source-to-World state table. Names below are examples in
provider evidence, never a harness allowlist in the runtime contract. Sources:
[OSC 7501](https://www.superlogical.com/rex/docs/build/program-status.md),
[Herdr Socket API](https://herdr.dev/tui/docs/socket-api/#agent-state-reporting),
[core status](https://github.com/herdrdev/herdr-core/blob/master/schema/README.md#status),
[Codex App Server](https://developers.openai.com/codex/app-server/),
[Pi RPC commands](https://github.com/badlogic/pi-mono/blob/main/packages/coding-agent/docs/rpc-commands.md),
[Pi events](https://github.com/badlogic/pi-mono/blob/main/packages/coding-agent/docs/json.md),
[Pi dialogs](https://github.com/badlogic/pi-mono/blob/main/packages/coding-agent/docs/rpc-extension-ui.md),
[LangGraph threads](https://docs.langchain.com/langsmith/use-threads) and
[interrupts](https://docs.langchain.com/langsmith/add-human-in-the-loop).

| Source | working | needs you | done | idle | error | away | unknown |
| --- | --- | --- | --- | --- | --- | --- | --- |
| OSC 7501 (including core/Rex reports) | `working` | `blocked`, including permission/question/auth kinds | `done`, within protocol lifetime | `idle` (also reported on cancellation) | `error` | No such report | Missing/unrecognised/cleared record; no remaining signal |
| Herdr native semantic state | `working` | `blocked` | `done` when supplied | `idle` | Only an explicit native failure; no documented separate value confirmed | No documented value confirmed | `unknown`, no report, unsupported value |
| Codex hosted app-server | `active` without a waiting flag; turn `inProgress` | `active` with `waitingOnApproval`/`waitingOnUserInput`, bound to the exact request | `turn/completed` with `completed`, retained until reviewed/new work | `idle`, or explicitly `interrupted` turn without open request/result | `systemError`, or turn `failed` | `notLoaded` on a reachable server for a resumable thread | No current status, new unsupported flag/value |
| Pi hosted RPC session | `agent_start`; `isStreaming`/`isCompacting`; declared queued/retry work | Open blocking `extension_ui_request` dialog, matched by ID | Successful final response plus `agent_settled` with no automatic work, until reviewed/new work | Settled abort; quiescent `get_state` with no completion/open dialog/queued work | Structured final assistant failure once settled, not a transient retry | Only host-reported unloaded resumable session; no RPC away value confirmed | Missing host state; `agent_end` alone does not prove settlement |
| LangGraph Server | Thread `busy`, current run pending/running | `interrupted`; an exact open interrupt/question enters Needs you | Successful current run result not yet reviewed | `idle` without an unreviewed result | Thread/run `error` or run timeout | Only explicit unloaded resumable evidence; no documented thread away value | Missing/inaccessible state or unsupported status |
| tmux without an admitted reporter | No signal | No signal | No signal | No signal | No signal | No signal | Always; screen, `pane_current_command`, output activity and pane exit are not agent status |

Selection rules: first apply connection freshness (stale is unknown); then use
the current occupant's native authoritative status. If none exists, use admitted
OSC 7501; structured harness lifecycle can supply otherwise missing state. A
verified exact open question contributes attention and the Needs you entry; it
does not rewrite a conflicting native state. Publish provenance and the question
separately, never flatten contradictory evidence by arrival time. Completion and
review retain World's existing finished-result ownership; an idle source alone
does not invent a successful result. Error is a failed/stopped activity, not an
invented question; away is positively known resumable inactivity, not disconnection.

OSC 7501 replaces a record whole, uses native record clearing and process/prompt
lifetimes, and bounds encoded/decoded fields and record count. `done`/`error`
survive process exit/prompt; `working`/`blocked` do not. Root and child records can
coexist; a provider must bind a record to the current occupant before admitting
it. Record IDs are not conversation IDs. Display-only messages cannot authorise
answers. No screen heuristics, terminal title parsing or another private status
protocol is introduced. tmux status capture/OSC transport remains unconfirmed;
unknown is a valid initial state until an explicit reporter path is proven.

### Exact conversation matching and nested terminals

Compare opaque conversation IDs exactly, qualified by the identity authority
(registry harness/source namespace and source instance where IDs are local).
Equal-looking IDs from unrelated namespaces are not equal. Do not trim, fold
case, match prefixes, use folder/title/PID, or fingerprint transcript text. Exact
equality is necessary; conflicting ownership evidence is still unresolved. The
source that owns the actual agent process wins terminal desk ownership. A
harness server enriches that desk; it never supplies a hidden failover send route.

For tmux inside Herdr, Herdr owns its outer plain terminal; tmux owns the inner
agent desk. Publish a link and suppress duplicate agent/attention counts only
after exact evidence. The link is informational: opening the outer terminal
keeps Herdr's own plain-terminal authority, Files and Changes. An open question
asked through Herdr stays on its original qualified Herdr seat and retains its
existing answer path; only duplicate inner blocked attention is suppressed.
Neither a link nor tmux disconnection revokes that outer authority. Multiple windows onto one native terminal are placements,
not conversations. A LangGraph thread is the desk and its run is current work;
an assistant/configuration is part of occupant identity, not a fake process.

### Controls and receipts

Use World command/effect admission, retaining service incarnation, immutable
connection ID, generation, native desk and expected occupant. Creation names an
explicit intent/parent/vacant target until the source returns a native desk. Each
provider declares native completion evidence; the service checks after every
asynchronous preparation and immediately before each dispatch/batch. Source-side
conditional targeting is preferred; if the provider cannot avoid an occupant
race, it withholds that control ability instead of claiming safe delivery.

`done` means the declared operation condition has evidence, not that the agent's
task finished. `refused` means authoritative evidence of no effect, including
refusal before dispatch, with a reason.
`uncertain` means dispatch might have happened; no World retry, even for a keyed
or nominally repeatable source method. Read-only reconciliation may resolve it.
A deliberately new user intent is distinct. A socket write, accepted/queued
message, committed conversation item and agent-read receipt remain separate.
Only exact source evidence can upgrade each fact. Resize follows native seat
ownership; close/kill names its exact scope; move/rename remain optional.

### Connection and rooms

Keep saved immutable IDs and host/generation fences. A provider probes existing
endpoints only; vendor CLIs that autostart cannot be used as-is for discovery.
Rex SSH and core CLI docs describe automatic startup, so a future provider must
prove an existing-only path; documented connectivity is not proof of safe World
connection. SSH policy stays in OpenSSH; browser traffic stays on World's origin.

Runtime-owned rooms remain at the runtime. For core, the shared `herdr-app`
document owns app rooms; World's existing folder fallback is separate. Runtimes
without rooms use World placement through its current stores/write path, with a
separate storage mandate if implementation needs a new store. No data schema is
proposed here. A desk without host-folder reach has no Files tab or Git controls.

## Risks / Trade-offs

- Public APIs drift → [evidence](runtime-evidence.md) records inspection date,
  source links and unknowns; verify the selected release during provider work.
- A level can overpromise → always publish individual present/missing abilities
  and desk-specific refusals alongside the headline.
- Nested sources can duplicate or misdirect → exact-ID and process-owner evidence,
  unresolved conflicts fail closed, conformance includes both nesting directions.
- First-provider refactor touches many surfaces → use the grouped audit and
  [acceptance map](conformance.md); keep existing two-runtime cases as regressions.

## Migration Plan

This PR ships documents only and remains an active delta. Implement tmux first
while Rex's licence question is open; Rex resumes priority only after the owner
answers it, with no Rex code beforehand. Harness-hosted sessions follow; LangGraph
waits for a real connectable server. Generalise the audited seams in the same PR
as the first new provider, neither a preliminary refactor nor deferred debt.
Roll back that provider and its coordinated consumers together if needed; preserve
the two existing runtime contracts. No migration or runtime launch occurs here.

Verification impact is prospective: identity, observation and effects need model
consumer extensions at implementation. [Conformance](conformance.md) names models,
new cases and CI boundaries; this design does not claim they already pass for a
third provider. Independent review and full implementation CI remain mandatory.


## tmux implementation (#2045)

`shared/runtimeAbilities.ts` registers descriptive kinds and individual abilities.
`worldRuntimeRegistry` takes a provider list; its old two-argument form is a
compatibility shim for existing consumers. Duplicate connection owners refuse.
`connections.profile-providers` owns profile/factory routing; the existing TUI and
core catalogue fields remain compatibility projections of `runtime_connections`.
A discovery-only tmux provider adds no installation choice and defaults enabled off.

`tmux/runtime.ts` uses tmux -N, one active bounded native command with a bounded
queue, 2048 panes and 2 MiB responses. Server PID/start time/socket qualify its
incarnation. A bounded ps observation identifies each tty's foreground group
leader and start time separately from the pane's shell PID. Unverified foregrounds
keep Watch with no screen resource. Native control mode is read-only/ignore-size/
no-output; a two-second injected schedule repairs missed events or supplies fallback.
Capture uses capture-pane -p, no terminal viewer, and rechecks the occupant after
reading. No runtime lifecycle or write command is exposed.

Process-bound harness records use World's existing identity readers without
advertising Chat. A nested link needs an exact namespaced conversation, same host,
one strong inner process owner, and an outer foreground tmux client PID listed by
that server. Otherwise it remains unmerged. World publishes the link and removes
the outer agent/attention count once; views never infer it. The outer plain
terminal keeps its own Herdr controls and open target; the link grants no tmux
controls. Questions stay on their original qualified seat, suppressing duplicate
inner blocked attention without changing their answer route.

The native version exercised locally is tmux 3.4 on Linux. It has no admitted
pane_program_state report, so live status is unknown. Structured format fixtures
exercise OSC mappings; newer native versions, macOS and a real SSH transport are
not claimed tested by that evidence. Full verification and independent review
remain the implementation PR's CI/review gate.
