## 1. Placement

- [x] 1.1 Pack each machine's workspace clusters into aligned columns with even gaps; verify no overlaps and that a fresh placement equals a whole-board Tidy (`web/src/world/board/boardPlacement.test.ts`).
- [x] 1.2 Choose columns so the whole board nears the Board pane's aspect ratio on desktop and phone; verify a small board fits at a readable zoom and a one-machine board keeps its shape.
- [x] 1.3 Leave placed and pinned cards where they are when a machine or workspace joins.
- [x] 1.4 Keep room for each workspace's overview card, so the zoomed-out overview has no overlaps (phone `renders, places and drags`).
- [x] 1.5 Keep the roomy two-column grid past the culling threshold, so the dense overview mounts as few cards as before (`ConcurrentContexts` card ceilings).

## 2. Board

- [x] 2.1 Pass the Board pane's aspect ratio to placement and Tidy.
- [x] 2.2 Browser check: a small fixture board fits one 1440×900 screen at the default zoom with no overlaps (`web/src/world/BoardView.browser.tsx`).
