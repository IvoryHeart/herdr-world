import { useEffect, useRef, useState } from "react";
import { clock } from "../../clock";

/** A notice the World view shows for a moment, such as a sent answer. */
export function useIslesNotice() {
  const [notice, setNotice] = useState("");
  const timer = useRef<ReturnType<typeof clock.setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current !== null) clock.clearTimeout(timer.current);
    },
    [],
  );
  const show = (text: string) => {
    setNotice(text);
    if (timer.current !== null) clock.clearTimeout(timer.current);
    timer.current = clock.setTimeout(() => setNotice(""), 2_400);
  };
  return { notice, show };
}
