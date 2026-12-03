# world-usage notes

[Contract](spec.md), with the active [reset-ordering delta](../../changes/claude-usage-reset/specs/world-usage/spec.md).
Navigation and usage guidance; contracts live in OpenSpec.

**Surfaces:**

- Town fuel and expenses, Board facts and usage CLI.

**Code:**

- `web/src/world/usage/` (`usageStore.ts`: one `ServiceUsageRead` per usage
  request, shared by every view that shows it; Town's places read
  `world.usage.get` through it in `web/src/world/town/townPlaceUsage.ts`, with no
  cache of their own)
- `server/src/usage/analytics.ts`
- `server/src/usage/activity.ts`
- `shared/usageHarnesses.ts`
- `server/src/service/usage-analytics.ts`
- `server/src/features/usage/`
- `server/src/usage/analytics.test.ts`
- `server/src/usage/activity.test.ts`
- `server/src/rpc/usage.test.ts`
- `server/src/features/usage/cli.ts`, `server/src/features/usage/cli.test.ts` (feature-owned parsing, fixture, presentation and admitted analytics endpoint)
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
- `server/src/usage/`

**Pitfalls:**

- Missing or stale usage is distinct from zero; prices are estimates.

The collector progresses across refreshes; a large week can initially be partial.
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
