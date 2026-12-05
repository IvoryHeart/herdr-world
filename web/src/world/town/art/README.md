# Fixed Town ground

`townGroundImages.ts` paints `townWildPlan()`, `townSeaPlan()` and `townSeaPlan(true)` once per page. These fixed periods contain no World data. Their accelerated painter copies cached tile pixels into one image buffer, then draws the marks and objects with the existing painter. Dynamic ground retains native tile drawing.

The native browser check compares every RGBA byte with the original native painter, requires fewer native draws for each period, and verifies page reuse:

```sh
bun run test web/src/world/TownGroundImages.browser.test.ts
```

For diagnostic PNGs of the reference painters under `.agents/town-ground-painters/`:

```sh
TOWN_GROUND_IMAGES_EXPORT=1 bun run test web/src/world/TownGroundImages.browser.test.ts
```

No generated artwork ships. The former 55 KB atlas exceeded the unchanged bundle budget after main grew; cached pixel copying preserves the drawing without adding an image asset. Build outputs and diagnostic PNGs stay ignored.
