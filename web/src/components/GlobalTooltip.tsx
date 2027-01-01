import {
  type CSSProperties,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  floatingWindowBoxes,
  type HoverSide,
  placeBeside,
} from "../world/hoverPlacement";
import {
  type Box,
  observeVisibleArea,
  visibleArea,
} from "../world/visibleArea";
import "./GlobalTooltip.css";

type TooltipPlacement = "top" | "bottom";

/** Where the shared placement rule put a shown tooltip, in CSS pixels. */
type TooltipFit = {
  for: TooltipState;
  left: number;
  top: number;
  side: HoverSide;
  /** The arrow's distance along the tooltip's edge to the anchor's middle. */
  arrow: number;
};

type TooltipState = {
  text: string;
  left: number;
  top: number;
  placement: TooltipPlacement;
};

const TOOLTIP_DELAY_MS = 260;
const VIEWPORT_PADDING = 12;
const MAX_TOOLTIP_WIDTH = 360;
const MIN_TOOLTIP_WIDTH = 44;

function tooltipTarget(start: EventTarget | null): HTMLElement | null {
  if (!(start instanceof Element)) return null;
  const target = start.closest<HTMLElement>("[title]");
  const title = target?.getAttribute("title")?.trim();
  return title ? target : null;
}

// matches() throws a SyntaxError for :focus-visible on browsers without the
// pseudo-class (e.g. Safari < 15.4); this runs inside a document-level focus
// listener, so translate that failure into "not keyboard focus" and skip the
// focus tooltip instead of throwing on every focus event.
function matchesFocusVisible(target: HTMLElement) {
  try {
    return target.matches(":focus-visible");
  } catch {
    return false;
  }
}

function estimatedTooltipWidth(text: string) {
  return Math.min(
    MAX_TOOLTIP_WIDTH,
    Math.max(MIN_TOOLTIP_WIDTH, text.length * 7 + 22),
  );
}

const uiScale = () =>
  Number.parseFloat(
    getComputedStyle(document.documentElement).getPropertyValue("--ui-scale"),
  ) || 1;

function tooltipPosition(element: HTMLElement, text: string) {
  const rect = element.getBoundingClientRect();
  const scale = uiScale();
  const center = rect.left + rect.width / 2;
  const halfWidth = Math.min(
    (estimatedTooltipWidth(text) * scale) / 2,
    Math.max(0, (window.innerWidth - VIEWPORT_PADDING * 2) / 2),
  );
  const left = Math.min(
    Math.max(center, VIEWPORT_PADDING + halfWidth),
    window.innerWidth - VIEWPORT_PADDING - halfWidth,
  );
  const placement: TooltipPlacement = rect.top > 52 ? "top" : "bottom";
  return {
    left: left / scale,
    top: (placement === "top" ? rect.top - 9 : rect.bottom + 9) / scale,
    placement,
  };
}

const boxOf = (rect: DOMRect): Box => ({
  left: rect.left,
  top: rect.top,
  right: rect.right,
  bottom: rect.bottom,
});

/**
 * A tooltip's usual side: above its element, or, for a control in chrome
 * outside the visible area (a top bar button, a navigator row), the side
 * facing the view, so it never lies over the chrome's other controls.
 */
function usualSide(anchor: Box, area: Box): HoverSide {
  if (anchor.bottom <= area.top) return "bottom";
  if (anchor.right <= area.left) return "right";
  if (anchor.left >= area.right) return "left";
  return "top";
}

/**
 * Where a tooltip of `size` goes beside `anchor` by the shared rule, in CSS
 * pixels at `scale` (--ui-scale), with its arrow's distance along its edge
 * to the anchor's middle.
 * @internal Test seam.
 */
