import { HOVER_EDGE_GAP, useHoverPlacement } from "../hoverPlacement";
import type { Box } from "../visibleArea";

/** Cap a place card to the visible area, scrolling inside when it must. */
function fitCard(card: HTMLElement, area: Box) {
  const rect = card.getBoundingClientRect();
  const cardScale =
    card.offsetWidth > 0 && rect.width > 0 ? rect.width / card.offsetWidth : 1;
  for (const [axis, extent] of [
    ["width", area.right - area.left],
    ["height", area.bottom - area.top],
  ] as const) {
    const property = `--town-card-${axis}`;
    const value = `${Math.max(1, extent - HOVER_EDGE_GAP * 2) / cardScale}px`;
    if (card.style.getPropertyValue(property) !== value)
      card.style.setProperty(property, value);
  }
  // Overview summaries normally pass input through to Town. A constrained
  // summary needs its own pointer input so every clipped row is reachable.
  card.classList.toggle(
    "is-scrollable",
    card.scrollHeight > card.clientHeight ||
      card.scrollWidth > card.clientWidth,
  );
}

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
    fit: fitCard,
    key: built ? 1 : 0,
  });
}
