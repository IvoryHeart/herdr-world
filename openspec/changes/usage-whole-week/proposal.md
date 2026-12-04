## Why

Each refresh reselects the newest 64 logs per harness and discards older cached
sessions. Busy weeks therefore never reach their older runs, even after refreshes.

## What Changes

- Keep unchanged numeric parser results across refreshes without charging them
  against the 64 ordinary-file parsing allowance.
- Spend each bounded read on remaining week logs; retain fixed byte, line,
  discovery, response and deadline limits and explicit incomplete coverage.
- Run up to eight bounded collector passes in one refresh while each reads
  further back, and list up to 32,768 directory entries per harness, so harness
  folders that keep months of logs are still listed whole (#1653).
- Raise the private cache entry limit from 448 to 8,192, retaining its 32 MiB
  byte limit and generation lifetime. No new sources or persisted data.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `world-usage`: bounded incremental coverage of the seven-day log window.

## Impact

The service-owned collector shared by local and SSH runtimes, collector tests,
usage guide and capability notes. Every consumer receives the same observation;
Town art, layout and the pending observatory redesign remain outside this change.
