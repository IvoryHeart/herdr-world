import { fitToArea, useHoverPlacement } from "../hoverPlacement";

/**
 * Keeps a place card on screen (#1392) by the shared hover placement rule
 * (hoverPlacement.ts, #2005). The card hangs from its plate or table as its
 * CSS says; when it does not fit there (a room under the top bar, a table at
 * the stage's edge, beside an open window) it flips to the side with the
 * most room and shifts along that edge. A hidden card still has its layout,
 * so it is placed before it shows. It is placed when it opens or first
 * builds its summary, and while it shows (by `open`, or by hover or focus on
 * its plate) it follows camera, viewport, shell reveal and window events,
 * without a Town render. `place` places it at once from whatever shows it
 * without a render.
 */
export function useCardInView<T extends HTMLElement>(
  /** The card shows. */
  open: boolean,
  /** The card's contents are built (its size is final). */
  built: boolean,
) {
  return useHoverPlacement<T>({
    shown: open,
    hover: true,
    // Capped to the visible area; overview summaries normally pass input
    // through to Town, and a capped one scrolls and takes the pointer.
    fit: fitToArea,
    key: built ? 1 : 0,
  });
}
