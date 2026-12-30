# world-usage notes

[Contract](spec.md), with the active [reset-ordering delta](../../changes/claude-usage-reset/specs/world-usage/spec.md),
[account-limits delta](../../changes/harness-account-limits/specs/world-usage/spec.md)
[remote runtime read delta](../../changes/usage-remote-runtime-read/specs/world-usage/spec.md)
and [price list delta](../../changes/usage-price-list/specs/world-usage/spec.md).
Navigation and usage guidance; contracts live in OpenSpec. Proposed, not built: [towns-per-host](../../changes/towns-per-host/specs/world-usage/spec.md): limits through the host's own World where one runs there, and opaque account ids.

**Surfaces:**

- Town fuel and expenses, Board facts and usage CLI.

**Code:**

- `server/src/usage/claude-tap.ts`, `folders.ts`, `validation.ts`, `service.ts`, `host.ts` and `core.ts` keep one scheduled batch per host and harness with separate readings and sign-in outcomes per configuration. A non-default macOS login with no readable credentials remains unknown. Remote reads use account and log sources only.
- `shared/usage.ts`, `usageLimitText.ts`, `usageDerived.ts`, `web/src/world/town/townLimits.ts`, `TownSummaryPanel.tsx`, `TownFuelGauge.tsx` and `web/src/world/board/BoardFacts.tsx` show the same labels as `herdr-world usage`.

- `server/src/usage/folders.ts`, `server/src/usage/collector-types.ts`, `server/src/usage/collector.ts`, `server/src/usage/host-fs.ts`, `server/src/usage/program.ts`, `server/src/usage/remote-reader.ts` and `server/src/usage/account.ts` read discovered roots in one bounded collection. Copies share session and response identity. `server/src/usage/collector.test.ts` and `server/src/usage/remote-reader.test.ts` exercise the local worker and runtime hosts.

- `web/src/world/usage/` (`usageStore.ts`: one `ServiceUsageRead` per usage
  request, shared by every view that shows it; Town's places read
  `world.usage.get` through it in `web/src/world/town/townPlaceUsage.ts`, with no
  cache of their own)
- `server/src/usage/analytics.ts` (`retainedTotal`: the total's tokens and
  estimate from the read's retained summary for the scope, so the CLI agrees
  with Town when detail was clipped; `unpriced_records` on every metric set).
  Partly priced totals (#1918): `totals.ts` `usageTotal` sums priced rows,
  `USAGE_UNPRICED_NOTE` in `shared/usagePrices.ts`; Town's `townCostText` and
  `townShortCost` ("$X+" on folded signs and room rows) in
  `web/src/world/town/townExpenses.ts`; the cross-view "partly priced usage"
  case.
- Prices (#1890): `server/src/usage/price-book.ts` (`UsagePriceBook`: the
  built-in list `prices-builtin.json`, the opt-in daily download kept in
  `usage-prices.json`, your own rates from World setting `usagePriceRates` or
  the older `custom.world_usage_prices_v1`, and the status), `price-list.ts`
  (the fixed LiteLLM URL, limits and converter), `totals.ts`
  (`estimateUsage`: own rates, then the list), `shared/usagePrices.ts`
  (rates, settings, name lookup, `usagePriceText`, the subscriber note) and
  `scripts/usage-prices-builtin.ts` (regenerates the built-in list). World
  publishes the status as `usage_prices` (`server/src/service/world-commands.ts`)
  and on the usage read (`prices`); the settings change through
  `server/src/world/setting-commands.ts`. Views: City hall's caveat and Price
  settings button (`web/src/world/town/TownExpenseBoards.tsx`,
  `townPriceCaveat` in `townExpenses.ts`), Settings → Integrations → Usage
  prices (`web/src/world/usage/UsagePricesPage.tsx`,
  `usagePriceCommands.ts`, `usagePrices.settings.tsx`) and the CLI's
  `Prices:` line (`server/src/features/usage/cli.ts`). Tests:
  `server/src/usage/price-book.test.ts`, the "usage prices" case in
  `server/src/world/world-cross-view.test.ts`,
  `web/src/world/usage/usagePrices.test.tsx`.
- `shared/usageComputers.ts` combines the usage service's deduplicated
  rollups by published host for Town and Board. It sums current readings
  before rounding; a computer's estimate sums its priced rows and `unpriced`
  says some models were left out (change `usage-partial-prices`, #1918).
- `shared/usageDerived.ts`, `shared/usageDerived.test.ts`: what World derives
  once from the read for every view and the CLI (`usageDerive` in
  `analytics.ts`, before rows are clipped): each limit window's pace
  (`paces`: even use now and a verdict; a stale reading or one without a
  reset is `unknown`), each run's item, fixer round, flags, liveness and
  context fill, and `runs` (the run count with `total_tokens` summed — unknown
  when none was read, partial when some was, never zero — which the
  observatory's plaque and `usage` in the CLI print; by role and runs at once per harness and for
  every harness together, as one overlap, per UTC hour over the last 24
  hours, with the window's busiest hour, and `reach`: per harness, how far
  back the bounded log reader read, summed over hosts by `usageReach` from
  each source's `logs`); plus the wording helpers
  (`usagePaceText`, `usageFlagText`, `usageRoleLabel`, `usageReachText`,
  `usageRunList`, `usageRunForPane`) every view and `cli.ts` print with.
- How far back the logs were read: `server/src/usage/collector.ts` records
  per harness the window's logs it read and left unread (a log it could not
  parse is unread), `since` (the newest log left unread: every log after it
  was read) and `listed` (false when the walk's visit, depth or deadline cut
  it); `validation.ts` checks the source's `logs`, `service.ts` keeps it.
  Test: "each harness says how far back its logs were read" in
  `collector.test.ts`. The reader's bounds stay those in `docs/usage.md`.
- `shared/usageRunGroups.ts`: a run read's `runs.groups` (day, agent,
  project, room): the service's group rows for each grouping (`groups` on
  the read, from the same grouping as `group_by` reads, pull requests
  included) joined to the runs by `usageRunDimension`; a group without facts
  is unknown, never zero. `usageClipRows` keeps groups to the runs kept.
