/**
 * Town's GPU context, lost and recovered (#1815). Pixi already asks the
 * browser to restore a lost context (it calls `preventDefault()` on
 * `webglcontextlost`) and rebuilds its GPU resources when it comes back, and
 * the renderer then paints its state again (townFrameLifecycle.ts). A context
 * the browser evicted (too many WebGL contexts across tabs, or GPU memory
 * pressure) may never come back, which left Town undrawn until a reload.
 *
 * While lost, the canvas is hidden, so Town's stage shows its ground colour
 * (town.css), never what a browser shows for a lost canvas. If the context is
 * not restored within `TOWN_CONTEXT_RECOVERY_MS`, or as soon as a hidden tab
 * with a lost context is shown again, the owner replaces the canvas and its
 * renderer. A hidden tab never rebuilds: a new context would only evict
 * another.
 */
import { clock as browserClock, type Clock } from "../../clock";

/**
 * How long Town waits for the browser to restore a lost GPU context.
 * @internal Exported for the recovery tests.
 */
export const TOWN_CONTEXT_RECOVERY_MS = 2000;

type Visibility = Pick<
  Document,
  "hidden" | "addEventListener" | "removeEventListener"
>;

export function watchTownContext(
  canvas: EventTarget & { style: { visibility: string } },
  /** The context is gone for good: replace the canvas and its renderer. */
  replace: () => void,
  options: {
    clock?: Pick<Clock, "setTimeout" | "clearTimeout">;
    visibility?: Visibility;
    /** Each loss, for diagnostics. */
    onLost?: () => void;
  } = {},
) {
  const clock = options.clock ?? browserClock;
  const visibility = options.visibility ?? document;
  let lost = false;
  let replaced = false;
  let timer: number | undefined;
  const settle = () => {
    if (timer !== undefined) clock.clearTimeout(timer);
    timer = undefined;
  };
  const giveUp = () => {
    if (replaced || !lost || visibility.hidden) return;
    replaced = true;
    settle();
    replace();
  };
  const onLost = () => {
    if (lost || replaced) return;
    lost = true;
    canvas.style.visibility = "hidden";
    options.onLost?.();
    timer = clock.setTimeout(() => {
      timer = undefined;
      giveUp();
    }, TOWN_CONTEXT_RECOVERY_MS);
  };
  const onRestored = () => {
    if (replaced) return;
    lost = false;
    settle();
    canvas.style.visibility = "";
  };
  // Shown again with the context still lost: whatever the browser does
  // later, the user is looking at Town now.
  const onVisibility = () => {
    if (!visibility.hidden) giveUp();
  };
  canvas.addEventListener("webglcontextlost", onLost);
  canvas.addEventListener("webglcontextrestored", onRestored);
  visibility.addEventListener("visibilitychange", onVisibility);
  return () => {
    settle();
    canvas.removeEventListener("webglcontextlost", onLost);
    canvas.removeEventListener("webglcontextrestored", onRestored);
    visibility.removeEventListener("visibilitychange", onVisibility);
  };
}
