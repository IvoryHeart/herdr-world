## Implementation

- [x] Built-in price list generated from LiteLLM's public price file and shipped in `server/src/usage/prices-builtin.json`.
- [x] Price book: built-in list, optional daily download with limits, last-good fallback and status; own rates from Settings or the older file entry.
- [x] World settings `usagePriceRates` and `usagePriceRefresh` through `world.command`, history and RPC schema.
- [x] Publish the price status in `world.snapshot` and on the usage read; browser replica decode.
- [x] City hall caveat with the price line, subscriber note and Price settings link; Settings → Usage prices page; usage CLI `Prices:` line.
- [x] Tests: missing, broken, oversized and timed-out downloads; switching off; own rates and the older entry; setting commands; cross-view agreement.
- [x] Storage catalog, usage guide, notes and upstream record.

## Acceptance

- [ ] Independent review, including approval of the new data file `usage-prices.json` and whether the daily download stays opt-in.
