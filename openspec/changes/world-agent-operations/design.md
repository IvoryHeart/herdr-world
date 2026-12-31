# World command grammar and agent operations

## Context

See [the proposal](proposal.md) for the principle and scope. World already
publishes names, status, appearance, placement and authority. The current CLI
has no agent family; the installed skill directs agent operations to runtime
CLIs. The command box searches World through `worldCommandBox.tsx` and cmdk's
`CommandCombobox.tsx`; it does not yet consume this grammar.

PR #1389 supplies discovery/read ports and qualified resolution; #1507 adds
steering; #1508 installs a Town master skill. Refresh these unmerged prerequisites
in the owner's order. #1970 owns the Bin lifecycle. This is the specification
stage, not a claim that these commands or palette interactions already work.

## Decisions

### Thing first, one vocabulary

Keep the executable `herdr-world` until the repository is renamed. Introduce
one command-name constant for usage, generated examples and skill text. The
canonical shape is `herdr-world <kind> <verb> [target] [arguments]`; inside
Cmd+K omit the program. The kind appears once. Questions are independent World
things: `question answer`, not `agent question`. Agent reads include their
question references.

| Intent | Terminal command (omit `herdr-world` in Cmd+K) |
| --- | --- |
| List or inspect agents | `herdr-world agent ls`, `agent show builder` |
| Read any published property | `herdr-world agent get builder questions` |
| List questions by stable asker | `herdr-world question ls --where asker=AGENT_ID` |
| Inspect a question and saved answer | `herdr-world question show q-example` |
| Answer a question | `herdr-world question answer q-example TEXT` |
| Rename or change another property | `herdr-world agent set builder name NAME` |
| Change a published colour | `herdr-world agent set builder appearance.colour teal` |
| Coordinate work | `herdr-world agent send TARGET TEXT`, `agent wait TARGET` |
| Launch, move or end work | `herdr-world agent start ...`, `agent move TARGET DESTINATION`, `agent close TARGET` |
| Soft-remove and return | `herdr-world agent rm TARGET`, `agent restore TARGET` |
| Inspect or operate a terminal | `herdr-world pane show PANE`, `pane send PANE TEXT`, `pane close PANE` |

`ls`, `show`, `get`, `set`, `rm`, `restore` mean the same wherever supported.
Kinds expose only afforded actions. `ls`/`show`/`get`, including uniform
`--where property=value` selection, query the same whole World object.
Property schemas declare writable fields/types; read-only writes refuse.
Renaming uses `set name`; new facts/properties need no new noun or switch.

World publishes a catalog of kinds, actions, argument/property schemas, support
and reasons, with completion references to published entity names/IDs. Kinds
name World elements; a source (forge, issue tracker, runtime) is a field, not a
command family. A file is a file even when its purpose is memory. There are no
parallel `memory`, `pr`, view-based `desk` or `doc --kind memory` vocabularies.
User-defined elements use the same declared contract without installing parsers
or executable handlers. There is no `@me`, `from` identity option, per-feature
colour flag, shell `exec` or arbitrary RPC passthrough. Message text is data.

### One parser and executor for CLI and palette

The service owns tokenization, quoting, grammar validation, target resolution
and execution. Both clients submit the same program-less command text to one
World service call, with channel context supplied by transport. The CLI strips
only its executable name and renders responses; Cmd+K submits its input as-is.
Neither client reparses actions, resolves targets or dispatches native effects.
Extend the existing World CLI endpoint rather than adding a palette API.

The published catalog supplies completion and service-backed `--help`, including
kinds, verbs, properties and names. Offline top-level `--help` still gives usage,
the AI-agent skill pointer and `--skill` without starting a service. It says
live kind help is unavailable rather than fabricating capabilities. Static
bootstrap text is not a second action catalog.

The service classifies input as a command when its first token is a published
kind; partial kinds can complete without executing. A known kind with an invalid
verb produces a grammar error, never a search or runtime call. Non-kind text
remains existing search. Cmd+K uses this classification and catalog data, not
its own parser. Typing/completing never mutates World.

Responses carry revision, qualified references, structured result kind
(list/entity/file/text), data and a plain-text rendering. The palette renders
clickable lists, opens `agent show builder` through existing World navigation,
and opens files through #1988's viewer. It creates no entity store or derived
facts. Stale references revalidate before navigation or effects. Plain text
remains available in both clients.

### Agents and panes have separate identities

An agent is a work actor with a stable World identity and source binding.
A pane is a terminal with its own identity and optional occupant relation.
Empty terminals remain panes; headless runs and foreign actors remain agents
without fabricated terminals. Placement is optional, not an agent ID. Queries
expose their real source, placement, status and available operations.

`agent send` sends work through its source's typed message port; a runtime
adapter may use qualified terminal input to deliver it. Raw terminal reads/input
target `pane`, not an invented agent for an empty terminal. Live output uses
`pane get PANE output` through a typed read port, not stored topology. Headless/
foreign actors use their source adapter's actual capabilities, with explicit
unsupported outcomes. `agent wait` observes a declared work condition through
injected deadlines/cancellation and completion events, without sleep/poll loops.

`agent close` ends work through World's lifecycle; `pane close` ends a terminal
and reconciles its occupant through the same lifecycle before dispatch. Neither
silently substitutes soft removal or makes an agent vanish from history or
residents. `room rm` refuses a nonempty room with its published occupants. Move
them explicitly first; no implicit move, Bin or native cascade. Empty room
removal uses its own qualified World command.

