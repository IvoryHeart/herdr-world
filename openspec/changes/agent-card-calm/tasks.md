## 1. Card

- [x] 1.1 Top row with Next and close; status and room only (`web/src/world/spatial/peek/TownPeek.tsx`).
- [x] 1.2 Bottom row with the state's action and Mark reviewed; ⋯ holds the rest (`web/src/world/spatial/peek/peekActions.ts`, `peekActions.test.ts`).
- [x] 1.3 Reserved four-line reply box; phone sheet 16 px margins, 40 px controls (`townPeek.css`).
- [x] 1.4 Also here line per desk mate; usage dot on ⋯.

## 2. Tests

- [x] 2.1 `web/src/world/CoreViewOnly.browser.tsx`: rows inside the card and the screen at five viewports including 390 px; ⋯ opens inside it.
- [x] 2.2 `web/src/world/town/TownCanvas.browser.tsx`: Next on the top row, Open terminal under ⋯, the card does not move when its reply changes.
- [x] 2.3 `web/src/world/isles/IslesLayer.dom.test.ts`: Open chat first on the bottom row, Open terminal first under ⋯.
