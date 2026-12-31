# Design

## Decisions
Use kind-first agent move and pane move, following the current open PR #1989. Resolve names or qualified CONNECTION#GENERATION/pane:ID references in one snapshot. Destinations are room names or qualified room:ID references. Ambiguity refuses with qualification guidance. An optional expected-room carries the room a reader saw. A pane stands for its whole desk, including plain terminals.

Moves use placement on world.command, including core desk moves. Retain captured connection and generation, source compare-and-set, serialized admission, last-desk confirmation, history before dispatch and epoch-fenced observation. Core retains versioned app-document writes; uncertain effects are never replayed. world.agent.move remains a different action and model.

ls --after REVISION --wait-ms N holds one HTTP request up to 30000 ms, below the 40 s endpoint and 45 s consumer deadlines. A revision listener and one injected deadline replace polling. Disconnect/shutdown releases the listener. Multiple changes coalesce into one snapshot answer. Timeout is an explicit unchanged envelope. Contract version starts at 1; additions retain it, removals or semantic changes increment it.

Desk's complete existing partition rule moves to shared/deskColumns.ts and runs on the service. Receipt timestamps are read on the qualified host; request/report text is discarded. Review marks, observed stops, open question placement, activity and pins feed the same partition, including stable ties and quiet pins. Browser text reads remain separate; the browser reads column/order/review/since from World. Per-connection column/action metadata sits beside immutable runtime topology, so lifecycle or review changes retain the topology observation token and do not force peers to decode it again. No request, report, question text or terminal lines join ls.

Board show reads the published Board document, including layout, folds, notes, strings, shapes and elements, plus zones. The single element registry under shared/elements describes sources, identities, fields and actions without drawing implementation. Per-pane open-terminal and move-desk actions use id/label/why, leaving the nine-action table on #1638 alone.

## Verification assessment
The cross-runtime process migration model quint/agent-move.qnt does not describe a desk placement and is unchanged. Existing World write-path and runtime lease models cover admission/history/epoch ownership; Q52 covers core versioned layout conflict and uncertain-write behavior. Direct CLI/service/core adapter cases extend consumer evidence for the new entry. Fake-scheduler waiter tests exhaust changed-before-subscribe, timeout, cancellation and coalescing; cross-view tests compare the service, CLI and web projection. Full mapped verification runs in PR CI.