export function placeTooltip({
  anchor,
  size,
  area,
  obstacles,
  scale,
}: {
  anchor: Box;
  size: { width: number; height: number };
  area: Box;
  obstacles: readonly Box[];
  scale: number;
}): Omit<TooltipFit, "for"> {
  const placed = placeBeside({
    anchor,
    size,
    area,
    side: usualSide(anchor, area),
    obstacles,
    offset: 9,
    gap: VIEWPORT_PADDING,
  });
  const vertical = placed.side === "top" || placed.side === "bottom";
  const along = vertical
    ? (anchor.left + anchor.right) / 2 - placed.left
    : (anchor.top + anchor.bottom) / 2 - placed.top;
  const extent = vertical ? size.width : size.height;
  return {
    left: placed.left / scale,
    top: placed.top / scale,
    side: placed.side,
    arrow: Math.min(Math.max(along, 10), extent - 10) / scale,
  };
}

/** Where a shown tooltip's anchor sat, to tell a move from an unrelated scroll. */
type Anchor = {
  left: number;
  top: number;
  width: number;
  height: number;
  viewportWidth: number;
  viewportHeight: number;
};

function anchorOf(element: HTMLElement): Anchor {
  const rect = element.getBoundingClientRect();
  return {
    left: rect.left,
    top: rect.top,
    width: rect.width,
    height: rect.height,
    viewportWidth: window.innerWidth,
    viewportHeight: window.innerHeight,
  };
}

function anchorMoved(element: HTMLElement, shown: Anchor) {
  const now = anchorOf(element);
  return (
    !element.isConnected ||
    now.viewportWidth !== shown.viewportWidth ||
    now.viewportHeight !== shown.viewportHeight ||
    Math.abs(now.left - shown.left) > 0.5 ||
    Math.abs(now.top - shown.top) > 0.5 ||
    Math.abs(now.width - shown.width) > 0.5 ||
    Math.abs(now.height - shown.height) > 0.5
  );
}

