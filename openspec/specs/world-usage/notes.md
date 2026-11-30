# world-usage notes

[Contract](spec.md). Navigation and usage guidance; contracts live in OpenSpec.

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
- `server/src/usage/projection.ts`
- `server/src/usage/projection.test.ts`
- `server/src/usage/`

**Pitfalls:**

- Missing or stale usage is distinct from zero; prices are estimates.
