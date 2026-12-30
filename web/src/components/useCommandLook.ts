import { useEffect, useRef } from "react";
import { clock } from "../clock";

/** Not every row an arrow key held down passes. */
const LOOK_MS = 150;

/**
 * Lets a map's camera follow the command box's highlight (`look`, of the
 * row `at`), but only as the keyboard moves it: a pointer over the list
 * never moves the map under it. Returns what each key press says of itself.
 */
export function useCommandLook(look: (() => void) | undefined, at: string) {
  const byKey = useRef(false);
  const latest = useRef(look);
  latest.current = look;
  // biome-ignore lint/correctness/useExhaustiveDependencies: `at` is the row the highlight came to
  useEffect(() => {
    if (!byKey.current) return;
    byKey.current = false;
    const timer = clock.setTimeout(() => latest.current?.(), LOOK_MS);
    return () => clock.clearTimeout(timer);
  }, [at]);
  return (moves: boolean) => {
    byKey.current = moves;
  };
}
