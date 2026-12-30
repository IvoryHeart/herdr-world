## Implementation

- [x] Aggregate totals estimate their priced rows and count unpriced rows; null only when none is priced.
- [x] Analytics metrics carry `unpriced_records`; the analytics total reads the retained summary for its scope.
- [x] Town's boards, folded signs and room rows, the Board's host line and the usage CLI show partly priced estimates with "some models unpriced".
- [x] Tests: Town expenses and economy, usage CLI and analytics, and the cross-view "partly priced usage" case with clipped detail.
- [x] world-usage notes and the usage guide.

## Acceptance

- [ ] Full PR CI and independent review; archive after acceptance.
