## Implementation

- [x] Shared setting, payload and status shapes (`shared/usagePing.ts`).
- [x] Service: channel, payload, consent, off switch, address, schedule with jitter, one attempt a day, silent failure (`server/src/service/usage-ping.ts`).
- [x] World setting `usagePing` through `world.command`, history and RPC schema; `usage_ping` published in `world.snapshot`.
- [x] Settings consent card and This World → Privacy page reading the replica.
- [x] `herdr-world config` keys `HERDR_WORLD_USAGE_PING` and `HERDR_WORLD_USAGE_PING_URL`.
- [x] Tests: fresh install sends nothing; No and Ask later send nothing; Yes sends the previewed payload to a local fake endpoint; off switch and setting off; no address; a cross-view case (every browser and the CLI history agree).
- [x] Storage catalog, README and SECURITY "What World sends", notes.

## Acceptance

- [ ] Independent review of the design and of `settings.json` as the store.
- [ ] Owner picks a collector (Owner steps in the proposal).
