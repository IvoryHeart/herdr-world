import {
  type CSSProperties,
  type DependencyList,
  type RefObject,
  useEffect,
  useState,
} from "react";
import { useMediaQuery } from "../../deskMediaQuery";
import { IN_PLACE_PHONE } from "../InPlaceChrome";
import { useStageSheet } from "../StageMoreButton";

export type PeekBounds = Pick<
  DOMRectReadOnly,
  "left" | "right" | "top" | "bottom"
>;

export type PeekAnchor = {
  x: number;
  y: number;
  /** A hover card must keep its source's live hit area clear. */
  avoid?: {
    bounds(): PeekBounds | null;
    subscribe(update: () => void): () => void;
  };
};

type Position = { left: number; top: number };

const GAP = 18;

function besideProtectedTarget(
  anchor: PeekAnchor,
  area: PeekBounds,
  source: PeekBounds,
  width: number,
  height: number,
  previous: Position | null,
): Position | null {
  const { left: x0, right: x1, top: y0, bottom: y1 } = area;
  const top = Math.max(y0, Math.min(anchor.y - height / 2, y1 - height));
  const left = Math.max(x0, Math.min(anchor.x - width / 2, x1 - width));

  // Keep a card already within the available space and clear of its target:
  // the source can move while the reader aims at the card's controls.
  if (
    previous &&
    previous.left >= x0 &&
    previous.left + width <= x1 &&
    previous.top >= y0 &&
    previous.top <= Math.max(y0, y1 - height) &&
    (previous.left >= source.right + GAP ||
      previous.left + width <= source.left - GAP ||
      previous.top >= source.bottom + GAP ||
      previous.top + height <= source.top - GAP)
  )
    return previous;

  const rightOf = Math.max(x0, source.right + GAP);
  if (rightOf + width <= x1) return { left: rightOf, top };
  const leftOf = Math.min(x1 - width, source.left - GAP - width);
  if (leftOf >= x0) return { left: leftOf, top };

  // A narrow stage may have room above or below the target instead.
  const below = Math.max(y0, source.bottom + GAP);
  if (left + width <= x1 && below + height <= y1) return { left, top: below };
  const above = Math.min(y1 - height, source.top - GAP - height);
  if (left + width <= x1 && above >= y0) return { left, top: above };

  // A hover preview is optional; the agent must remain directly pressable.
  return null;
}

/**
 * Where a card stands, in its offset parent's pixels; on a phone, a bottom
 * sheet above the dock (townPeek.css `.town-peek-sheet`); null until
 * measured.
 */
export type PeekPlace = { left: number; top: number } | { sheet: true } | null;

/** The card's class suffix and style for where it stands. */
export function peekPlaced(placed: PeekPlace): {
  sheet: string;
  style: CSSProperties;
} {
  if (!placed) return { sheet: "", style: { visibility: "hidden" } };
  if ("sheet" in placed) return { sheet: " town-peek-sheet", style: {} };
  return { sheet: "", style: { left: placed.left, top: placed.top } };
}

/**
 * Places a card beside `anchor` (a point in the page's pixels): right of
 * it, or left when there is no room, and vertically centred on it, kept
 * inside the window. Content that arrives after the card opens (a report, a
 * question, a usage line) grows it, so it is placed again on every resize.
 * On a phone it is a bottom sheet above the dock instead (design D14).
 * Shared by every spatial view's cards (Town's peek, the World view's).
 */
export function usePeekPlacement(
  card: RefObject<HTMLElement | null>,
  anchor: PeekAnchor,
  deps: DependencyList,
  /** On a phone, a bottom sheet; false keeps it beside the anchor there too. */
  phoneSheet = true,
): PeekPlace {
  const [placed, setPlaced] = useState<PeekPlace>(null);
  const phone = useMediaQuery(IN_PLACE_PHONE) && phoneSheet;
  // The caller names what re-places the card.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    const element = card.current;
    if (!element) return;
    if (phone) {
      setPlaced((at) => (at && "sheet" in at ? at : { sheet: true }));
      return;
    }
    let previous: Position | null = null;
    const place = () => {
      const box = element.getBoundingClientRect();
      const parent = element.offsetParent?.getBoundingClientRect();
      const originX = parent?.left ?? 0;
      const originY = parent?.top ?? 0;
      // Inside the window and the card's own layer (the stage), whichever
      // is smaller.
      const x0 = Math.max(0, parent?.left ?? 0) + 12;
      const y0 = Math.max(0, parent?.top ?? 0) + 12;
      const x1 = Math.min(window.innerWidth, parent?.right ?? Infinity) - 12;
      const y1 = Math.min(window.innerHeight, parent?.bottom ?? Infinity) - 12;
      let position: Position | null;
      if (anchor.avoid) {
        const source = anchor.avoid.bounds();
        // Use the card's full layout size, even while its entrance animation
        // scales the bounding rectangle.
        position = source
          ? besideProtectedTarget(
              anchor,
              { left: x0, top: y0, right: x1, bottom: y1 },
              source,
              element.offsetWidth || box.width,
              element.offsetHeight || box.height,
              previous,
            )
          : null;
        previous = position;
      } else {
        let left = anchor.x + GAP;
        if (left + box.width > x1) left = anchor.x - box.width - GAP;
        left = Math.max(x0, left);
        // Taller than its room: its top stays on screen (it scrolls inside).
        const top = Math.max(
          y0,
          Math.min(anchor.y - box.height / 2, y1 - box.height),
        );
        position = { left, top };
      }
      const next = position && {
        left: position.left - originX,
        top: position.top - originY,
      };
      // The same place again is no change: no commit, no loop.
      setPlaced((at) =>
        at &&
        next &&
        "left" in at &&
        at.left === next.left &&
        at.top === next.top
          ? at
          : next,
      );
    };
    place();
    const unwatch = anchor.avoid?.subscribe(place);
    const resized =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(place);
    resized?.observe(element);
    return () => {
      resized?.disconnect();
      unwatch?.();
    };
  }, [phone, anchor.x, anchor.y, anchor.avoid, ...deps]);
  useStageSheet(placed !== null && "sheet" in placed);
  return placed;
}