- Who is at work: World's one count per harness, `publishedAtWork` in
  `shared/agentStatus.ts`. The rule: an agent is at work when World publishes
  its status `working`; a stale host's agents are `unknown`, so none is at
  work. A usage run's `live` (answered in the last ten minutes) is not at
  work: it would count an agent between turns. The service counts each host's
  agents by the harness name it publishes (`coverage.at_work` in
  `topologyCoverage`, `server/src/world/snapshot-records.ts`) in
  `world.snapshot`. The browser reads it as the World object's
  `coverage.atWork` (`web/src/world/worldObject.ts`, `worldFilters.ts`). The
  usage read copies the same counts from the same topology (`usageAtWork`,
  `server/src/usage/service.ts`) into `at_work`, which `usage` in the CLI
  prints as "At work now". The observatory's lit windows
  (`townObservatoryAtWork`, `townObservatoryModel.ts`) and its open boards'
  "N at work" (`townLimitsHall`, `townObservatoryInsideModel.ts`) show this
  count and never count by themselves. A board stands Town's own figures only
  up to that count. Test: the "at work" case in
  `server/src/world/world-cross-view.test.ts`.
- Views: Town's observatory (`web/src/world/town/TownObservatoryInside.tsx`),
  agent cards and peeks (`web/src/world/usage/AgentUsageLine.tsx`) and
  Apartments residents (`web/src/world/usage/ResidentUsageLine.tsx`) only
  lay these out; every usage line opens the observatory's This week
  (`web/src/world/usage/usageOpener.ts`). The Usage lens is retired.
- One read across views and the CLI: the usage case in
  `server/src/world/world-cross-view.test.ts`.
- Frame budget: the observatory case in
  `web/src/world/town/TownFrameBudget.browser.test.ts` (performance lane,
  `bun run test:performance`) opens the observatory from its sign onto Limits
  and grows This week over the Town scale page
  (`web/src/world/testing/town-scale/TownScale.browser.tsx`) with
  `?usageFixture=many`.
