import { useCallback, useEffect, useMemo, useRef } from "react";
import { townCloseupFrame } from "./townCloseup";
import type { TownLook } from "./townSprites";

/**
 * What an agent walking out of a place in place shares (Apartments'
 * residents, the University's hires): its two close-up walking frames side
 * by side as one strip, and a hand-off to Town's own walk that runs once,
 * when the walk ends or the walker goes early (the place closed).
 */
export function useTownWalker(look: TownLook, onDone: () => void) {
  const strip = useMemo(() => {
    const a = townCloseupFrame(look, "down", 0, "stand", false);
    const b = townCloseupFrame(look, "down", 1, "stand", false);
    const canvas = document.createElement("canvas");
    canvas.width = a.width * 2;
    canvas.height = a.height;
    const context = canvas.getContext("2d");
    context?.drawImage(a, 0, 0);
    context?.drawImage(b, a.width, 0);
    return canvas.toDataURL();
  }, [look]);
  const done = useRef(onDone);
  done.current = onDone;
  const handed = useRef(false);
  const hand = useCallback(() => {
    if (handed.current) return;
    handed.current = true;
    done.current();
  }, []);
  useEffect(() => hand, [hand]);
  return { strip, hand };
}
