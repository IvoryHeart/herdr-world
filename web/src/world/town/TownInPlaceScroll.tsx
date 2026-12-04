import {
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { townInPlaceScrollDrag, townInPlaceScrollThumb } from "./townInPlace";

/**
 * A place's panel or list that scrolls inside the place, shared by every
 * place that opens in place: the one card frame and sheet use it, and a
 * place wraps any board or list that can hold more than its box in it
 * (the observatory's boards and What used the most).
 *
 * The bar is drawn here, not left to the browser, so it shows on every
 * screen, phones and overlay-scrollbar desktops included, in the place's
 * theme (`--scroll-thumb`, `--scroll-track`, `--scroll-bar`), and scales
 * with a board drawn in design pixels. The wheel, a touch drag and the
 * keyboard (the panel takes focus while it scrolls: arrows, Page Up/Down,
 * Home, End) scroll the panel and never reach Town's camera, so they never
 * zoom out of the place; at either end the scroll stops there. A panel whose
 * content fits takes no presses of its own, so Town's zoom still works
 * through it.
 */
export function TownInPlaceScroll({
  label,
  className,
  children,
}: {
  /** Its accessible name while it scrolls. */
  label: string;
  className?: string;
  children: ReactNode;
}) {
  const view = useRef<HTMLDivElement | null>(null);
  const content = useRef<HTMLDivElement | null>(null);
  const track = useRef<HTMLDivElement | null>(null);
  const [thumb, setThumb] = useState<{ start: number; size: number } | null>(
    null,
  );
  useLayoutEffect(() => {
    const element = view.current;
    if (!element) return;
    const measure = () => {
      const next = townInPlaceScrollThumb(
        element.scrollTop,
        element.clientHeight,
        element.scrollHeight,
      );
      // Same place, same state: a ResizeObserver's repeat commits nothing.
      setThumb((before) =>
        before === next ||
        (before &&
          next &&
          before.start === next.start &&
          before.size === next.size)
          ? before
          : next,
      );
    };
    measure();
    element.addEventListener("scroll", measure, { passive: true });
    const resize =
      typeof ResizeObserver === "function" ? new ResizeObserver(measure) : null;
    resize?.observe(element);
    if (content.current) resize?.observe(content.current);
    return () => {
      element.removeEventListener("scroll", measure);
      resize?.disconnect();
    };
  }, []);

  /** Track pixels per layout pixel: a board drawn scaled into its box. */
  const scale = () => {
    const bar = track.current;
    if (!bar || !bar.offsetHeight) return 1;
    return bar.getBoundingClientRect().height / bar.offsetHeight || 1;
  };
  const drag = (event: ReactPointerEvent<HTMLElement>) => {
    const element = view.current;
    const bar = track.current;
    if (!element || !bar || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const from = element.scrollTop;
    const y = event.clientY;
    const target = event.currentTarget;
    try {
      target.setPointerCapture(event.pointerId);
    } catch {
      // A pointer the browser no longer tracks cannot be captured.
    }
    const move = (next: PointerEvent) => {
      element.scrollTop = townInPlaceScrollDrag(
        from,
        (next.clientY - y) / scale(),
        bar.offsetHeight,
        element.clientHeight,
        element.scrollHeight,
      );
    };
    const end = () => {
      target.removeEventListener("pointermove", move);
      target.removeEventListener("pointerup", end);
      target.removeEventListener("pointercancel", end);
    };
    target.addEventListener("pointermove", move);
    target.addEventListener("pointerup", end);
    target.addEventListener("pointercancel", end);
  };
  // A press on the track pages toward it, as a scroll bar's track does.
  const page = (event: ReactPointerEvent<HTMLDivElement>) => {
    const element = view.current;
    const bar = track.current;
    if (!element || !bar || event.target !== bar || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const rect = bar.getBoundingClientRect();
    const at = (event.clientY - rect.top) / (rect.height || 1);
    const down = thumb ? at > thumb.start + thumb.size / 2 : true;
    element.scrollTop += (down ? 1 : -1) * element.clientHeight * 0.9;
  };
  return (
    <div
      className={
        className ? `town-in-place-scroll ${className}` : "town-in-place-scroll"
      }
      data-scrolls={thumb ? "" : undefined}
    >
      <div
        ref={view}
        className="town-in-place-scroll-view"
        role={thumb ? "region" : undefined}
        aria-label={thumb ? label : undefined}
        tabIndex={thumb ? 0 : undefined}
        onPointerDown={(event) => event.stopPropagation()}
      >
        <div ref={content} className="town-in-place-scroll-content">
          {children}
        </div>
      </div>
      {thumb ? (
        <div
          ref={track}
          className="town-in-place-scroll-bar"
          aria-hidden="true"
          onPointerDown={page}
          onWheel={(event) => {
            if (view.current) view.current.scrollTop += event.deltaY;
          }}
        >
          <i
            style={{
              top: `${thumb.start * 100}%`,
              height: `${thumb.size * 100}%`,
            }}
            onPointerDown={drag}
          />
        </div>
      ) : null}
    </div>
  );
}
