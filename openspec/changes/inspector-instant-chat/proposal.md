# Proposal

## Why

Agent windows wait behind runtime focus, Chat hides useful history controls, and multi-pane tabs lose their selector when layout is unavailable. Issue #1519 authorizes one shared Inspector update on desktop and phone.

## What Changes

- Paint a window from the published World observation before runtime focus and session reads complete; show focus failures inside it.
- Put Ranger’s conversation rail and timeline, full tool output, session statistics and export controls in Chat, with one composer. Remove the separate Details view.
- Keep pane selection discoverable for every multi-pane TUI or core tab, including missing layout and vertical splits.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `world-surfaces/inspector`: immediate presentation and runtime-independent pane selection.
- `world-surfaces/chat`: rail and session inspection controls in Chat.

## Impact

Shared Inspector controller/presentation, Chat and existing history components; synthetic browser tests, Help and capability notes. No storage or authority changes. Preserve PR #1535 source-link behavior and target its branch.
