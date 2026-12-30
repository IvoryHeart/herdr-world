import { useEffect, useState } from "react";
import { clock } from "../../clock";
import type { EdgeRect } from "../spatial/edgeArrows";

/** What floats over the map, the view's own and World's in Zen, which no arrow or question may stand on. */
const CHROME = [
  ".isles-dock",
  ".isles-topright",
  ".isles-corner",
  ".isles-phone-card",
  ".isles-phone-tray",
  ".isles-select-bar",
  ".play-card:not([data-under])",
  ".zen-dock > *",
  ".world-view-picker-phone",
  ".world-view-picker-extra",
  ".world-zen-search.is-phone .world-view-search-toggle",
].join(",");
/** Read again at most this often: a read forces the page's layout. */
const EVERY_MS = 500;

/**
 * Where the World view's chrome stands over the map, in the map's pixels. Read in a task of
 * its own, never while the camera moves a frame, as Town's arrows do.
 */
export class IslesKeepOut {
  private rects: readonly EdgeRect[] = [];
  private at = Number.NEGATIVE_INFINITY;
  private timer: ReturnType<typeof clock.setTimeout> | null = null;

  private readonly listeners = new Set<() => void>();

  /** Calls `listener` when the chrome turns out to stand elsewhere. */
  onChange(listener: () => void) {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }

  read = (): readonly EdgeRect[] => {
    if (this.timer === null && clock.monotonic() - this.at >= EVERY_MS)
      this.timer = clock.setTimeout(this.measure, 0);
    return this.rects;
  };

  stop() {
    if (this.timer !== null) clock.clearTimeout(this.timer);
    this.timer = null;
  }

  private readonly measure = () => {
    this.timer = null;
    this.at = clock.monotonic();
    const root = document.querySelector(".isles-overlay");
    if (!root) return;
    const from = root.getBoundingClientRect();
    const rects = [...document.querySelectorAll(CHROME)].flatMap((element) => {
      const box = element.getBoundingClientRect();
      return box.width && box.height
        ? [
            {
              left: box.left - from.left,
              top: box.top - from.top,
              right: box.right - from.left,
              bottom: box.bottom - from.top,
            },
          ]
        : [];
    });
    if (JSON.stringify(rects) === JSON.stringify(this.rects)) return;
    this.rects = rects;
    for (const listener of this.listeners) listener();
  };
}

/** The view's one reading of its chrome. */
export function useIslesKeepOut() {
  const [keepOut] = useState(() => new IslesKeepOut());
  useEffect(() => () => keepOut.stop(), [keepOut]);
  return keepOut;
}
