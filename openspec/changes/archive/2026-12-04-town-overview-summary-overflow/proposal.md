## Why

Height-clamped Town overview summaries can hide lower rows while still passing
pointer input to the canvas. Issue #1491 requires cards to remain reachable in
the visible area; review of PR #1499 found that the overflow cannot be scrolled.

## What Changes

- Preserve canvas pointer-through for overview summaries that fit.
- Let overflowing overview summaries accept wheel and scrollbar input and
  remain visible while the pointer is over them.

## Capabilities

### Modified Capabilities

- `world-surfaces/town`: clarify the overflow exception to overview pointer-through.

## Impact

Town card layout and styling, capability notes, and native Chrome input checks.
No new stored state, runtime operations, ownership or authority changes.
