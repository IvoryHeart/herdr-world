## 1. Incremental collection

- [x] 1.1 Reproduce newest-only admission with a synthetic week above one read cap; the second refresh fails at 64 instead of 128 on the unchanged collector.
- [x] 1.2 Reuse the bounded week inventory within per-read parsing limits; collector regressions reach all 140 logs per token harness and read no unchanged transcript bytes.
- [x] 1.3 Verify append/removal, UTC rebuild, interrupted work, continuity sampling and exact bounded cache accounting in collector tests.
- [x] 1.4 Update usage bounds, capability navigation and Q38 consumer mappings; run the isolated synthetic preview command successfully.

## 2. Integration evidence

- [x] 2.1 Run the focused collector, worker/SSH, host, service, limits and context consumers: 88 cases pass.
- [x] 2.2 Validate the delta and all fourteen repository static checks; prepare the exact PR description for the delivery check.

## Workflow follow-up

- Push the committed candidate and open a ready PR on main for independent review and full CI.
- The dispatcher starts the preview and observes CI; the owner merges.
