## Intended behavior and composition

Requirements come from the [delta spec](specs/herdr-core-runtime/spec.md), especially
ordered mirror recovery and original operation/occupant authority. Allowed:
ordered relative deltas; created/removed terminals; atomic missed replacement;
automatic existing-only reconnect; restart keeping addresses; source completion
without stale publication. Forbidden: stale callbacks rolling back a cut; dropped
deltas silently becoming current; actionability after unexplained gaps; replacing
an operation's lease/profile/session; blind replay of an unanswered opaque write;
source input reaching a kept replacement under the core-side Q3 assumption.
World must check occupant and foreground immediately before dispatch for every
harness. The later execution-time gate belongs to core: current core can deliver
a queued send to a replacement, so this model does not prove that race closed.
The ungated-queue mutant exposes that gap; it is not permission to add a World
harness side channel or gate read-write support on an upstream fix.

Automatic profile briefs additionally require native `terminal.send if=idle`.
`launchBrief(idle)` models the source execution after dispatch and every native
queue/startup/draft wait. Its two status classes are idle and all unknown/non-idle
states; only idle may type. `brief-without-idle` must violate safety. Replay
drives the production `coreSendParams` condition and simulates core's source-side
comparison, verified against v0.1.20 `input.rs`, `m4.rs` and the live delivery
suite. It does not prove a vendor's status reports truthful or close Q3. Unit
tests cover unknown/blocked/working/error and readiness lost while queued;
live tests use a silent supported executable and native OSC status stand-ins.

[The composed model](../../../../quint/herdr-core-runtime.qnt) imports
`capturedLeaseCurrent` from `runtime-leases` and `opaqueReplayBlocked` from
`effect-recovery`. Those predicates also participate in the maintained foundation
models' capture/recovery transitions. Composition here shares those producer
rules at the consumer's admission/dispatch/recovery boundaries; it does not take
the Cartesian product of unrelated foundation administration/storage states.
The core model retains delayed operations and source-queued sends through
disconnect/restart/replacement. Foundation models and their real implementation
replays remain required in the complete gate.

## State and transition mapping

| State | Meaning and boundary |
| --- | --- |
| source, history, seq, epoch | Synthetic source truth at each sequence cut, independent of the mirror; one initially live address and one never-created address, with a born bit preventing address reuse; restart resets the process epoch/sequence while holders retain terminal facts. History is a specification oracle, never delivered with an event. |
| queue | Delivered/buffered events containing only operation, target and ordering identity. Relative x/y deltas cannot restore an earlier lost fact. Old callbacks remain queued after missed/reconnect. |
| mirror, cursor, ready | Admitted observation; baseline and missed replace it atomically. Receive/drop/heartbeat separate transport loss from detection. Non-actionable observation is retained. |
| owner, generation, connected, running | Two profiles on the same durable core; two transport attempts; absent endpoint. Connection identity cannot be replaced by durable core identity. No start operation exists in automatic connection. |
| leaseOwner/Gen/Epoch, captured, session | One original operation's immutable profile, runtime/epoch and occupant proof, retained after retirement. Capture, dispatch and publication are distinct transitions. |
| occupant, replaced | One kept replacement of terminal 0 without changing its address. It abstracts pid/argv/template/reported/foreground/session evidence changes, including reused-pid and in-shell replacements. |
| foreground | Whether current foreground evidence is present; loseForeground models a missing read, dispatch refuses it even with an otherwise current occupant. |
| pending, queued, uncertain, attempts, delivered | Dispatch commits once; the source can execute later, even disconnected. The assumed core-side Q3 gate checks the captured occupant at execution; this is not a World harness channel. Completion only publishes under the original current authority. Recovery never blindly replays possible opaque writes. |

