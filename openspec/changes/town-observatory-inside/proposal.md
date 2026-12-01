## Why

Town's observatory shows subscription limits on its sign, but everything
else about usage opens in the shared place window as the four-tab Usage lens
(Budget, Runs at once, Tokens, Breakdown). Usage is about the week and its
runs, which an observatory's sky can show, so it should be read inside the
building, in Town, instead of in a modal of tables.

## What Changes

- **The observatory opens in place** (Town requirement *Places that open in
  place*, change `agent-university`). Its first level is **the dome**, its
  second **the sky chart**. It no longer opens the place window. Its
  exterior, sign (5 h and week per harness, at-work badges) and lit tower
  windows keep today's art.
- **The dome: a gauge per harness.** Each harness World reads limits for
  (Claude and Codex today) gets a brass gauge: the 5-hour window on the inner
  ring, the week on the outer ring, a white tick where even use would be now,
  the percent used and the reset time on the dial, and the pace under it
  ("Runs out around 16:40, …", "On track to be used by the reset", "On pace
  to leave about 55% unused"). A harness at work with no reading gets a
  covered gauge marked "no reading" with why. Agents at work stand by their
  harness's gauge; pressing one opens its current run.
- **The sky chart grows upward.** **Open the sky chart** swells the dome into
  a planetarium over the building. Every run of the last seven days is a
  star: across is when it ran, height and size are its tokens, colour is its
  role, a ring marks a flagged run, and lines join fixer rounds on one item.
  Running agents pulse. **Stars by** regroups the stars by Day, Agent,
  Project or Room into labelled constellations with tokens and cost. The
  horizon is a skyline of runs at once over the last 24 hours, per harness.
  **Table**, **By role** and **What World can read** open as cards.
- **Same facts, one derivation.** The pace, each run's item, fixer round and
  flags, and hourly runs at once that the Usage lens derives in the browser
  today move into the shared usage read, so every view and the CLI that
  shows them says the same thing.
- **Close-up art.** The dome and sky are drawn as close-up art (style guide
  "Town art at every zoom", #1534) and agents inside are close-up characters
  (Town requirement *Town close-up agents*, change `town-closeup-agents`).

Nothing about what usage World reads, keeps or refuses changes: one
analytics read, read only, seven UTC days, limits only where a harness
persists them, estimated cost kept apart from reported cost, unknown never
shown as zero.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `world-surfaces/town`: the observatory opens in place, with the dome and
  the sky chart.
- `world-usage`: the shared usage read carries the pace, run items, fixer
  rounds, run flags and hourly runs at once.

## Impact

- Browser: `web/src/world/town/TownObservatory.tsx`, `TownUsageLens.tsx`,
  `townObservatoryModel.ts`, `townObservatory.css`, the observatory's close-up
  painter (new), `web/src/world/usage/` (UsageLens, UsageBreakdown,
  usageStore, usageModel, usageOpener), `web/src/world/PlaceWindow.tsx`
  (observatory leaves it), `web/src/world/town/townPlaces.ts` and Town place
  hit tests.
- Service: the usage analytics read (`server/src/usage/`) and
  `shared/usageAnalytics.ts` gain the derived fields; the CLI `usage` read
  (`server/src/features/usage/cli.ts`) prints them.
- No new persisted data. No new source of usage.
- Design only in this change; building follows approval.
