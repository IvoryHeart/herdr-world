import { useLayoutEffect, useRef } from "react";

/** The rail's gap between buttons and its padding, in CSS pixels (isles.css). */
const RAIL_GAP = 2;
const RAIL_PAD = 4;

/**
 * How many rows the phone's camera rail stacks its `count` controls in, in a
 * band `band` pixels tall, each `target` pixels: one column where they fit,
 * else as few as they need, balanced (four and four, not seven and one).
 * @internal Exported for its test.
 */
export function islesRailRows(band: number, target: number, count: number) {
  if (count <= 0) return 1;
  const fit = Math.max(
    1,
    Math.floor((band - 2 * RAIL_PAD + RAIL_GAP) / (target + RAIL_GAP)),
  );
  const columns = Math.ceil(count / Math.min(fit, count));
  return Math.ceil(count / columns);
}

/**
 * The phone's camera rail (isles.css `.isles-controls[data-phone]`): its
 * rows (`--isles-rail-rows`) measured from the band it stands in again on
 * every resize of the view and every change of the edges it keeps clear
 * of (the card, an open place's path and search, the tray), so a live
 * switch between Zen and the bars lays it out afresh. A grid that found its
 * own rows kept a stale width across such a switch.
 */
export function useIslesRail(phone: boolean) {
  const rail = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = rail.current;
    const view = element?.closest<HTMLElement>(".isles-view");
    if (!phone || !element || !view) return;
    const measure = () => {
      const style = window.getComputedStyle(element);
      const band =
        view.clientHeight -
        (Number.parseFloat(style.top) || 0) -
        (Number.parseFloat(style.bottom) || 0);
      const target =
        Number.parseFloat(style.getPropertyValue("--isles-rail-target")) || 40;
      const rows = String(islesRailRows(band, target, element.children.length));
      if (element.style.getPropertyValue("--isles-rail-rows") !== rows)
        element.style.setProperty("--isles-rail-rows", rows);
    };
    measure();
    const resized = new ResizeObserver(measure);
    resized.observe(view);
    // The edges it keeps clear of are the view's custom properties.
    const edges = new window.MutationObserver(measure);
    edges.observe(view, { attributes: true, attributeFilter: ["style"] });
    return () => {
      resized.disconnect();
      edges.disconnect();
    };
  }, [phone]);
  return rail;
}