`projection` checks the exact mirror at its accepted source cut, including both
terminals, existence and independent facts. `safe` records admission, dispatch,
baseline postcondition, heartbeat retirement and late delivery validity at the
moment of each effect; later recovery cannot erase a violation. `attempts <= 1`
checks opaque replay. `running`/`connected` excludes auto-start or connection to an
absent endpoint. This is safety exploration without temporal fairness/liveness.

## Replay, witnesses and fault controls

[The replay adapter](../../../../quint/herdr-core-runtime.ts) drives an in-process
protocol fake with real delta commands and immutable recipient capture. It uses
a keyed terminal map to apply changes, not the model's source-cut oracle. It checks
every observable state after each action. Decode, malformed state/action, process
and cleanup failures abort; only the named `core.state` mismatch kills a control.
Required replay witnesses cover ordered deltas, missed cuts, gap retirement,
reconnect, occupant refusal, late queued refusal and an absent endpoint per seed.

The maintained command checks all twenty-nine mutants (nineteen plan mutants,
five observe mutants and five typing mutants, below) individually and requires
both an invariant violation and rejection of that counterexample by correct replay:

| Mutant | Forbidden outcome |
| --- | --- |
| keep-cursor | Restart baseline below the old cursor rejected |
| stale-after-missed | Old relative delta applied after the snapshot cut |
| replay-write | Unanswered possible write dispatched again |
| same-core-stale | Delayed operation dispatched through a new generation/epoch |
| profile-fallback | Profile A's work dispatched through B on the same core |
| lost-delta | Nonlast relative delta skipped while the cursor advances |
| gap-admitted | Later event applied over an unexplained missing delta |
| not-ready | Dispatch while the original connection is non-actionable |
| stale-session | Old session dispatch after replacement and fresh acquisition |
| missing-foreground | Dispatch with missing foreground evidence |
| ungated-queue | Queued source input delivered to a replacement occupant |
| heartbeat-ignored | Jump leaves the host actionable |
| unconfirmed-cascade | Kill sent while an observed die-with-parent child is unconfirmed |
| stale-confirmation | Kill sent after the confirmed program was replaced |
| teardown-unconfirmed | Worktree teardown hook run on a confirmation that no longer matches |
| remove-before-kill | Worktree checkout removed while a confirmed terminal still runs |
| remove-after-retire | Worktree checkout removed after the planning generation retired |
| interactive-attach | World's watch leads core's size, as a typing viewer would |
| unconfirmed-accepted | A path without confirmed resize notifications is watched |
| paint-before-resize | A paint is drawn before the grid core announced for it |
| stale-stream | Frames of an ended watch reach the new one |
| observer-input | A rotation or keyboard sends core input, size or focus |
| key-twice | The first key is sent twice once the seat opens |
| key-before-attach | A key is written before core answered the seat's attach |
| typed-replacement | A key reaches the program that replaced the watched one |
| hold-resizes | A new fitted size goes to the seat as RESIZE and takes the pane's size |
| swap-gap | The old seat leaves before the new one is answered (a headless flash) |
| automatic-untyped | A terminal reply goes on a seat nobody typed into |

A separate ungated-fake control must diverge on a valid model trace. It checks
adapter sensitivity without claiming mutation of a production core provider.

## Production mapping (issue #865)

The replay adapter now feeds World's production `CoreMirror`
(`server/src/herdr-core/mirror.ts`) the same subscribe snapshot, event,
`missed` and heartbeat lines a core sends, and projects its terminals, cursor
and actionability onto the model's `mirror`, `cursor` and `ready`. Each
connect is a fresh production subscription. Values carried by an event are
the source's at emission, as core sends whole records and label maps; removed
terminals have no observable facts, so their retained model values come from
the cut. The adapter still simulates the source, its queue and the delayed
operation, and `replace` withdraws readiness as the model abstracts it
(production sees a kept replacement as `lost` and `restarted` events that
change the occupancy token).

