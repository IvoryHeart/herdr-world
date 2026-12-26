## Why

Town's map could turn blank until a page reload, with its signs, labels and
controls still in place (#1815). The browser had taken Town's GPU context
away: Chrome evicts the oldest WebGL context when too many are active across
tabs, and under GPU memory pressure. Pixi asks the browser to restore a lost
context and rebuilds its GPU resources when it comes back, but an evicted
context may never come back.

## What Changes

- While its context is lost, Town hides its canvas, so the stage shows
  Town's ground colour and never a white or blank page.
- A restored context draws Town again on the same canvas.
- A context not restored within two seconds, or still lost when a hidden tab
  is shown again, is replaced: Town builds a new canvas and renderer and
  draws again where the camera was, with no reload. A hidden tab never
  builds one.

## Impact

- Code: `web/src/world/town/townContextRecovery.ts`, `townRenderer.ts`,
  `TownCanvas.tsx`, `townDiagnostics.ts`.
- Tests: `townContextRecovery.test.ts`;
  `TownCanvas.context.quick.browser.test.ts` with `townContextLoss.browser.ts`
  (lost then restored, never restored, lost while hidden, and evicted by the
  browser itself), each checking Town's drawn pixels.
- Town's frame budgets are unchanged: nothing runs per frame.
