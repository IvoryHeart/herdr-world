import {
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { usePeekPlacement } from "../spatial/peek/usePeekPlacement";

/**
 * A card beside what was pressed in the World view (a truck's pull request,
 * a pier's Shipyard stations): the peek's frame and placement
 * (spatial/peek/townPeek.css, usePeekPlacement), holding a shared card.
 * Escape and × close it, and focus goes back to what opened it: the list
 * entry, or the stage (`fallback`) when that is gone or it was the page.
 */
export function IslesCard({
  title,
  detail,
  label,
  anchor,
  onClose,
  fallback,
  children,
}: {
  title: string;
  detail?: string;
  /** Its accessible name. */
  label: string;
  /** The page point it stands beside. */
  anchor: { x: number; y: number };
  onClose(): void;
  /** Where focus goes on closing when its opener is gone: the stage. */
  fallback(): HTMLElement | null;
  children: ReactNode;
}) {
  const card = useRef<HTMLDivElement | null>(null);
  const [opener] = useState(() => document.activeElement);
  const back = useRef(fallback);
  back.current = fallback;
  // On closing, while focus is still in the card (or fell to the page),
  // hand it back so the list and the stage's keys work at once.
  useLayoutEffect(
    () => () => {
      const active = document.activeElement;
      const held =
        !active ||
        active === document.body ||
        (card.current?.contains(active) ?? false);
      if (!held) return;
      const to =
        opener instanceof HTMLElement &&
        opener !== document.body &&
        opener.isConnected
          ? opener
          : back.current();
      to?.focus({ preventScroll: true });
    },
    [opener],
  );
  const placed = usePeekPlacement(card, anchor, [title]);
  // Focus once it is placed: a hidden card cannot take focus.
  const shown = placed !== null;
  useEffect(() => {
    if (shown) card.current?.focus({ preventScroll: true });
  }, [shown]);
  return (
    <div
      ref={card}
      className="town-peek isles-card"
      role="dialog"
      aria-label={label}
      tabIndex={-1}
      style={
        placed
          ? { left: placed.left, top: placed.top }
          : { visibility: "hidden" }
      }
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }}
    >
      <div className="town-peek-head">
        <div>
          <b>{title}</b>
          {detail ? <small>{detail}</small> : null}
        </div>
        <button
          type="button"
          className="town-peek-close"
          aria-label={`Close ${title}`}
          onClick={onClose}
        >
          ×
        </button>
      </div>
      <div className="isles-card-body">{children}</div>
    </div>
  );
}
