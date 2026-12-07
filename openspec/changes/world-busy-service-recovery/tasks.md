## 1. Build

- [x] 1.1 Heartbeat busy grace with a "World is busy" status and a kept socket; resume probe keeps its deadline.
- [x] 1.2 Reconnect keeps shown World, Desk and Chat state and staggers catch-up reads.
- [x] 1.3 Chat loading state and bounded re-check of a bound pane's `no_session`, qualified by World's published evidence.
- [x] 1.4 Info logs for page socket open/close and a lost agent session.

## 2. Verify

- [x] 2.1 Unit tests for admission, socket logs, session-loss log and late-ping switch.
- [x] 2.2 Browser fixtures for a late ping and a bound pane through reconnect and spent re-checks.
- [ ] 2.3 Six tabs × 30 agents finish measurement on a preview (`bun run load:finishes`, docs/load-finishes.md). Open until the page shell leaves the legacy store (#1775): the 50 ms main-thread limit does not hold yet.