Four production negative controls bundle a mutated mirror and must each be
rejected by a valid trace through `core.state`: a gap admitted, a heartbeat
jump ignored, a stale event applied and a `missed` cut ignored. Receive-side
gaps are rare under sampling, so the runner also searches for a valid witness
(`noReceiveGap` violated) and replays it with correct and mutant mirrors.

World's views (issue #866) read core through the production read model
(`coreReadModel`, `server/src/herdr-core/topology.ts`), the rows Town, Desk,
Board and Needs you are built from. After every replayed transition the adapter
reads it against the same production mirror: while the model is `ready` it
must list exactly the model mirror's live terminals, and otherwise it must
refuse, so a retired or unbaselined observation is never shown as current
(World shows the last facts only as stale). A fifth production negative
control, a read model that ignores actionability, must be rejected through
`core.view`. The view is a function of `ready` and `mirror`, so the model needs
no new action; status words, harness names, placement and World's first-sight
seen rule are display data with unit and recorded-traffic tests, not model
claims.

Capture, dispatch and delivery remain the design seam. The model's dispatch
checks the source's actual occupant; World can check only its observation,
which may lag a queued removal or replacement. Mapping the production
`CoreOperationFence` therefore needs the model to separate the observed
occupant at dispatch from the actual one at core's input boundary (where the
owner rulings place the queued-send window, upstream Q3). Until then, fence
behaviour is checked by unit and integration tests, not by this replay.

## Kill confirmation (issue #869, M7)

The authority family chooses at init whether terminal 1, once created, is a
child core ends with terminal 0 (`child`). `plan` records what World's
production plan names from its mirror (`confirmedChild`, `confirmedOccupant`);
`kill` plans again from the current mirror and is sent only while it is ready,
the terminal is live, no observed child is unconfirmed and the occupant is the
confirmed one. A sent kill ends terminal 0 and the child as a silent source
change that withdraws readiness, as `replace` does. `safe` holds over World's
observation: a child core creates after World's last applied event is outside
this fence, since core has no conditional kill (upstream Q11), like the Q3
queued-send window. A sampling-only weight (`childAfterPlan`) creates the child
after planning; it adds no transition. Naming what core's cascade ended beyond
the confirmation (`coreKillUnconfirmed`) is a report after the kill, not a
decision, so it adds no action either; `operations.test.ts` and
`bin-close-core.test.ts` drive it with a child core creates while it handles
the kill, and a child that had ended before it is never named.

The replay adapter decides `plan` and `kill` with the production
`coreKillPlan` and `coreKillRefusal` (`server/src/herdr-core/kill-plan.ts`) over
the production mirror, whose child record carries core's `parent` and
`die_with_parent`. A kept replacement keeps pid 100 and changes only argv, so a
pid-only confirmation diverges. The print also carries the mirror's occupancy
token, so a replacement that reuses both pid and argv is still refused. Witnesses `cascadeConfirmed` and
`unconfirmedCascadeRefused` are required per seed. Two production negative controls
must be rejected through `core.state`: a refusal that compares pids only and one
that lets an unconfirmed terminal pass.

World's float shell (the room shell that replaces Herdr Float on core) adds no
model action. Its run, attach and end go through the same `CoreOperationFence`
(lease, generation and core process at dispatch and publication; the program
occupant for end, deliberately not its foreground), so it inherits this seam
and its tests. End shell plans and refuses with the same `coreKillPlan` and
`coreKillRefusal`, so what the shell started is confirmed before it ends. One shell per room is core's own live-name uniqueness, observed
by World rather than decided by it; the first paint waiting for the open reply
and credit returned only as a browser drains are one socket's framing and flow,
outside this model's claims, as is a view cancelled while it opens (its late
attachment is detached at once). `float-shell.test.ts` injects each fault
(`kill -9` mid-stream, EOF, a split UTF-8 character, an oversized `missed`,
exhausted credit, a replaced occupant, a foreign terminal holding the name) and
`core.live.test.ts` repeats the flow against the release.

