## Why

Town's fuel gauges and `herdr-world usage` show a harness's subscription limits
only while one of its sessions draws a status line or writes a log. An idle
host shows old or missing numbers, although the harness's own login could
answer at once. Issue #1087 asks World to read the limits through that login.

## What Changes

- The usage host program reads Claude's and Codex's limit windows through the
  login each harness already holds on that host, with the same account request
  the harness makes for its own usage view. It returns window lengths,
  percentages and reset times only.
- The credential is read into memory for one request on its own host and
  dropped. World never stores, logs, copies or sends it elsewhere, never writes
  the harness's login or settings files, and never refreshes a token.
- The reading is a new limit source (`claude-account`, `codex-account`) beside
  the status-line tap and session logs; the newest reading wins.
- A bounded schedule per host and harness: at most every five minutes after a
  reading and every fifteen after an answer without one, only while a usage
  read asks (fuel gauge, observatory, CLI), inside the existing host throttle.
- A login that must sign in again shows "Needs a sign-in", never zero or full.
- A testing-only `?usageFixture=signin` switch shows that state in the browser.

## Capabilities

### Modified Capabilities

- `world-usage`: subscription limits through the harness's own login.

## Impact

`server/src/usage/` (account read, host program, collector, service schedule,
validation), `shared/usage.ts` sources, `shared/usageLimitText.ts`, the usage
CLI, Town fuel, observatory and Board fuel texts, the browser usage fixture,
`docs/usage.md` and the world-usage notes. No new table, data file, setting or
dependency. Other harnesses keep their current limit sources or unsupported
reasons.
