import { useCallback, useLayoutEffect, useRef } from "react";

/**
 * A screen rectangle in CSS pixels (client coordinates).
 * @internal Test seam.
 */
export type Box = { left: number; top: number; right: number; bottom: number };

/** Space kept between a card and the edge of the visible area. */
const CARD_EDGE_GAP = 8;

/**
 * Chrome that can float over the Town: the navigator (an overlay in Zen, a
 * drawer on a phone), the top bar and Zen's view dock hanging from the top
 * edge. A card never sits under any of them.
 */
const COVERS = ".sidebar, .topbar, .zen-dock";

const boxOf = (rect: DOMRect | Box): Box => ({
  left: rect.left,
  top: rect.top,
  right: rect.right,
  bottom: rect.bottom,
});

const overlaps = (a: Box, b: Box) =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/**
 * The part of `area` clear of chrome covering its edges: a cover against the
 * left edge that runs down most of it (the navigator) moves the left edge to
 * its right side; a cover against the top edge (the top bar, Zen's dock)
 * moves the top edge below it. Covers elsewhere, or outside the area, change
 * nothing.
 * @internal Test seam.
 */
export function areaClearOf(area: Box, covers: readonly Box[]): Box {
  const clear = { ...area };
  for (const cover of covers) {
    if (!overlaps(cover, clear)) continue;
    const tall = cover.bottom - cover.top >= (clear.bottom - clear.top) / 2;
    if (cover.left <= clear.left + 1 && tall)
      clear.left = Math.max(clear.left, cover.right);
    else if (cover.top <= clear.top + 1)
      clear.top = Math.max(clear.top, cover.bottom);
  }
  return clear;
}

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
 * Where `element` can be seen: the window, narrowed by every ancestor that
 * clips its overflow (the Town's stage), less the chrome covering its edges.
 */
function visibleArea(element: Element): Box {
  let area: Box = {
    left: 0,
    top: 0,
    right: window.innerWidth,
    bottom: window.innerHeight,
  };
  for (let node = element.parentElement; node; node = node.parentElement) {
    const style = getComputedStyle(node);
    const clipX = style.overflowX !== "visible";
    const clipY = style.overflowY !== "visible";
    if (!clipX && !clipY) continue;
    const box = node.getBoundingClientRect();
    area = {
      left: clipX ? Math.max(area.left, box.left) : area.left,
      right: clipX ? Math.min(area.right, box.right) : area.right,
      top: clipY ? Math.max(area.top, box.top) : area.top,
      bottom: clipY ? Math.min(area.bottom, box.bottom) : area.bottom,
    };
  }
  const covers = [...document.querySelectorAll<HTMLElement>(COVERS)]
    .filter((cover) => !cover.contains(element))
    .filter((cover) => {
      const style = getComputedStyle(cover);
      return style.display !== "none" && style.visibility !== "hidden";
    })
    .map((cover) => boxOf(cover.getBoundingClientRect()))
    .filter((box) => box.right > box.left && box.bottom > box.top);
  return areaClearOf(area, covers);
}

/**
 * Keeps a place card on screen (#1392). The card hangs from its plate or
 * table as its CSS says; when that puts any of it outside the visible area
 * (a table at the stage's left edge, a room behind the navigator or under
 * the top bar), `place` moves it inside with the CSS `translate` property,
 * which composes with the card's own transform. A hidden card still has its
 * layout, so it is placed before it shows. `place` runs when the card opens
 * or first builds its summary; call it too from whatever shows the card
 * without a render (a CSS hover, focus). It measures only then, never on
 * every render of a busy town.
 */
export function useCardInView<T extends HTMLElement>(
  /** The card shows. */
  open: boolean,
  /** The card's contents are built (its size is final). */
  built: boolean,
) {
  const ref = useRef<T | null>(null);
  /** The screen shift now applied, to recover where the card hangs. */
  const shift = useRef({ x: 0, y: 0 });
  const place = useCallback(() => {
    const card = ref.current;
    if (!card || !card.isConnected) return;
    const rect = card.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const hung: Box = {
      left: rect.left - shift.current.x,
      right: rect.right - shift.current.x,
      top: rect.top - shift.current.y,
      bottom: rect.bottom - shift.current.y,
    };
    const next = shiftInto(hung, visibleArea(card));
    if (
      Math.abs(next.x - shift.current.x) < 0.5 &&
      Math.abs(next.y - shift.current.y) < 0.5
    )
      return;
    // `translate` is in the parent's units: undo the town's zoom on it.
    const parent = card.parentElement;
    const zoom =
      parent && parent.offsetWidth > 0
        ? parent.getBoundingClientRect().width / parent.offsetWidth
        : 1;
    const scale = zoom > 0 ? zoom : 1;
    shift.current = next;
    card.style.translate =
      next.x || next.y ? `${next.x / scale}px ${next.y / scale}px` : "";
  }, []);
  useLayoutEffect(() => {
    if (open || built) place();
  }, [open, built, place]);
  return { ref, place };
}