## Observe family (issue #867)

Watching a terminal adds a third schedule family. The source is core's size
rule (`viewers.rs`): the most recently active typing viewer sets the grid, an
observer never does, and with no typing viewer the terminal is headless. Every
attach re-applies the rule, so an observer attaching alone moves an unviewed
terminal to headless; that is allowed and reported, never hidden. Core 0.1.21
(upstream #199, Q4) removed that move: an observer never sizes a terminal,
attaching or leaving. The model keeps the older rule and so keeps allowing the
old behaviour: it is the harder case, an extra grid change World must adopt
before painting. Under 0.1.21 an observer alone sees the grid core already has,
like the explored attach to a terminal that is already headless or at the
pane's size; World adopts whatever grid core reports and predicts none. No new
ordering rule is needed. The fake core's `observerKeepsSize` option and the
live tests cover the newer rule; the recorded 0.1.20 replays stay unchanged. A confirmed
observer receives RESIZE and then a repaint for every grid change; while it has
no credit core keeps only the newest grid and repaints instead of replaying
the backlog.

| State | Meaning and boundary |
| --- | --- |
| lead, grid | The desktop pane's size (two sizes, or closed) and core's grid. Grid ids: pane sizes, headless, a size no pane set. |
| watching, confirmed, stream | One World watch, whether its attach reply confirmed resize notifications, and the stream it belongs to (a new one after unwatch, disconnect or restart). |
| frames, credit, pendingGrid, backlog | Core-to-World frames in order (`resize` then `data`, each tagged with the grid it was drawn for), World's credit, and what core holds while credit is exhausted. |
| shown, misdrawn, typed | The grid World's terminal has adopted; whether any paint was drawn on a grid other than its own; whether World ever sent input, size or focus. |

Transitions: `pane` (open, resize, close), `output`, `watch` (path confirmed or
not), `unwatch`, `stall`/`drain` (credit), `frame` (the page consumes the next
frame) and `viewport` (rotation or keyboard). `watched` joins `safety`: no paint
lands on another grid, World never types, and while watching core's grid is
the pane's, or headless when there is none, whatever World did. Witnesses:
`watchAdopted`, `observerAlone`, `headlessFollowed`, `stallReleased` and
`unconfirmedRefused`.

Production mapping: the replay builds every attach with World's
`watchAttachParams`, accepts or refuses it with `acceptWatchReply`
(`server/src/herdr-core/client.ts`), and feeds every frame through the page's
`CoreWatchScreen` (`web/src/coreWatch.ts`), whose surface records the grid each
paint is drawn on. Three production negative controls must each be rejected
through `core.state`: an attach as a typing viewer, an unconfirmed reply
accepted, and a page that draws without adopting the announced grid. Credit,
detach and the drop of an ended stream's frames are covered by the client and
relay tests (`watch.test.ts`, `watches.test.ts`), the recorded 0.1.20 replay
with a 4-byte character split across frames (`watch-replay.test.ts`), the
browser suite (`CoreTerminalWatch.quick.browser.test.ts`, including a paint that a
following grid must not overtake) and the live release check.

## Typing family (issues #872, #915)

Typing adds a fourth family on the observe state. World watches the terminal
in its Inspector's Terminal tab and, while that tab is open, holds a *seat*:
an interactive viewer attached `resumed` at the tab's fitted grid (`held`,
grid 3 or 4). Core 0.1.21 ranks a resumed viewer lowest until it is touched
(input, RESIZE or FOCUS(true)), so the seat sizes the terminal only while no
Herdr app pane has it, and over a pane only after a person typed in World.
A new fitted size swaps the seat: attach the new one, then leave the old, so
core never passes through its headless size. World never sends RESIZE. The
pane retakes the size by typing or a click (`paneTouch`); closing or
minimizing the window ends the seat with the watch, and core's rule gives the size to the pane or
headless.

