## Why

Cold Town still competes with background reads and hidden workspace UI before its first frame. Issue #1664 authorizes improving this path and protecting it with stable counts.

## What Changes

- Release shared background acquisition after Town submits its first frame and crosses a browser paint boundary; retain immediate acquisition for other routes and renderer failure.
- Reuse fixed landscape artwork, avoid hidden shell mounts, and remove redundant startup work.
- Gate startup by requests and decoded bytes in a synthetic production-browser check; record timing separately.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `world-surfaces/town`: cold startup ordering and count-based regression protection.

## Impact

Browser shell, shared read stores, Town rendering and browser CI. No source authority, write path, persisted state, visible UI, protocol or bundle-budget change. The change preserves the view-isolation behavior from #1675, now on main.
