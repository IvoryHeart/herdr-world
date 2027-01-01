import { useCallback, useLayoutEffect, useRef } from "react";
import { type Box, observeVisibleArea, visibleArea } from "./visibleArea";

/**
 * The one placement rule for every hover card and tooltip in Town and the
 * World views (#2005). A card hangs on its usual side of what it describes;
 * when it does not fit there inside the visible area (the window, less
 * clipping stages, the top bar, the navigator and Zen's dock: visibleArea.ts)
 * or would sit under an open floating window, it flips to the side with the
 * most room (below, left or right), then shifts along that edge so it stays
 * fully visible. A card bigger than the room anywhere keeps its start (title,
 * first rows) in view.
 */

/** A side of the anchor a card can sit on. */
export type HoverSide = "top" | "bottom" | "left" | "right";

/** Space kept between a card and the visible area's edges. */
const HOVER_EDGE_GAP = 8;

/** Shared floating windows (windows/WindowSurface.tsx): cards keep clear. */
const FLOATING_WINDOWS = ".world-managed-window";

const OPPOSITE: Record<HoverSide, HoverSide> = {
  top: "bottom",
  bottom: "top",
  left: "right",
  right: "left",
};

const isVertical = (side: HoverSide) => side === "top" || side === "bottom";

/**
 * How far to move `card` so it sits inside `area`, `gap` from its edges. A
 * card larger than the area keeps its start (left or top) in view, so its
 * title and first lines are never the part cut off.
 * @internal Test seam.
 */
