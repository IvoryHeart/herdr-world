## Context

The shared controller currently awaits a serial runtime focus chain before admitting a window. The title selector additionally requires a drawable TUI layout. Chat already reads bounded history but swaps to the old drawer for Details.

## Goals / Non-Goals

Meet issue #1519 across shared Inspector surfaces and both runtimes. Preserve source-link behavior from the stacked base, runtime authority and storage. No new World facts, stores, runtime focus policy or harness parsing.

## Decisions

- Admit/reveal the observed window first; start the existing qualified focus after a painted frame through the browser clock. Keep asynchronous errors with the originating presentation intent and discard superseded replies.
- Admission checks the synchronously maintained conversation ref so repeated activations in one browser event batch reuse the same qualified tab window. Preserve explicit settled focus state during unchanged observations. Automatically showing the requested Chat when it becomes readable completes presentation of the same activation and does not cancel its pending native focus. Terminal autofocus is presentation permission: only the active, settled window receives it; pending/background windows retain rendering and explicit interactions without deferred keyboard focus reclaiming another window.
- Track the active focus request per qualified window across controller renders. Every exit, including supersession before paint and abort during focus, settles that request's pending presentation and advances its focused-list admission fence. Cleanup cannot settle a newer request for the same window or alter a replacement pane/session/generation. Focus failures are attached to the admitted pane inside the focus helper, including sibling switches.
- Reuse ConversationMinimap, history cards, session details and export/preview helpers inside Chat. Timeline and Session share Refresh's control row; on narrow windows this group wraps below status and Stop. Expanded panels have bounded scrollable space while the composer and draft remain mounted and visible. The transcript divides the remaining height instead of competing with panels through its intrinsic content height.
- Base selector visibility on published tab membership. Use an ordinary list when geometry is unavailable or for core; use observed TUI geometry only when complete. List arrangement is presentation, not invented runtime topology.
- Browser acceptance verifies ordering using blocked runtime replies and desktop/phone rendering. Synthetic latency figures are measurements, not machine-speed test assertions. No state-space model change: authority and runtime command order are unchanged.

## Risks / Trade-offs

Windows may briefly show last observed data while focus catches up. Existing generation and session guards still govern operations; focus failures stay visible. Missing geometry offers a list instead of a split map.

## Migration Plan

No persisted data changes. Existing Details preference is unrelated to Chat; legacy History remains available to its other consumers.

## Open Questions

None; owner mandate authorizes implementation.
