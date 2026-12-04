## Why

Town's observatory shows subscription limits on its sign, but everything
else about usage opens in the shared place window as the four-tab Usage lens
(Budget, Runs at once, Tokens, Breakdown). Usage is about the week and its
runs, which an observatory can show, so it should be read inside the
building, in Town, instead of in a modal of tables.

## What Changes

- **The observatory opens in place** (Town requirement *Places that open in
  place*, change `agent-university`). Its first level is **Limits**, its
  second **This week** (design v2, `screens/v2/README.md`). It no longer
  opens the place window. Its exterior, sign (5 h and week per harness,
  at-work badges) and lit tower windows keep today's art.
- **Limits: a board per harness.** Each harness with a limits reading
  (Claude and Codex today) gets a board on the hall wall with a row per
  window: "72% used", a straight bar with a white even-use line, the reset
  and one verdict ("Too fast: runs out about 23:58", "On pace: about 32% by
  the reset"). Colour means pace only. Harnesses without a limits reading
  share the Other harnesses board, with their tokens or time at work, never
  a gauge or 0%. Agents at work stand in front of their board; pressing one
  opens its current run.
- **This week grows upward.** The plaque or the tower opens one board: the
  week split by harness (Tokens or Time at work, top 4 plus Other), seven
  day bars, and what used the most by Work, Agent, Project or Room. Day
  bars and rows open their runs; **Table of every run** lists every run.
- **Same facts, one derivation.** The pace, each run's item, fixer round and
  flags, and hourly runs at once that the Usage lens derives in the browser
  today move into the shared usage read, so every view and the CLI that
  shows them says the same thing.
- **Close-up art.** The hall and tower are drawn as close-up art (style guide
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

- `world-surfaces/town`: the observatory opens in place, with Limits and
  This week.
- `world-usage`: the shared usage read carries the pace, run items, fixer
  rounds, run flags, hourly runs at once, and per harness the week's tokens
  and time at work per day, its share, and the harnesses not used.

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
