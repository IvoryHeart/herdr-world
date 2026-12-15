## 1. Town

- [x] 1.1 Hide Town's canvas while its GPU context is lost; show it again on restore.
- [x] 1.2 Replace the canvas and renderer when the context is not restored within `TOWN_CONTEXT_RECOVERY_MS`, or at once when a hidden tab with a lost context is shown; never while hidden.
- [x] 1.3 Unit tests for the recovery watch; browser tests that read Town's drawn pixels after a restored loss, a loss never restored, a loss while hidden and a browser eviction.