export function shiftInto(
  card: Box,
  area: Box,
  gap = HOVER_EDGE_GAP,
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

/** Clamp a span's start into [low, high], keeping its start when too long. */
const clampSpan = (start: number, extent: number, low: number, high: number) =>
  extent > high - low ? low : Math.min(Math.max(start, low), high - extent);

/** Where a card goes, as `placeBeside` decides. */
export type HoverPlacement = {
  left: number;
  top: number;
  side: HoverSide;
  /** The whole card fits on `side` without covering an obstacle. */
  fits: boolean;
};

/**
 * Where a card of `size` sits beside `anchor` (client pixels): on `side`
 * when it fits there, else on the side with the most room left over, among
 * the other three; when no side fits, on the side that comes closest, held
 * inside `area` with its start in view. Along its edge the card keeps
 * `cross` (its left for top or bottom, its top for left or right) on its
 * usual axis, or centres on the anchor, then shifts to stay inside `area`.
 * An obstacle (an open floating window) beyond the anchor on a side ends
 * that side's room where the card's band would meet it; one over the
 * anchor itself is ignored. An anchor outside `area` (a top bar button,
 * a navigator row) still gets a card fully inside it, past the chrome.
 * @internal Test seam.
 */
export function placeBeside({
  anchor,
  size,
  area,
  side,
  obstacles = [],
  offset = HOVER_EDGE_GAP,
  gap = HOVER_EDGE_GAP,
  cross,
}: {
  anchor: Box;
  size: { width: number; height: number };
  area: Box;
  side: HoverSide;
  obstacles?: readonly Box[];
  /** Distance between the anchor and the card. */
  offset?: number;
  /** Distance kept from the area's edges and from obstacles. */
  gap?: number;
  cross?: number;
}): HoverPlacement {
  const midX = (anchor.left + anchor.right) / 2;
  const midY = (anchor.top + anchor.bottom) / 2;
  const blocking = obstacles.filter(
    (box) =>
      !(box.left <= midX && midX <= box.right) ||
      !(box.top <= midY && midY <= box.bottom),
  );
  const candidate = (on: HoverSide) => {
    const vertical = isVertical(on);
    const crossExtent = vertical ? size.width : size.height;
    const need = vertical ? size.height : size.width;
    const crossLow = (vertical ? area.left : area.top) + gap;
    const crossHigh = (vertical ? area.right : area.bottom) - gap;
    const centred = (vertical ? midX : midY) - crossExtent / 2;
    const start = clampSpan(
      cross !== undefined && vertical === isVertical(side) ? cross : centred,
      crossExtent,
      crossLow,
      crossHigh,
    );
    const band = (box: Box) =>
      vertical
        ? box.left < start + crossExtent && start < box.right
        : box.top < start + crossExtent && start < box.bottom;
    const inBand = blocking.filter(band);
    let room: number;
    let main: number;
    if (on === "top") {
      let limit = area.top + gap;
      for (const box of inBand)
        if (box.top < anchor.top) limit = Math.max(limit, box.bottom + gap);
      const end = Math.min(anchor.top - offset, area.bottom - gap);
      room = end - limit;
      main = room >= need ? end - need : limit;
    } else if (on === "bottom") {
      let limit = area.bottom - gap;
      for (const box of inBand)
        if (box.bottom > anchor.bottom) limit = Math.min(limit, box.top - gap);
      const begin = Math.max(anchor.bottom + offset, area.top + gap);
      room = limit - begin;
      main = room >= need ? begin : Math.max(area.top + gap, limit - need);
    } else if (on === "left") {
      let limit = area.left + gap;
      for (const box of inBand)
        if (box.left < anchor.left) limit = Math.max(limit, box.right + gap);
      const end = Math.min(anchor.left - offset, area.right - gap);
      room = end - limit;
      main = room >= need ? end - need : limit;
    } else {
      let limit = area.right - gap;
      for (const box of inBand)
        if (box.right > anchor.right) limit = Math.min(limit, box.left - gap);
      const begin = Math.max(anchor.right + offset, area.left + gap);
      room = limit - begin;
      main = room >= need ? begin : Math.max(area.left + gap, limit - need);
    }
    const fits = room >= need && crossExtent <= crossHigh - crossLow;
    return {
      left: vertical ? start : main,
      top: vertical ? main : start,
      side: on,
      fits,
      spare: room - need,
    };
  };
  const order: HoverSide[] = [
    side,
    OPPOSITE[side],
    ...(isVertical(side)
      ? (["left", "right"] as const)
      : (["bottom", "top"] as const)),
  ];
  const candidates = order.map(candidate);
  const usual = candidates[0]!;
  let best = usual;
  if (!usual.fits) {
    const fitting = candidates.filter((option) => option.fits);
    for (const option of fitting.length ? fitting : candidates)
      if (option.spare > best.spare || (!best.fits && option.fits))
        best = option;
  }
  return { left: best.left, top: best.top, side: best.side, fits: best.fits };
}

/**
 * The largest a card may be inside `area`, in its own CSS pixels, keeping
 * `gap` from each edge: `scale` is how many screen pixels one of its pixels
 * covers (the camera's zoom), so a zoomed card is capped in screen pixels.
 * @internal Test seam.
 */
export function fitExtent(area: Box, scale = 1, gap = HOVER_EDGE_GAP) {
  const by = scale > 0 ? scale : 1;
  return {
    width: Math.max(1, area.right - area.left - gap * 2) / by,
    height: Math.max(1, area.bottom - area.top - gap * 2) / by,
  };
}

/**
 * Caps a card to the visible area, a `fit` for useHoverPlacement: a card can
 * be no bigger than the room it is placed in, so no shift is left that
 * would hide part of it. It sets `--hover-fit-width` and
 * `--hover-fit-height`, which the card's CSS takes as its largest size, and
 * marks it `is-scrollable` when its content then overflows, so its CSS lets
 * it scroll and take the pointer and every row stays reachable.
 */
export function fitToArea(card: HTMLElement, area: Box) {
  const rect = card.getBoundingClientRect();
  const scale =
    card.offsetWidth > 0 && rect.width > 0 ? rect.width / card.offsetWidth : 1;
  const extent = fitExtent(area, scale);
  for (const axis of ["width", "height"] as const) {
    const property = `--hover-fit-${axis}`;
    const value = `${extent[axis]}px`;
    if (card.style.getPropertyValue(property) !== value)
      card.style.setProperty(property, value);
  }
  card.classList.toggle(
    "is-scrollable",
    card.scrollHeight > card.clientHeight ||
      card.scrollWidth > card.clientWidth,
  );
}

/** The open floating windows, other than one holding `element`. */
export function floatingWindowBoxes(element: Element): Box[] {
  return [...document.querySelectorAll<HTMLElement>(FLOATING_WINDOWS)]
    .filter((frame) => !frame.contains(element))
    .filter((frame) => {
      const style = getComputedStyle(frame);
      return style.display !== "none" && style.visibility !== "hidden";
    })
    .map((frame) => frame.getBoundingClientRect())
    .filter((rect) => rect.width > 0 && rect.height > 0)
    .map((rect) => ({
      left: rect.left,
      top: rect.top,
      right: rect.right,
      bottom: rect.bottom,
    }));
}

/**
 * Which side of `anchor` a card hangs on where its CSS puts it, and how far
 * from it; null when it hangs over the anchor (it is shifted only).
 */
function hungSide(
  hung: Box,
  anchor: Box,
): { side: HoverSide; offset: number } | null {
  if (hung.bottom <= anchor.top + 1)
    return { side: "top", offset: anchor.top - hung.bottom };
  if (hung.top >= anchor.bottom - 1)
    return { side: "bottom", offset: hung.top - anchor.bottom };
  if (hung.right <= anchor.left + 1)
    return { side: "left", offset: anchor.left - hung.right };
  if (hung.left >= anchor.right - 1)
    return { side: "right", offset: hung.left - anchor.right };
  return null;
}

function offsetOn(side: HoverSide, hung: Box, anchor: Box) {
  const offset =
    side === "top"
      ? anchor.top - hung.bottom
      : side === "bottom"
        ? hung.top - anchor.bottom
        : side === "left"
          ? anchor.left - hung.right
          : hung.left - anchor.right;
  return Math.max(0, offset);
}

const rectBox = (element: Element): Box => {
  const rect = element.getBoundingClientRect();
  return {
    left: rect.left,
    top: rect.top,
    right: rect.right,
    bottom: rect.bottom,
  };
};

export type HoverPlacementOptions<T extends HTMLElement> = {
  /** The card shows: it is placed now and follows layout while it does. */
  shown?: boolean;
  /**
   * Also place and follow while the pointer is over, or focus is in, the
   * card's parent: for a tooltip that CSS shows on hover or focus.
   */
  hover?: boolean;
  /**
   * What the card describes, in client pixels; the card's parent by default.
   * A zero-size box is a point (a peek beside where the pointer rests).
   */
  anchor?: (card: T) => Box | null;
  /**
   * The usual side. By default it is the side the CSS hangs the card on,
   * keeping the CSS alignment along that edge; a side given here centres the
   * card on the anchor along its edge.
   */
  side?: HoverSide;
  /** Distance from the anchor; by default as the card hangs. */
  offset?: number;
  /** Called with the visible area before each measure (a size cap). */
  fit?: (card: T, area: Box) => void;
  /** Placement inputs React renders (an anchor point): a change re-places. */
  key?: string | number;
};

/**
 * Places a hover card or tooltip by the shared rule. The card hangs where
 * its CSS (or its own left and top) put it; `place` moves it with the CSS
 * `translate` property, which composes with the card's own transform and is
 * undone before each measure, so the hung box is always recovered. It sets
 * `data-hover-side` to the side chosen. While shown (or hovered, with
 * `hover`), it follows camera moves, viewport changes, shell reveals and
 * floating windows opening, moving or closing (observeVisibleArea), with no
 * timer and no React render.
 */
export function useHoverPlacement<T extends HTMLElement>(
  options: HoverPlacementOptions<T> = {},
) {
  const ref = useRef<T | null>(null);
  /** The local CSS shift now applied, to recover where the card hangs. */
  const shift = useRef({ x: 0, y: 0 });
  const latest = useRef(options);
  latest.current = options;
  const place = useCallback(() => {
    const card = ref.current;
    if (!card || !card.isConnected) return;
    const { anchor, side, offset, fit } = latest.current;
    const area = visibleArea(card);
    fit?.(card, area);
    const rect = card.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    // `translate` is in the parent's units: undo any zoom above the card.
    const parent = card.parentElement;
    const zoom =
      parent && parent.offsetWidth > 0
        ? parent.getBoundingClientRect().width / parent.offsetWidth
        : card.offsetWidth > 0
          ? rect.width / card.offsetWidth
          : 1;
    const scale = zoom > 0 ? zoom : 1;
    const hung: Box = {
      left: rect.left - shift.current.x * scale,
      right: rect.right - shift.current.x * scale,
      top: rect.top - shift.current.y * scale,
      bottom: rect.bottom - shift.current.y * scale,
    };
    const target = anchor ? anchor(card) : parent ? rectBox(parent) : null;
    const hang = target
      ? side
        ? { side, offset: offset ?? offsetOn(side, hung, target) }
        : hungSide(hung, target)
      : null;
    let screen: { x: number; y: number };
    if (!target || !hang) {
      screen = shiftInto(hung, area);
      delete card.dataset.hoverSide;
    } else {
      const placed = placeBeside({
        anchor: target,
        size: { width: rect.width, height: rect.height },
        area,
        side: hang.side,
        obstacles: floatingWindowBoxes(card),
        offset: hang.offset,
        ...(side
          ? {}
          : { cross: isVertical(hang.side) ? hung.left : hung.top }),
      });
      screen = { x: placed.left - hung.left, y: placed.top - hung.top };
      if (card.dataset.hoverSide !== placed.side)
        card.dataset.hoverSide = placed.side;
    }
    const next = { x: screen.x / scale, y: screen.y / scale };
    if (
      Math.abs(next.x - shift.current.x) < 0.5 &&
      Math.abs(next.y - shift.current.y) < 0.5
    )
      return;
    shift.current = next;
    card.style.translate = next.x || next.y ? `${next.x}px ${next.y}px` : "";
  }, []);
  const { shown = false, hover = false, key } = options;
  useLayoutEffect(() => {
    if (shown) place();
  }, [shown, key, place]);
  useLayoutEffect(() => {
    const card = ref.current;
    if (!card) return;
    // A DOM without layout observers (a unit test's) places it once.
    const observable =
      typeof MutationObserver === "function" &&
      typeof ResizeObserver === "function";
    const follow = () => {
      if (!observable) {
        place();
        return () => {};
      }
      // An entry animation's transform skews the first measure.
      card.addEventListener("animationend", place);
      const stop = observeVisibleArea(card, () => {
        if (getComputedStyle(card).display !== "none") place();
      });
      return () => {
        card.removeEventListener("animationend", place);
        stop();
      };
    };
    if (shown) return follow();
    const trigger = card.parentElement;
    if (!hover || !trigger) return;
    let stop: (() => void) | null = null;
    const start = () => {
      stop ??= follow();
    };
    const end = (related: EventTarget | null) => {
      if (related instanceof Node && trigger.contains(related)) return;
      stop?.();
      stop = null;
    };
    const leave = () => {
      if (!trigger.contains(document.activeElement)) end(null);
    };
    const blur = (event: FocusEvent) => {
      if (!trigger.matches(":hover")) end(event.relatedTarget);
    };
    trigger.addEventListener("pointerenter", start);
    trigger.addEventListener("focusin", start);
    trigger.addEventListener("click", start);
    trigger.addEventListener("pointerleave", leave);
    trigger.addEventListener("focusout", blur);
    return () => {
      trigger.removeEventListener("pointerenter", start);
      trigger.removeEventListener("focusin", start);
      trigger.removeEventListener("click", start);
      trigger.removeEventListener("pointerleave", leave);
      trigger.removeEventListener("focusout", blur);
      stop?.();
    };
  }, [shown, hover, place]);
  return { ref, place };
}