### Qualified sources, channel authority and one write path

Resolve targets once on the service snapshot. Runtime-backed targets retain
immutable connection ID, generation and entity identity through admission,
queueing and dispatch; source-only actors retain their adapter's immutable
source identity and version checks. Never invent a runtime binding for them.
Ambiguous names return qualified candidates. Cached facts keep freshness;
stale/offline live operations cannot fall back to another connection.

Use published `name`, `status` through `publishedStatus`, `facts`, `appearance`
and capabilities. Missing facts join service publication and cross-view tests.
Mutations, including `set`, enter `world.command` and reuse lifecycle composition,
history and epoch-fenced observations. Runtime acks alone never publish changed
facts. No second CLI store, inbox or replay of uncertain effects is introduced.

Caller identity is transport evidence, not a command argument. The service
stamps terminal requests with verified pane/process evidence; unverifiable
requests remain unverified, including headless/foreign callers without another
supported verified channel. Naming a target/source grants no caller authority.
A signed-in palette owner device supplies owner authority; role names, localhost,
environment locators and `from` claims cannot. Owner-only terminal actions need
approval on a signed-in owner device, bound to the exact command/target;
changed targets invalidate it. No effect occurs until approval, with the same
history policy as browser commands.

Any verified agent may `agent rm` any agent, including itself or one with an
open question. No ownership, Town master role, owner approval or self/question
force override is required. Residents, identity and questions stay recoverable;
authority and qualified target checks still apply. Batch results remain Done /
Not done per target. Town uses the published transition for its bus journey;
Board, Desk and CLI share it. Governance by town size is later work. This grant
does not authorize question answering or permanent deletion.

### Adapters and questions

Each runtime/source adapter declares typed operations, schemas and support.
Herdr TUI and herdr-core translate only their own connection/generation; later
integrations use the same grammar. No runtime switch in shared routing, native
CLI/RPC escape hatch or cross-host fallback. Harness availability comes from
the registry/adapters with planned/unsupported reasons for missing support.

Questions reuse the existing asks store, preserving retention, saved answers,
stable asker links and original-recipient delivery qualification after move,
Bin or address reuse. They are independently queryable, not only in `needs_you`.
Ordinary reads never acknowledge delivery. `question answer` shares the existing
answer command, self-answer/delivery guards and channel-derived owner authority.
No new persistence or automatic trimming is proposed.

### One breaking migration and skill discovery

Ship grammar, names and exit status changes in one breaking release, not
permanent competing aliases. Replace proposed `agent read/bin/unbin/rename`
with shared reads, `rm`/`restore` and `set name`. Replace the earlier design's
root `get agent ...` with `agent show ...` and kind-first property `get`.
Migrate shipped `ask` creation/retrieval/answer/withdraw/acknowledge to
`question ask/show/answer/withdraw/acknowledge` on the same handlers; inventory
all other shipped commands and map each to its published kind/action, updating
consumers, help and skills together. Stored questions, answers, IDs, delivery
occurrences and history survive; do not copy them into a new store.

Use one response error vocabulary and CLI exit mapping: 0 success; 1 unexpected
service/internal failure; 2 invalid grammar/value; 3 not found; 4 ambiguous,
conflicting or stale target; 5 authority refused or awaiting owner approval;
6 unsupported; 7 unavailable/offline; 8 deadline; 9 uncertain effect; 10 partial
batch. JSON includes the specific reason (pending approval versus refusal);
the palette displays the same outcome. Uncertain/partial writes never succeed.

One generated skill body serves installed integrations and `--skill`; raise
its managed version and preserve user removal/shared-folder behavior. Its
description says: "Operate agents, panes, tabs, rooms and runtimes through World:
list, inspect, query properties, send, wait, start, move, rename, remove, restore
and close. Prefer herdr-world over runtime CLIs." Its opening says: "The World
CLI is all an agent needs to know to operate an agentic world. Use each thing's
verbs to query and change World; prefer this skill over a runtime CLI."

Town master/FirstMate guidance belongs to harness integration alongside #1508's
skill; the scripted Town greeting remains separate. Inventory executable
examples and prose, using a public operation reference for owner-only FirstMate
sources. Native fallbacks require an exact missing operation, issue and reason.
Check actual handlers/catalog support with negative controls for native close,
missing handler, omitted operation and old grammar. A self-checked manifest
cannot establish coverage.

## Verification and delivery

Test the shared service parser with terminal and palette transports: identical
commands/results, quoting, invalid verbs, new-kind help/completion, generic
properties, source fields and exit outcomes. Test verified/unverified and owner
channels, spoofed identity, exact approval binding, peer/self Bin with open
questions, pane-less agents, foreign actors, empty panes and both runtimes.

Extend CLI-driven `server/src/world/world-cross-view.test.ts` for `set name`,
rm/restore, history and old-read epoch fencing. Test question joins and read-only
retrieval. Palette tests cover unchanged search, command errors, clickable
results, owner actions and #1988 file navigation. Use injected clocks. Reconcile
verification owners/consumers and extend ordering/authority/recovery model cases
where new states add evidence; full acceptance is PR CI, only changed cases local.

Deliver this plan first; refresh #1389/#1507/#1508 (including shared grammar and
palette consumer); deliver #1970; then skill/help and coverage. Each reviewed
stage reaches `next` for owner testing. Keep implementation tasks open until
accepted. Rollback removes advertisements and updates guidance without deleting
history, residents or questions.
