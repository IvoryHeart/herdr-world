/**
 * When an agent's peek opens and closes, in every spatial view (Town, the
 * World view): hovering an agent shows its card after a moment, the next
 * one sooner while a card stands; leaving it closes the card after a
 * moment, unless the pointer (or focus) is on the card, which holds it.
 * A press or find shows a card at once and holds it. The views keep only
 * which card it is and where it stands.
 */

import { useEffect, useRef } from "react";
import { clock } from "../../../clock";

/** @internal How long a hovered agent waits for its card, the next one, and a left card before it closes. */
export const PEEK_OPEN_MS = 280;
const PEEK_NEXT_MS = 60;
/** @internal */
export const PEEK_CLOSE_MS = 320;

export function usePeekHover<P>(
  /** Whether a card stands now. */
  open: boolean,
  setPeek: (next: P | null) => void,
) {
  const held = useRef(false);
  const timer = useRef<number | undefined>(undefined);
  const cancel = () => clock.clearTimeout(timer.current);
  useEffect(() => () => clock.clearTimeout(timer.current), []);
  const later = (next: P | null, delay: number) => {
    cancel();
    timer.current = clock.setTimeout(() => setPeek(next), delay);
  };
  return {
    /** An agent hovered (its card), or none: shown or closed after a moment. */
    hover(next: P | null) {
      if (next) later(next, open ? PEEK_NEXT_MS : PEEK_OPEN_MS);
      else if (!held.current) later(null, PEEK_CLOSE_MS);
    },
    /** A card shown at once and held until closed (a press, find). */
    show(next: P) {
      cancel();
      held.current = true;
      setPeek(next);
    },
    /** The card closed at once. */
    close() {
      cancel();
      held.current = false;
      setPeek(null);
    },
    /** The pointer or focus on the card holds it; gone, it closes after a moment. */
    hold(on: boolean) {
      held.current = on;
      if (on) cancel();
      else later(null, PEEK_CLOSE_MS);
    },
  };
}
