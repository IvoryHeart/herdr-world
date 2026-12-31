# World CLI agent operation design

## Context

See [the proposal](proposal.md) for the owner principle and scope. The current
checkout already publishes names, status, appearance, placement and authority
as World facts. Its World CLI has no `agent` command family, and the World
skill's Town master section currently directs agents to native runtime CLIs.

PR #1389 supplies typed discovery/read ports and qualified target resolution;
PR #1507 builds steering on it; PR #1508 installs a Town master skill. They
are unmerged prerequisites, not implementation present in this checkout.
Issue #1970 owns the CLI Bin lifecycle work. Refresh these contracts and their
implementations in the owner's requested order before adding dependent code.

## Decisions

### One query path, with actions on each thing

The executable remains `herdr-world`; the owner's `world` examples describe
its grammar, not a second executable or a required runtime selection.
The canonical read path is `herdr-world get` over the published World object:

| Intent | Command |
| --- | --- |
| List agents | `herdr-world get agents` |
| Inspect one agent and its questions | `herdr-world get agent builder` |
| List an agent's retained questions | `herdr-world get questions --agent builder` |
| Read one question and its saved answer | `herdr-world get question q-example` |
| Send, wait, start, move, rename, close | `herdr-world agent <action> ...` |
| Soft-remove or restore an agent | `herdr-world agent rm TARGET`, `agent restore TARGET` |
| Answer a question | `herdr-world question answer q-example TEXT` |

Each thing has the actions it affords. The shared vocabulary is `ls`, `show`,
`rm`, `restore` where applicable; `agent ls` and `agent show TARGET` are query
conveniences backed by `get`, not independent readers. More actions on one
thing do not require inventing equivalent actions on another. `room rm` targets
a room and never acts as an agent removal command. `agent close` remains an
explicit World lifecycle action; it is not an alias for soft removal.

The query service selects published collections, entities and their facts;
it does not evaluate caller code or expose stores or arbitrary runtime RPCs.
The whole World object is readable through this path within existing authority
and bounds, including agents, rooms, tabs, runtimes and questions. Query
output carries its publication revision and qualified identities. Noun-specific
read conveniences and the CLI renderer consume that same result. Adding a
published fact must not require a separate read command or view derivation.

Live screen/output reads use the same query entry point's agent-output
selection, backed by a typed read port; streamed bytes are not persisted as
another topology model. `agent wait` awaits a declared state/output condition
through the service, with injected deadlines and cancellation. Historical or
cached snapshot facts remain readable with their published freshness when a
runtime is offline; live reads and actions require current qualified authority.

Questions live in World's existing asks store, not inside a runtime. Publish
retained question records and their asker association on World so `get question`,
`get questions --agent` and the question references on `get agent` agree.
Keep the saved asker identity after move or soft removal; never join a question
to a reused native address. An unplaced question remains independently readable.
This is not limited to the open questions in `needs_you`. No retention policy
or storage schema is added by this design. `question answer` reuses the existing
answer authority, self-answer guards and delivery path through World commands;
ordinary queries do not acknowledge an answer or settle delivery.

The pending prerequisite PRs' proposed `agent read`, `agent bin` and
`agent unbin` spellings are superseded by the query path and `rm`/`restore`.
Refresh their help, skills and tests together, rather than publishing competing
grammars. Existing released commands keep their current compatibility; this
change does not remove `ask`, `ask get` or `ask ls`.

### One resolver and one World command path

Resolve a CLI target on the service from the published snapshot. Keep its
connection ID, generation and entity identity through asynchronous admission,
queueing and dispatch. A short native address is only a convenience when
unambiguous; qualified output lets callers retain the actual selection.
Do not resolve it again against a newer generation to make a request succeed.

Use the published `name`, `status` through `publishedStatus`, `facts` and
`appearance`; add any missing common fact on the service. Lists consume the
snapshot through the common query path. Screen reads and waits use typed,
qualified read ports because their streamed content is not a second topology
model. Reads do not invent mutations
or populate a separate CLI state store.

Mutations enter `world.command` and reuse its existing lifecycle commands,
including launch and action composition, rather than dispatch native effects
from CLI handlers. Extend that boundary where needed; native forwarding from
earlier PRs is not grandfathered in. Keep accepted-command caller attribution
and attempt/outcome in the existing ledger. Do not add an inbox, receipt store
or automatic replay of uncertain opaque effects. The existing epoch fence
determines which runtime observation can publish a changed fact.

