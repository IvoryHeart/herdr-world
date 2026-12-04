# Fixed Town ground

Lossless pixels from `paintTownGroundPlan(townWildPlan())`, `townSeaPlan()` and `townSeaPlan(true)`. They contain no World data. The native browser check compares every RGBA byte and verifies page reuse:

```sh
bun run test web/src/world/TownGroundImages.browser.test.ts
```

After changing the deterministic painters, export their new PNGs (the comparison still runs and reports any old-image mismatch):

```sh
TOWN_GROUND_IMAGES_EXPORT=1 bun run test web/src/world/TownGroundImages.browser.test.ts
```

Run `python3 scripts/town-ground-images.py` from the repository root with Pillow available, then repeat the browser comparison. The generator deduplicates exact 8 px tiles and encodes their indexes in the atlas's bottom rows (R = low byte, G = high byte); `ground.json` gives the dimensions and offsets. The browser expands the original images once by copying RGBA pixels, avoiding procedural painting and thousands of canvas calls. The atlas is source artwork; build outputs and screenshots stay ignored.
