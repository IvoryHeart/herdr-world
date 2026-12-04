## Context

See proposal.md. The page already shares acquisition stores and caches landscape canvases after painting them, but cold startup still runs that painting and subscribes hidden consumers before Town is usable.

## Decisions

- A page-scoped startup admission gate delays shared read subscriptions until native Town raster submission crosses a browser paint. It holds no World facts. Other initial routes remain immediate; navigation away and renderer failure release it. Cancelled subscriptions cannot start later.
- Keep on-demand shell mounts at their existing owners. Preserve the stacked base's memoized World view and agent-window isolation.
- Reuse deterministic fixed ground artwork as one deduplicated lossless tile atlas. Expand each fixed image once through typed RGBA copies; changing layouts still paint their own ground. One demand-loaded shell entry prevents closed navigator/Inspector/greeting code from creating a separate shared chunk for every body.
- A production-entry browser case holds heavy synthetic replies until Town paints, opens the Town center, and asserts request/byte counts. No timing budget or protocol change. A separate report recipe records five cold loads per CPU rate with 2 s simulated upstream latency.

## Risks / Trade-offs

- Missing renderer completion could strand reads → release on renderer failure and route change; test cancellation and non-Town startup.
- Lazy shell mounts could affect reveal behavior → focused reveal regression and existing shell/browser coverage.
- Cached art could drift → exact pixel comparison against its deterministic painter.

## Migration Plan

No data migration. Roll back this change to restore eager startup. CI owns full static, browser and verification acceptance; focused native-browser and unit tests provide local evidence.
