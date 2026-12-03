## Why

Claude usage may reset or receive credits without changing its window end.
Keeping the highest percentage leaves every usage consumer at an obsolete limit.
Issue #1648 authorizes fixing this ordering rule while preserving concurrent
writer protection and window-rollover behavior.

## What Changes

- Compare tap receive times under the existing file lock; newest readings win,
  including lower values in the same window, and older taps cannot refresh them.
- Keep existing rollover, privacy, status-command chaining and lock recovery.
- Verify rising usage and same-window resets through the existing publication
  model, real filesystem replay and shared collector regression.
- Extend the existing testing-only browser walkthrough for a reproducible reset.

## Capabilities

### Modified Capabilities

- `world-usage`: subscription-limit observation ordering for Claude taps.

## Impact

The host-owned Claude status-line tap, its direct tests, Q55 model/replay and
consumer mapping, usage guidance and existing synthetic walkthrough. There is
no new persisted schema, runtime integration, view state or change to weekly
backfill from the stacked base. Full verification and independent review remain
PR acceptance; archive only after acceptance.
