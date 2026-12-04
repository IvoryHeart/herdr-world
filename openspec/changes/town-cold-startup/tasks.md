## 1. Evidence and implementation

- [x] Inspect current main, stacked base and current startup causes with synthetic data.
- [x] Demonstrate a production-entry regression for eager heavy reads and hidden mounts.
- [x] Release background acquisition after first Town paint, with cancellation/failure/navigation coverage.
- [x] Reuse fixed landscape artwork and avoid hidden shell mounts and unnecessary first-commit layout.
- [x] Protect request/byte counts and retain on-demand interactions.

## 2. Delivery evidence

- [x] Record five cold loads at normal and 4x CPU for main, stacked base and candidate using one recipe.
- [x] Run focused gate/appearance/store regressions and native pixel/startup/parent isolation cases; verify quick/static constraints.
- [x] Update capability notes and prepare the ready-PR handoff for independent review and CI.

## 3. Asset headroom repair

- [x] Replace the atlas with cached tile pixel copying; retain exact raster and reuse checks, and pass the unchanged asset budget.
- [x] Repeat the five-load main/candidate recipe at normal and 4x CPU and record the final implementation's results.
