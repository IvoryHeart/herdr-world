## Why

Issue #1918: with one model missing from the price list, Town and the
Board's host line hid every dollar while `herdr-world usage` printed the
priced subtotal with no sign that it was partial. The views and the CLI must
give the same answer, and that answer must say when it leaves models out.

## What Changes

- An aggregate usage total (the city, a host, room, tab or pane rollup, a
  computer, an analytics row or total) estimates the cost of its priced rows
  and counts its unpriced rows in `unpriced_records`. Its estimate is null only
  when none of its rows is priced; a row's own estimate stays null when its
  model has no price.
- The analytics read adds `unpriced_records` to every metric set, so the CLI
  can say "some models unpriced" without the JSON coverage field.
- Every view and the CLI show a partly priced estimate with the note "some
  models unpriced" (`USAGE_UNPRICED_NOTE`); a folded sign or a room's row,
  with room for only a few characters, writes it as `$X+`.
- The analytics total takes its tokens and estimate from the usage read's
  retained summary for the requested scope (the city total, or the host, room
  or pane rollups), computed before transport limits clip detail rows, so the
  CLI agrees with Town's boards when detail was clipped.

## Capabilities

### Modified Capabilities

- `world-usage`: partly priced aggregate estimates and their caveat.

## Impact

`server/src/usage/totals.ts`, `server/src/usage/analytics.ts`,
`shared/usageAnalytics.ts`, `shared/usageComputers.ts`, Town's expense boards,
the Board's host line and the usage CLI. No new persisted data.
