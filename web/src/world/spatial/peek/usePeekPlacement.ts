import {
  type DependencyList,
  type RefObject,
  useEffect,
  useState,
} from "react";

/** Where a card stands, in its offset parent's pixels; null until measured. */
export type PeekPlace = { left: number; top: number } | null;

/**
 * Places a card beside `anchor` (a point in the page's pixels): right of
 * it, or left when there is no room, and vertically centred on it, kept
 * inside the window. Content that arrives after the card opens (a report, a
 * question, a usage line) grows it, so it is placed again on every resize.
 * Shared by every spatial view's cards (Town's peek, the World view's).
 */
export function usePeekPlacement(
  card: RefObject<HTMLElement | null>,
  anchor: { x: number; y: number },
  deps: DependencyList,
): PeekPlace {
  const [placed, setPlaced] = useState<PeekPlace>(null);
  // The caller names what re-places the card.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    const element = card.current;
    if (!element) return;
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
      let left = anchor.x + 18;
      if (left + box.width > x1) left = anchor.x - box.width - 18;
      left = Math.max(x0, left);
      // Taller than its room: its top stays on screen (it scrolls inside).
      const top = Math.max(
        y0,
        Math.min(anchor.y - box.height / 2, y1 - box.height),
      );
      const next = { left: left - originX, top: top - originY };
      // The same place again is no change: no commit, no loop.
      setPlaced((at) =>
        at && at.left === next.left && at.top === next.top ? at : next,
      );
    };
    place();
    if (typeof ResizeObserver === "undefined") return;
    const resized = new ResizeObserver(place);
    resized.observe(element);
    return () => resized.disconnect();
  }, [anchor.x, anchor.y, ...deps]);
  return placed;
}
