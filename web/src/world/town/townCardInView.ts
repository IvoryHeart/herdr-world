import { useCallback, useLayoutEffect, useRef } from "react";
import { type Box, observeVisibleArea, visibleArea } from "../visibleArea";

const CARD_EDGE_GAP = 8;

/**
 * How far to move `card` so it sits inside `area`, `gap` from its edges. A
 * card larger than the area keeps its start (left or top) in view, so its
 * title and first lines are never the part cut off.
 * @internal Test seam.
 */
export function shiftInto(
  card: Box,
  area: Box,
  gap = CARD_EDGE_GAP,
): { x: number; y: number } {
  const axis = (start: number, end: number, min: number, max: number) => {
    const low = min + gap;
    const high = max - gap;
    if (end - start > high - low || start < low) return low - start;
    if (end > high) return high - end;
    return 0;
  };
  return {
    x: axis(card.left, card.right, area.left, area.right),
    y: axis(card.top, card.bottom, area.top, area.bottom),
  };
}

/**
 * Keeps a place card on screen (#1392). The card hangs from its plate or
 * table as its CSS says; when that puts any of it outside the visible area
 * (a table at the stage's left edge, a room behind the navigator or under
 * the top bar), `place` moves it inside with the CSS `translate` property,
 * which composes with the card's own transform. A hidden card still has its
 * layout, so it is placed before it shows. `place` runs when the card opens
 * or first builds its summary; call it too from whatever shows the card
 * without a render (a CSS hover, focus). Once built, a visible card also
 * follows camera, viewport and shell reveal events, without a Town render.
 */
export function useCardInView<T extends HTMLElement>(
  /** The card shows. */
  open: boolean,
  /** The card's contents are built (its size is final). */
  built: boolean,
) {
  const ref = useRef<T | null>(null);
  /** The local CSS shift now applied, to recover where the card hangs. */
  const shift = useRef({ x: 0, y: 0 });
  const place = useCallback(() => {
    const card = ref.current;
    if (!card || !card.isConnected) return;
    // `translate` is in the parent's units: undo the town's current zoom.
    const parent = card.parentElement;
    const zoom =
      parent && parent.offsetWidth > 0
        ? parent.getBoundingClientRect().width / parent.offsetWidth
        : 1;
    const scale = zoom > 0 ? zoom : 1;
    let rect = card.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const area = visibleArea(card);
    const cardScale =
      card.offsetWidth > 0 ? rect.width / card.offsetWidth : scale;
    for (const [axis, extent] of [
      ["width", area.right - area.left],
      ["height", area.bottom - area.top],
    ] as const) {
      const property = `--town-card-${axis}`;
      const value = `${Math.max(1, extent - CARD_EDGE_GAP * 2) / cardScale}px`;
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
    rect = card.getBoundingClientRect();
    const hung: Box = {
      left: rect.left - shift.current.x * scale,
      right: rect.right - shift.current.x * scale,
      top: rect.top - shift.current.y * scale,
      bottom: rect.bottom - shift.current.y * scale,
    };
    const screenShift = shiftInto(hung, area);
    const next = { x: screenShift.x / scale, y: screenShift.y / scale };
    if (
      Math.abs(next.x - shift.current.x) < 0.5 &&
      Math.abs(next.y - shift.current.y) < 0.5
    )
      return;
    shift.current = next;
    card.style.translate = next.x || next.y ? `${next.x}px ${next.y}px` : "";
  }, []);
  useLayoutEffect(() => {
    if (open || built) place();
  }, [open, built, place]);
  useLayoutEffect(() => {
    const card = ref.current;
    if (!card || (!open && !built)) return;
    return observeVisibleArea(card, () => {
      if (getComputedStyle(card).visibility !== "hidden") place();
    });
  }, [open, built, place]);
  return { ref, place };
}
