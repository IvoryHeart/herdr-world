## 1. Measure and implement

- [x] 1.1 Measure click-to-paint with synthetic queue, RPC, server and render breakdown.
- [x] 1.2 Admit/reveal shared windows before guarded background focus and surface failures in-window.
- [x] 1.3 Add shared Chat rail and integrate timeline, full output, statistics and export with one composer.
- [x] 1.4 Keep TUI/core multi-pane selection visible without requiring split geometry.

## 2. Verify and deliver

- [x] 2.1 Focused desktop/phone browser regressions and after measurement.
- [x] 2.2 Update Help, affected pictures and capability notes.
- [x] 2.3 Run focused checks, quick typecheck and strict OpenSpec validation.

## 3. Review repair

- [x] 3.1 Reproduce and fix pending-focus cleanup on supersession and abort, protecting newer same-window activations and the focused-list retirement fence.
- [x] 3.2 Verify both supersession boundaries and sibling-focus failures with the shared controller at desktop and phone widths; update notes and rerun scoped checks.

## 4. CI repair

- [x] 4.1 Reproduce and fix duplicate admission within one render, preserve settled focus reconciliation, and keep automatic Chat readiness from cancelling native focus.
- [x] 4.2 Verify the failing handoff scenarios and desktop/phone batched activations, remove obsolete native-clock debt, and record scoped regression evidence.

## 5. Owner layout repair

- [x] 5.1 Put Timeline and Session beside Refresh and keep expanded panels and the composer visible at desktop and phone widths.
- [x] 5.2 Verify panel visibility and control placement, update usage guidance and capture only the changed Chat Help entry.