- `server/src/usage/activity.ts`
- `shared/usageHarnesses.ts`
- `server/src/service/usage-analytics.ts`
- `server/src/features/usage/`
- `server/src/usage/analytics.test.ts`
- `server/src/usage/activity.test.ts`
- `server/src/rpc/usage.test.ts`
- `server/src/features/usage/cli.ts`, `server/src/features/usage/cli.test.ts` (feature-owned parsing, fixture, presentation and admitted analytics endpoint); `withPaceWords` adds the Observatory's words and tone to each pace
- `server/src/usage/collector.ts` (generation-owned host cache; unchanged
  numeric results leave each refresh's parsing slots for the remaining week)
- `server/src/usage/collector.test.ts` (seven-day backfill across all token
  harnesses, per-read caps, append/removal, UTC rebuild and interrupted recovery)
- `server/src/usage/testing/week.fixture.ts`, `scripts/preview-usage-week.ts`
  (isolated offline busy-week fixture; no live runtime or transcript access)
- `server/src/usage/projection.ts`
- `server/src/usage/projection.test.ts`
- `server/src/usage/claude-tap.ts`, `server/src/usage/claude-tap.test.ts`
  (host-owned Claude limit file; receive-time ordering under the existing lock)
- `quint/claude-tap-lock.qnt`, `quint/claude-tap-lock.ts`,
  `quint/claude-tap-lock-verification.ts`, `quint/claude-tap-lock.test.ts`
  (publication/recovery schedules, including a same-window usage reset)
- `shared/testing/claude-tap-lock-fixture.ts`,
  `web/src/testing/ClaudeTapLockFixture.tsx` (testing-only browser walkthrough:
  open `?claudeTapLockFixture`, then click **Accept same-window reset**)
- `server/src/usage/account.ts`, `server/src/usage/account.test.ts` (limits
  through the harness's own login: Claude's and Codex's account request,
  numbers only; embedded in the local worker program, `program.ts`; marker-leak
  proof under Bun and Node)
- Remote hosts (#1734): `server/src/usage/remote-reader.ts` runs the collector
  and account read in World, with World's own parser cache per runtime
  generation and the status-line cache off (`statusLine: false`).
  For remote JSONL logs, `server/src/usage/collector.ts` fingerprints the
  start and last committed bytes while parsing. Saving the partial count at
  the deadline needs no extra host read. The next pass reads up to 4 KiB of
  overlap before continuing at the next record. A changed log still needs
  matching samples before an append can reuse the count. The slow-read and
  rewrite cases in `server/src/usage/collector.test.ts` cover this.
  `server/src/usage/host-fs.ts` is the host file port (`coreUsageHost`:
  `machine.exec` argv and `file.read`; `commandUsageHost`: one quoted `sh`
  command per fact over the TUI connection's SSH; one `find … -exec stat`
  listing per root, GNU/busybox and BSD `stat`; byte ranges of at most 4 MiB
  through the fixed `READ_VERIFIED` script, which opens the file once and runs
  `dd` only when that descriptor is the verified file. BSD `stat` checks the
  descriptor on standard input because a macOS `/dev/fd` path can have a
  different identity. GNU and BusyBox `stat` use the descriptor path);
  `server/src/usage/host-account.ts` makes the account request on the host
  (fixed `ACCOUNT_REQUEST` script: token from the login into `curl -H @-`),
  World's `fetch` only where the host has no `curl`. Both reuse
  #1654's `server/src/agent/harness-access.ts` and `CoreClient.hostFiles`.
  Wiring: `server/src/usage/core.ts`, `server/src/connections/runtime.ts`.
  Test: `server/src/usage/remote-reader.test.ts` (a host with only `sh`, over
  both runtimes; host-side request and the no-`curl` fallback; signed out;
  secret markers; a link swapped in after the check; a 9 MiB JSON in ranges;
  BSD `stat`; Windows refused).
- `server/src/usage/reader.ts`, `server/src/usage/host.ts`: the local worker
  reader, or the remote reader for a remote host
- `server/src/usage/service.ts` (account schedule per host scope and harness:
  five minutes after a reading, fifteen after an answer without one; newest
  source wins; account numbers after a failed refresh are stale; a sign-in
  answer makes every older reading stale and sets its `needs_sign_in`; a
  Codex keyring or memory login is `unsupported` with a fixed reason)
- `shared/usageLimitText.ts` (source names, the CLI's limit line and
  `usageLimitReason`, the one place "Needs a sign-in" is worded from
  `needs_sign_in`; no view reads it from a reason's text)
- `web/src/world/usage/usageFixture.ts` (testing-only `?usageFixture=signin`:
  Claude needs a sign-in, Codex from its account read); its switch and the
  Usage store's client are `web/src/world/usage/usageFixtureSwitch.ts`, which
  loads the synthetic data only while the switch is on, keeping it out of
  World's startup load
- `server/src/usage/`

**Pitfalls:**

- Missing or stale usage is distinct from zero; prices are estimates.
- Reported cost (the harness's) and estimated cost (list prices) stay
  apart: `reported_cost_usd` and `estimated_cost_usd`, never summed.

The collector progresses across refreshes, and one refresh runs up to eight
passes while each reads further back (`server/src/usage/service.ts`); a large
week can initially be partial. Discovery lists up to 32,768 entries per harness.
The private cache holds up to 8,192 files within 32 MiB. Daily verification,
runtime replacement and restart rebuild it. Read and response bounds still apply;
see [usage bounds and the offline fixture](../../../docs/usage.md#privacy-limits-and-lifetime).
The observatory and CLI consume the same service observation.

Claude limit percentages may drop after a manual reset or credits without a new
window end. The newest tap receive time wins; a delayed older tap cannot refresh
or replace it. Existing Claude sessions keep their launch-time tap code and must
restart to use this fix. Equal millisecond receive times follow lock order. Without
a provider reading timestamp, a later-arriving cached provider value cannot be
distinguished from a new reading. Window rollover protection remains in place.

Account reads run only inside a usage read (fuel gauge, observatory, CLI), so
an idle World never asks. A Claude login that has expired reads "needs a
sign-in" without a request; World never refreshes it. On macOS without
`CLAUDE_CONFIG_DIR`, Claude's login comes from its keychain item. Codex's
`cli_auth_credentials_store` decides whether `auth.json` is its login: World
does not read Codex's keyring, so a keyring, memory-only or keyring-backed
`auto` login reads "not available" with that reason, never "needs a sign-in".