### Per-runtime translation, registry-driven harness support

The service-owned operation contract sits above each runtime's adapter.
Herdr TUI and herdr-core each own their typed native translation. Unsupported
verbs refuse before an effect; the shared CLI does not switch on runtime names
or accept native CLI/RPC passthrough. A later runtime registers another adapter.
Harness-specific launch/read behavior belongs in its adapter or the existing
harness registry, with reasons for unavailable support.

### Reuse Bin and retirement ownership

`agent rm` and `agent restore` use the browser Bin's World lifecycle. Preserve
agent identity, resident membership and published transitions for Town's existing bus
journey, Board and Desk. Do not emulate retirement by closing native tabs.
Batch remove requests report each agent's outcome independently; retain self and
open-question guards with #1970's explicit force override. Close reuses World's
existing close lifecycle and history, without silently substituting a raw
runtime kill. No new persistence is needed; any newly persisted fact would need
its existing owner's approval and a storage catalog entry in the implementing PR.

### Versioned skills and tested discovery

Keep one generated World skill body for `--skill` and installed integrations.
Change the installed description as well as its body and bump its managed
version. Teach World first for all supported harnesses, using their existing
installation/unsupported behavior. Top-level help points to both the installed
skill and `--skill` without making a service request. The Town master skill
comes from the refreshed #1508 implementation, keeping role assignment and
command authority unchanged.

The managed skill description says: "Operate agents, panes, tabs, rooms and
runtimes through World: query facts and questions; send, wait, start, move,
rename, remove, restore and close agents. Prefer herdr-world over runtime CLIs."
Its opening says: "The World CLI is all an agent needs to know to operate an
agentic world. Use herdr-world get to read World, and each thing's verbs to act."
Examples teach `agent rm`/`agent restore`, and explain the existing answer
authority before showing `question answer`.

### Coverage tied to actual guide content

Inventory operations from the checked-in Town master and FirstMate guidance,
including executable examples and prose instructions. Keep a public operation
reference for any FirstMate guidance whose full source is owner-only; never
copy private runbooks into the repository. The public reference must enumerate
its agent operations, not only point to an inaccessible file.

Compare the guide inventory to actual CLI parsing and service handlers, and
reject runtime CLI use without an operation-specific gap issue and reason.
Negative fixtures prove the check catches a new native close, an uncovered
guide operation and a missing World handler. An allowlist of runtime command
names or a test that only checks its own manifest cannot establish coverage.

## Verification

- Extend focused CLI parsing/admission tests across the full verb list and
  relevant actor policies. Test duplicate native IDs, stale generations,
  offline cached targets and unsupported operations without runtime effects.
- Exercise both runtime adapters with synthetic ports, including retirement
  during reads/waits, launch support, no cross-connection fallback and uncertain
  writes without replay. Drive deadlines through injected clock/scheduler seams.
- Extend `server/src/world/world-cross-view.test.ts` by invoking the actual CLI
  path and comparing Town, Board, Desk and CLI projections of one revision.
  Cover rename and rm/restore, accepted history and an older read after an ack.
- Verify `get` and thing `ls`/`show` select identical facts and revisions;
  questions agree independently and through their asker after move/removal,
  and querying an answer does not acknowledge its delivery. Keep existing
  answer-authority and self-answer negative controls.
- Test skill frontmatter, managed versions and CLI help with no service, across
  the supported harness registry and shared-folder cases.
- Run guide-coverage positive and negative controls. Keep unfinished acceptance
  explicit; creating this plan does not establish any runtime behavior.
- Reconcile changed verification owners and consumer mappings in implementing
  PRs. Existing command/epoch and retirement models own ordering; extend their
  cases if new states are introduced. PR CI runs full verification for changed
  adapters, models or coverage owners; locally run only affected model cases.

## Delivery sequence and constraints

1. Deliver this OpenSpec change before implementation refreshes.
2. Refresh #1389, #1507 and #1508 against it, preserving a single CLI contract
   and removing native mutation paths around World.
3. Deliver #1970 as `agent rm`/`agent restore` on those refreshed prerequisites.
4. Deliver skill/help discoverability, then the guide coverage check.
5. Each stage lands in `next` for owner testing; only maintainers merge.

The spec-first PR is the first reviewable deliverable. Implementation and owner
acceptance stay open in tasks.md; a design PR does not claim them complete.
Only maintainers integrate each stage into `next`. Rollback of an implementing
stage removes its CLI advertisement and updates managed skills; it never deletes user history or
resident data.
