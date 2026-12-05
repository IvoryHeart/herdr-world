## Why

The closed Observatory lit a window per harness from the larger of its working
agents and its live usage runs, while the open boards counted working agents.
An agent between turns with a live run, or a run on a host Town does not show,
made the outside show more than the inside (#1601, #1691).

## What Changes

- World derives one per-harness at-work count on the service: agents whose
  published status is `working`, by their published harness. Live usage runs
  no longer count. Agents on a stale host are `unknown`, so never at work.
- `world.snapshot` publishes each host's count as `coverage.at_work`; the
  shared `publishedAtWork` sums fresh hosts.
- `world.usage.analytics` returns the same sum as `at_work`, and
  `herdr-world usage` prints it as "At work now".
- The Observatory's lights and boards display that count; no view counts.

## Capabilities

### Modified Capabilities

- `world-usage`: one published at-work count shared by Town and the usage read.

## Impact

Service snapshot coverage, the shared status module, the usage read and CLI,
the browser World object and the Observatory consumers, with a cross-view test.
No persisted data, runtime integration or Quint model changes.