export function GlobalTooltip() {
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);
  const activeElementRef = useRef<HTMLElement | null>(null);
  const timerRef = useRef<number | null>(null);
  const anchorRef = useRef<Anchor | null>(null);
  const tipRef = useRef<HTMLDivElement | null>(null);
  const [fit, setFit] = useState<TooltipFit | null>(null);

  // Once shown, the tooltip's measured box is placed by the shared rule
  // (world/hoverPlacement.ts, #2005): above its element (below a top bar
  // control), else on the side with the most room, shifted along that edge
  // to stay inside the visible area (clear of the top bar and navigator,
  // its own included) and off open floating windows.
  // It follows camera moves, resizes and windows opening, moving or closing.
  useLayoutEffect(() => {
    const element = activeElementRef.current;
    if (!tooltip || !element) return;
    const place = () => {
      const tip = tipRef.current;
      if (!tip || !element.isConnected) return;
      const size = tip.getBoundingClientRect();
      if (size.width <= 0 || size.height <= 0) return;
      const next = placeTooltip({
        anchor: boxOf(element.getBoundingClientRect()),
        size: { width: size.width, height: size.height },
        // All chrome counts, the element's own bar too: its tooltip keeps
        // clear of the bar's other controls.
        area: visibleArea(tip),
        obstacles: floatingWindowBoxes(element),
        scale: uiScale(),
      });
      setFit((shown) =>
        shown?.for === tooltip &&
        shown.side === next.side &&
        Math.abs(shown.left - next.left) < 0.5 &&
        Math.abs(shown.top - next.top) < 0.5 &&
        Math.abs(shown.arrow - next.arrow) < 0.5
          ? shown
          : { for: tooltip, ...next },
      );
    };
    // A DOM without layout observers (a unit test's) places it once.
    if (
      typeof MutationObserver !== "function" ||
      typeof ResizeObserver !== "function"
    ) {
      place();
      return;
    }
    const stop = observeVisibleArea(element, place);
    // Its own size can change once moved (wrapping near an edge).
    const tip = tipRef.current;
    const resized = new ResizeObserver(place);
    if (tip) resized.observe(tip);
    return () => {
      stop();
      resized.disconnect();
    };
  }, [tooltip]);

  useEffect(() => {
    const clearTimer = () => {
      if (timerRef.current === null) return;
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    };

    const restoreTitle = (element: HTMLElement | null) => {
      if (!element) return;
      const title = element.dataset.herdrTooltipTitle;
      if (title === undefined) return;
      element.setAttribute("title", title);
      delete element.dataset.herdrTooltipTitle;
    };

    const hide = () => {
      clearTimer();
      restoreTitle(activeElementRef.current);
      activeElementRef.current = null;
      anchorRef.current = null;
      setTooltip(null);
    };

    const dispose = () => {
      clearTimer();
      restoreTitle(activeElementRef.current);
      activeElementRef.current = null;
      anchorRef.current = null;
    };

    const showFor = (element: HTMLElement) => {
      if (activeElementRef.current === element) return;
      hide();
      const text = element.getAttribute("title")?.trim();
      if (!text) return;
      activeElementRef.current = element;
      element.dataset.herdrTooltipTitle = text;
      element.removeAttribute("title");
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        if (activeElementRef.current !== element) return;
        if (!element.isConnected) return hide();
        anchorRef.current = anchorOf(element);
        setTooltip({
          text,
          ...tooltipPosition(element, text),
        });
      }, TOOLTIP_DELAY_MS);
    };

    const onPointerOver = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      const target = tooltipTarget(event.target);
      if (target) showFor(target);
    };
    const onPointerOut = (event: PointerEvent) => {
      const active = activeElementRef.current;
      if (!active) return;
      const related = event.relatedTarget;
      if (related instanceof Node && active.contains(related)) return;
      hide();
    };
    const onFocusIn = (event: FocusEvent) => {
      const target = tooltipTarget(event.target);
      // Only keyboard-driven focus deserves a tooltip. Touch taps also focus
      // buttons on some mobile browsers, and a tooltip shown then lingers
      // until the next tap blurs the button. Browsers exclude exactly that
      // case from :focus-visible while keeping keyboard navigation focused.
      if (!target || !matchesFocusVisible(target)) return;
      showFor(target);
    };
    // A scroll or resize hides a shown tooltip only when its anchor moved:
    // the tooltip would point at the old place. A pending tooltip is placed
    // when it appears, so a layout that settles meanwhile (a sheet's backdrop
    // clamping its scroll, a hidden list resetting its offset) must not cancel
    // it while the pointer or focus still rests on the element (#1705).
    const onLayoutChange = () => {
      const element = activeElementRef.current;
      if (!element || timerRef.current !== null) return;
      if (anchorRef.current && !anchorMoved(element, anchorRef.current)) return;
      hide();
    };
    const onFocusOut = () => hide();
    const onPointerDown = () => hide();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") hide();
    };

    document.addEventListener("pointerover", onPointerOver, true);
    document.addEventListener("pointerout", onPointerOut, true);
    document.addEventListener("focusin", onFocusIn, true);
    document.addEventListener("focusout", onFocusOut, true);
    document.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("scroll", onLayoutChange, true);
    window.addEventListener("resize", onLayoutChange);
    window.addEventListener("keydown", onKeyDown, true);

    return () => {
      document.removeEventListener("pointerover", onPointerOver, true);
      document.removeEventListener("pointerout", onPointerOut, true);
      document.removeEventListener("focusin", onFocusIn, true);
      document.removeEventListener("focusout", onFocusOut, true);
      document.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("scroll", onLayoutChange, true);
      window.removeEventListener("resize", onLayoutChange);
      window.removeEventListener("keydown", onKeyDown, true);
      dispose();
    };
  }, []);

  if (!tooltip) return null;
  const placed = fit?.for === tooltip ? fit : null;

  return (
    <div
      ref={tipRef}
      className={`global-tooltip global-tooltip-${placed?.side ?? tooltip.placement}${placed ? " global-tooltip-placed" : ""}`}
      style={
        placed
          ? ({
              left: placed.left,
              top: placed.top,
              "--global-tooltip-arrow": `${placed.arrow}px`,
            } as CSSProperties)
          : { left: tooltip.left, top: tooltip.top }
      }
      role="tooltip"
    >
      {tooltip.text}
    </div>
  );
}
