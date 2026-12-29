## Why

City expenses showed no dollars on a fresh World: estimates needed a
hand-edited per-install price table in `settings.json`. Issue #1890 asks for
standard prices that every install has from the start, an optional daily
refresh from a public list, and your own rates set in Settings.

## What Changes

- Ship a built-in price list with each release for the models World reads
  usage for (Claude, OpenAI/Codex, Gemini and the other published harness
  providers), generated from LiteLLM's MIT-licensed public price file by
  `scripts/usage-prices-builtin.ts`.
- Add an opt-in daily download of the same file: a fixed URL, no credentials,
  16 MiB and 60 second limits, format validation; a failure keeps the last good
  list and is reported with its date. Off by default.
- Your own rates (World setting `usagePriceRates`) beat both lists; the older
  `custom.world_usage_prices_v1` entry keeps working until rates are saved.
  The download switch is World setting `usagePriceRefresh`. Both change
  through `world.command` and are recorded in World's history.
- World publishes the price status (`usage_prices` in `world.snapshot`, and
  `prices` on the usage read) so City hall, Settings → Usage prices and the
  usage CLI show one list, its date, your own rates and a failed download.
- One line for subscribers: on a flat plan the dollars are what the use would
  cost at API prices.

## Capabilities

### Modified Capabilities

- `world-usage`: honest prices now come from a built-in list, an optional
  daily list and your own rates.

## Impact

`server/src/usage/` (price book, list converter, built-in list), the usage
service and analytics read, World's setting commands and RPC schema, the
browser replica, City hall's expense board, a new Settings page and the usage
CLI. New persisted data: two `settings.json` `ui` keys and the data file
`usage-prices.json` (the kept download), listed in the storage catalog; the
new data file needs approval in review. No change to reported cost, which
stays apart from estimates.