| State | Meaning and boundary |
| --- | --- |
| seat, opening, held, holds | World's open seat and the attach in flight (their grid ids), the size the view holds now, and how many sizes it held (two). |
| touched, seated, lost | Whether a person typed on the open seat, whether a seat was ever answered, and the run's one refusal or lost seat. |
| pressed, waiting, sent, refused | Keys a person pressed (two), keys waiting for a seat, keys core received, keys reported not sent. |
| replies, echo | Terminal replies (one), and whether one went on a seat nobody typed into. |
| worldLeads, stray | Whether World's seat was the last touched viewer, and whether any key reached core without a seat or after the program was replaced. |

Transitions: `hold`, `attached`, `attachRefused`, `key`, `reply`,
`seatLost` (core closed the seat's channel), `reoccupy` (another program takes
the address) and `paneTouch`, plus the observe family's `connect`, `baseline`,
`disconnect`, `pane`, `watch`, `unwatch` and `frame`. The typing family
watches once, on the confirmed path; the observe family covers the rest.
Core's lead (`coreGrid`) is the seat when it was touched last or no pane is open,
else the pane, else headless. `seated` joins `safety`: the seat leads over a
pane only after a key, no reply goes on an untouched seat, a held size always
has a seat or an attach in flight (unless the run's loss happened), and an
answered seat never leaves the terminal headless while a pane is closed.
`keyed`: no stray key, every pressed key is sent, waiting or refused exactly
once, and keys wait only while a seat is opening. `watched` still requires
every paint on core's announced grid. Witnesses: `typingLed`, `seatHeld`,
`paneRetook`, `swapped` and `replacementRefused`.

Model faults that must violate safety: `key-twice`, `key-before-attach`,
`typed-replacement`, `hold-resizes` (a new size sent as RESIZE takes the
pane's size), `swap-gap` (the old seat leaves first) and `automatic-untyped`
(a terminal reply on an untouched seat).

Production mapping: every hold, key, reply and loss in a trace goes through
World's production `CoreTypingSession` (`server/src/herdr-core/typing.ts`),
the queue and fence the service's watch relay uses, over a fake core viewer
set that applies core's rank rule. Three production negative controls must
each be rejected through `core.state`: a session that replays the first
queued key (`core-typing-replay`), one that sends a new size to the open seat
as RESIZE (`core-seat-resize`), and one that leaves the old seat before the
new one is answered (`core-seat-gap`). The page's hold settling and
coalescing, first-key focus, the absence of any blur or idle give-back
(`web/src/coreTyping.ts`), framing and the 64 KiB request limit are covered
by unit, relay and browser tests, not by this model.

## Shared seen (issue #868)

[`quint/herdr-core-seen.qnt`](../../../../quint/herdr-core-seen.qnt) is a separate
bounded case for the app label contract (`herdr.seen`, plan M9): one core
agent, one World look and one other Herdr client, turns 0–2. World's browser
decides when a person looks (`refresh`): only a looking, foreground page on a
current host decides, and it decides each turn once per look. A look ends when
the peek closes or the page leaves the foreground. A decision to write carries
the label it saw; World's service writes (`dispatch`) only while its ordered
observation still holds that label, only to raise and never past core's turn.
A failed write (`lose`) is not retried. The other client looks (`appSeen`) or
marks a seen turn unread (`appUnread`, turn − 1).

Safety forbids a write over a label other than the decided one, a lowering
write, a decision over an unread made during the look, and a decision from a
hidden page or stale host. TLC explores the whole graph (3,339 distinct states).
Three seeds sample 500 traces each; every trace replays through the production
`CoreSeenSharer` (`web/src/world/coreShared.ts`) and `seenToShare`
(`server/src/herdr-core/shared-state.ts`), through `seen.decision` and
`seen.dispatch`. The browser updates on every step that can end a look, as
`useCoreSeen` does on unmount, blur and visibility change. Five model faults
(forgotten look, hidden page, stale host, blind write, unchecked write) must
violate safety and diverge, and four production faults (the first four) must be
rejected by a valid trace. Turns 0–3 add 100 sensitivity traces.

The model's label is World's ordered observation. Core has no compare-and-set
(upstream Q7): another client's change that World has not yet received, or an
unread that returns the label to the decided value between decision and
dispatch, can still be overwritten. The pin (`herdr.pinned`) is a one-key
last-writer-wins change with no ordering rule of its own, and push follows
Herdr's attention rule from the ordered mirror; neither is in this model. A
core tab's desk and card pin is a pure function of one runtime observation and
World's saved positions: pinned while any terminal is, a saved position
forgotten only on a live unpinned observation, no write while the host is
stale, every write fenced by the observed generation. Its unit test checks
every combination of liveness, the tab's two labels and the saved cell
(`web/src/world/corePins.test.ts`), with production mutants that must fail;
unit, RPC, recorded 0.1.20, browser and live-release tests cover the label.

Run `bun quint/run.ts --case herdr-core-seen` during development.
The production gap control searches for a receive gap on an already observed
terminal. An unknown terminal has an independent retirement guard and could
otherwise mask a missing sequence-gap guard; the focused replay test also kills
that production mutant with a lost delta on an existing terminal.
The combined send/worktree runner also searches explicitly for a stale kill plan
after replacement, without a child whose separate guard could mask the fault,
to kill the production pid-only confirmation mutant. Trace
admission keeps source/history deltas bounded while allowing the doubled mirror
delta of a stale-after-missed counterexample; correct production replay rejects it.

## Worktree removal (issue #871, P4)

Removing a worktree room reuses the kill confirmation: `plan` also records
the generation, profile and core epoch it was planned in (`planGen`,
`planOwner`, `planEpoch`). `teardown` (the worktree's
teardown hook) runs only while the observation still matches the
confirmation, as `kill` is sent; a stale one runs nothing and ends nothing.
`removeCheckout` removes the checkout only after the teardown, after the
confirmed kill, and only while the planning generation is still the
connected one: a reconnect between steps stops the removal and keeps the
checkout and room. Sampling weights add the two actions without adding
transitions.

The replay adapter decides `teardown` with the production `coreKillPlan` and
`coreKillRefusal`, which `removeCoreWorktree` calls through
`assertCoreKillConfirmed` before its hook
(`server/src/herdr-core/worktrees.ts`). `removeCheckout` is the design seam:
`removeCoreWorktree` checks the original lease (`guard`) before every host
step and after each one, and kills through `killCore`; the Bun suite
`worktrees.test.ts` (stale confirmation runs no teardown and ends nothing;
failed teardown ends and removes nothing; retired lease stops between steps)
and the live suite `worktrees.live.test.ts` against the core release are its
production mapping. Witnesses `worktreeRemoved` and `teardownFenced` are
required per seed.

## Bounds, evidence and acceptance

The single module has four explicitly bounded schedule families. Ordering explores
two independent source deltas, created/removed terminals and recovery. Authority
interleaves one source delta with the delayed operation, profile switch and kept
replacement. This avoids multiplying irrelevant data permutations into every
operation state; it does not claim arbitrary two-delta/operation schedules.
Observe has two pane sizes plus closed, three pane changes, two outputs (none
while four frames are in flight) and two watch streams. Typing adds two keys,
one reply and one replacement, with two pane changes (open, resize or close, and
a touch share them) and no rotation, which the page's queue tests cover. Ordering and authority have
two terminals, independent integer x/y facts, two connection
attempts, two profiles sharing one core, one process restart, one replacement,
one captured operation and one source queue. Created/removed events and delayed
callbacks are explicit. TLC explores the reachable bounded state graph after quotienting replay-only
action/target labels and admitted/dispatched/published receipts. None of those
fields participates in a transition guard or safety invariant; all authority,
source state, cuts, pending work and safe-effect history remain. Sampling weights
favor the queued-replacement race without adding or removing any transition.
Three
seeds (42/73/103) sample 500 ordering/authority traces and 200 observe traces
of up to 25 transitions each, all replayed. The simulator samples the observe
and typing families on their own (`OBSERVE`), because its action list changes how the
simulator weights the others. TLC explores every family, each with the actions
its simulation takes, and runs sends only in the authority family without a
child and kills only in the one with a child. The send fence (lease, occupant,
queued delivery) and the kill fence (plan, confirmation) read disjoint fields
and each still meets every source, cursor, replacement and connection change,
so this drops only their product. Worktree teardown/removal stays in the kill
family with its planning generation, profile and core epoch; with the typing
family the quotient has 789,010 distinct states. Every
model fault below still yields a TLC counterexample in this quotient.
Each fault is checked exhaustively with TLC; a simulator search of up to
200,000 samples with seed 42 extracts its ITF replay with the same transition bound
(observe faults in the observe-only simulation);
missing counterexamples fail. Increasing source changes to three adds 100 replayed sensitivity traces.

Run `bun quint/run.ts --case herdr-core-runtime` for development and
`bun run verification:gate` for complete canonical evidence. The [verification runner](../../../../quint/herdr-core-verification.ts)
retains source/model/adapter/tool hashes, command logs, traces and counterexamples
in ignored verification artifacts with existing deadlines and process cleanup.
Unit tests exercise fake transition/rejection and trace validation independently.

This is a P0 design contract with independent review pending PR review. The
ordering/recovery transitions replay against the production mirror (above).
The model makes no claim about framing/credit/UTF-8/budgets (they have unit,
recorded-traffic and live-release tests instead), actual core release behavior, every
occupant-evidence detector, SQLite persistence, core send/keys integration or the
upstream Q3 execution-time fence, OS/SSH/Windows named pipes, app placement (shared seen is the separate case above), browser grids, performance or
temporal recovery. P1–P6 consumer/platform checks in [delivery](delivery.md) remain
mandatory before their paths ship. Do not promote a fake into production evidence.

## Session input mapping (issue #870)

The dispatch replay additionally drives production `coreRecipientToken` and
`coreRecipientChange`; `loseForeground` refuses a captured recipient whose
current foreground is missing. Its production mutant permits absent foreground
and must diverge through `core.state`. The original source/observation authority
seam and Q3 limitation remain: this is not a proof of execution-time core fencing.
`delivery.test.ts` drives the real provider through replacement, reporting loss,
missing foreground, cancellation, timeout and a lost reply. `ask-delivery.test.ts`
drives the SQLite dispatcher and compares its delivered state with the TUI
consumer. Native send/keys bytes captured from scratch core 0.1.20 replay at
one-byte boundaries in `delivery-replay.test.ts`. Core stream ordering and credit
rules are unchanged; the existing EOF/UTF-8/oversized-missed/exhausted-credit
cases remain required. No terminal/stream throughput improvement is claimed.

## Harness and transcript mapping (issue #874, M11)

The harness inventory, binary aliases and native transcript formats are data,
checked exhaustively against the 30-name catalog and the eight shared TUI format
fixtures. They introduce no ordering mechanism. A transcript operation follows
`capture`, `dispatch`, `complete`; completion now checks foreground evidence as
well as the original lease/occupant, including loss during a file read. The
`publication-foreground` mutant must violate safety. The production replay drives
`coreRecipientChange` at completion too; history integration tests additionally
exercise native get before/after, title changes, disconnect and a kept replacement.
Reading links never change the modeled source or grant delivery authority. The
startup brief waits for native foreground events and then uses the same production
dispatch gate (#870); a startup replacement is not a new recipient.

Q3 remains a core-side queued-execution assumption. No test here certifies vendor
harness credentials or creates status where a program sends no OSC 7501 report.
