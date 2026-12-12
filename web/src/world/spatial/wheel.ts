import { useCallback, useEffect, useRef, useState } from "react";

/*
 * One rule for a wheel or a trackpad over a spatial view, Town's and the
 * World view's alike (owner try 5): a pinch (ctrl+wheel, as a Mac trackpad
 * and Chrome send it) or a mouse wheel's notch zooms at the pointer; a
 * two-finger scroll pans. Over the view, its overlays included (labels,
 * plates, cards, bars, the minimap), the page itself never zooms or
 * scrolls: only a panel that scrolls keeps a plain scroll for itself.
 */

/** What a wheel event does to a spatial view's camera. */
export type SpatialWheel =
  /** Magnify by `scale` (above 1 is closer) about the pointer. */
  | { kind: "zoom"; scale: number }
  /** Move the map with the fingers, in CSS pixels, as a drag would. */
  | { kind: "pan"; dx: number; dy: number };

/** A pinch's zoom per pixel of wheel delta, and a mouse notch's. */
const PINCH_PER_PIXEL = 0.01;
const NOTCH_PER_PIXEL = 0.0018;
const LINE_PIXELS = 16;

type WheelLike = Pick<
  WheelEvent,
  "deltaX" | "deltaY" | "deltaMode" | "ctrlKey"
> & { wheelDeltaY?: number };

/** A mouse's notched wheel rather than a trackpad's fingers. */
function notched(event: WheelLike, dx: number, dy: number) {
  if (event.deltaMode !== 0) return true;
  if (dx !== 0 || dy === 0) return false;
  // Chrome and Safari give a trackpad's scroll three times its delta in the
  // legacy wheelDeltaY; a mouse notch gives 120, an event a page makes
  // its delta.
  const legacy = event.wheelDeltaY;
  if (typeof legacy === "number" && legacy !== 0)
    return Math.abs(legacy + 3 * event.deltaY) >= 1;
  return Math.abs(dy) >= 50 && Number.isInteger(dy);
}

/**
 * @internal What a wheel event means: ctrl (a pinch) or a mouse notch
 * zooms, two fingers pan; null for nothing. The views use it through
 * useSpatialWheel.
 */
export function spatialWheel(
  event: WheelLike,
  pageHeight = 800,
): SpatialWheel | null {
  const unit =
    event.deltaMode === 1
      ? LINE_PIXELS
      : event.deltaMode === 2
        ? pageHeight
        : 1;
  const dx = event.deltaX * unit;
  const dy = event.deltaY * unit;
  if (event.ctrlKey)
    return dy === 0
      ? null
      : { kind: "zoom", scale: Math.exp(-dy * PINCH_PER_PIXEL) };
  if (notched(event, dx, dy))
    return { kind: "zoom", scale: Math.exp(-dy * NOTCH_PER_PIXEL) };
  if (dx === 0 && dy === 0) return null;
  // Scrolling down moves the map up, as dragging it up would.
  return { kind: "pan", dx: -dx, dy: -dy };
}

/**
 * The target, or a parent of it inside `root`, scrolls this way: a panel's
 * list keeps a plain scroll.
 */
function scrollsWithin(
  target: EventTarget | null,
  root: Element,
  dx: number,
  dy: number,
) {
  for (
    let node = target instanceof Element ? target : null;
    node && node !== root;
    node = node.parentElement
  ) {
    const style = getComputedStyle(node);
    const y =
      /(auto|scroll)/.test(style.overflowY) &&
      node.scrollHeight > node.clientHeight &&
      (dy > 0
        ? node.scrollTop + node.clientHeight < node.scrollHeight
        : dy < 0 && node.scrollTop > 0);
    const x =
      /(auto|scroll)/.test(style.overflowX) &&
      node.scrollWidth > node.clientWidth &&
      (dx > 0
        ? node.scrollLeft + node.clientWidth < node.scrollWidth
        : dx < 0 && node.scrollLeft > 0);
    if (y || x) return true;
  }
  return false;
}

/**
 * Every wheel over `root` (a spatial view, overlays and all) goes to its
 * camera: `onWheel` gets what it does and the pointer, in client (viewport)
 * CSS pixels. A pinch never zooms the page, even over a panel; a plain scroll
 * over a panel that scrolls stays the panel's. Safari's own pinch gestures
 * are held off the page too.
 */
export function useSpatialWheel(
  root: HTMLElement | null,
  onWheel: (wheel: SpatialWheel, client: { x: number; y: number }) => void,
) {
  useEffect(() => {
    if (!root) return;
    const wheel = (event: WheelEvent) => {
      if (
        !event.ctrlKey &&
        scrollsWithin(event.target, root, event.deltaX, event.deltaY)
      )
        return;
      event.preventDefault();
      const what = spatialWheel(event, root.clientHeight);
      if (!what) return;
      onWheel(what, { x: event.clientX, y: event.clientY });
    };
    const gesture = (event: Event) => event.preventDefault();
    // While the view is shown, a pinch anywhere on the page (over a card
    // portaled outside it, as the Town master's greeting is) never zooms
    // the page either (port-64, X13).
    const pinch = (event: WheelEvent) => {
      if (event.ctrlKey && !root.contains(event.target as Node | null))
        event.preventDefault();
    };
    root.addEventListener("wheel", wheel, { passive: false });
    root.addEventListener("gesturestart", gesture);
    root.addEventListener("gesturechange", gesture);
    window.addEventListener("wheel", pinch, { passive: false });
    window.addEventListener("gesturestart", gesture);
    window.addEventListener("gesturechange", gesture);
    return () => {
      root.removeEventListener("wheel", wheel);
      root.removeEventListener("gesturestart", gesture);
      root.removeEventListener("gesturechange", gesture);
      window.removeEventListener("wheel", pinch);
      window.removeEventListener("gesturestart", gesture);
      window.removeEventListener("gesturechange", gesture);
    };
  }, [root, onWheel]);
}

type WheelHandler = (
  wheel: SpatialWheel,
  client: { x: number; y: number },
) => void;

/**
 * For a view whose camera lives in an effect (Town's canvas): `setRoot` is
 * the view root's ref, and the effect points `handler` at its camera.
 */
export function useSpatialWheelRoot() {
  const handler = useRef<WheelHandler | null>(null);
  const [root, setRoot] = useState<HTMLElement | null>(null);
  useSpatialWheel(
    root,
    useCallback<WheelHandler>(
      (wheel, client) => handler.current?.(wheel, client),
      [],
    ),
  );
  return { handler, setRoot };
}
