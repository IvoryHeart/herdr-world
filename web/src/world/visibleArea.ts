import { clock } from "../clock";

/**
 * A screen rectangle in CSS pixels (client coordinates).
 * @internal Test seam.
 */
export type Box = { left: number; top: number; right: number; bottom: number };

/**
 * Shell chrome that can float over a view: the navigator, the top bar and
 * Zen's view dock. Cards and shared windows use the same visible bounds.
 */
const COVERS = ".sidebar, .topbar, .zen-dock";

/**
 * Shared floating windows and the canvas that holds them: hover cards keep
 * clear of open windows (hoverPlacement.ts), so a window opening, moving or
 * closing places them again.
 */
const WINDOWS = ".world-window-canvas, .world-managed-window";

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
    if (
      cover.top <= clear.top + 1 &&
      cover.left <= clear.left &&
      cover.right >= clear.right
    )
      clear.top = Math.max(clear.top, cover.bottom);
    else if (cover.left <= clear.left + 1 && tall)
      clear.left = Math.max(clear.left, cover.right);
    else if (cover.top <= clear.top + 1)
      clear.top = Math.max(clear.top, cover.bottom);
  }
  return clear;
}

/**
 * Where `element` can be seen: the window, narrowed by every ancestor that
 * clips its overflow (the Town's stage), less the chrome covering its edges.
 * Chrome holding `element` or `owner` (what a tooltip describes) is no cover.
 */
export function visibleArea(
  element: Element,
  bounds?: Box,
  owner: Element = element,
): Box {
  let area: Box = bounds ?? {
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
    .filter((cover) => !cover.contains(element) && !cover.contains(owner))
    .filter((cover) => {
      const style = getComputedStyle(cover);
      return style.display !== "none" && style.visibility !== "hidden";
    })
    .map((cover) => boxOf(cover.getBoundingClientRect()))
    .filter((box) => box.right > box.left && box.bottom > box.top);
  return areaClearOf(area, covers);
}

/**
 * Follow layout, shell reveal and floating window events without a timer or
 * a Town render.
 */
export function observeVisibleArea(element: HTMLElement, measure: () => void) {
  let frame = 0;
  const transitioning = new Set<Element>();
  const observed = new Set<Element>();
  const mutations = new MutationObserver(schedule);
  const sizes = new ResizeObserver(schedule);
  function update() {
    frame = 0;
    for (const cover of transitioning)
      if (
        !cover.isConnected ||
        !cover
          .getAnimations()
          .some((animation) => animation.playState === "running")
      )
        transitioning.delete(cover);
    for (const cover of document.querySelectorAll(`${COVERS}, ${WINDOWS}`)) {
      if (observed.has(cover)) continue;
      observed.add(cover);
      mutations.observe(cover, {
        attributes: true,
        attributeFilter: ["class", "style"],
        childList: true,
      });
      sizes.observe(cover);
    }
    measure();
    if (transitioning.size) schedule();
  }
  function schedule() {
    if (!frame) frame = clock.requestAnimationFrame(update);
  }
  const transition = (event: TransitionEvent) => {
    const target = event.target;
    if (!(target instanceof Element) || !target.matches(COVERS)) return;
    if (event.type === "transitionrun") transitioning.add(target);
    else transitioning.delete(target);
    schedule();
  };
  sizes.observe(element);
  for (
    let parent = element.parentElement;
    parent;
    parent = parent.parentElement
  ) {
    mutations.observe(parent, {
      attributes: true,
      attributeFilter: ["class", "style"],
      childList: true,
    });
    sizes.observe(parent);
  }
  window.addEventListener("resize", schedule);
  document.addEventListener("scroll", schedule, true);
  for (const event of ["pointerover", "pointerout", "focusin", "focusout"])
    document.addEventListener(event, schedule);
  for (const event of ["transitionrun", "transitionend", "transitioncancel"])
    document.addEventListener(event, transition as EventListener, true);
  update();
  return () => {
    clock.cancelAnimationFrame(frame);
    mutations.disconnect();
    sizes.disconnect();
    window.removeEventListener("resize", schedule);
    document.removeEventListener("scroll", schedule, true);
    for (const event of ["pointerover", "pointerout", "focusin", "focusout"])
      document.removeEventListener(event, schedule);
    for (const event of ["transitionrun", "transitionend", "transitioncancel"])
      document.removeEventListener(event, transition as EventListener, true);
  };
}
