import { useEffect, useState } from "react";
import { clock } from "../clock";

// Page presentation only: stores still own and publish every read. The real
// application holds its cold Town load; direct store consumers stay immediate.
let held = false;
let frame: number | undefined;
let task: number | undefined;
const readers = new Set<() => void>();

export function beginTownStartup() {
  held = true;
}

/** Cancelled subscribers must never start a read when the gate opens. */
export function afterTownStartup(read: () => void) {
  if (!held) {
    read();
    return () => {};
  }
  readers.add(read);
  return () => {
    readers.delete(read);
  };
}

/** Other routes and renderer failure must not strand shared acquisition. */
export function releaseTownStartup() {
  if (frame !== undefined) clock.cancelAnimationFrame(frame);
  clock.clearTimeout(task);
  frame = task = undefined;
  held = false;
  const waiting = [...readers];
  readers.clear();
  for (const read of waiting) read();
}

/** Called after native raster submission, then cross the browser's paint. */
export function townStartupDrawn() {
  if (!held || frame !== undefined) return;
  frame = clock.requestAnimationFrame(() => {
    task = clock.setTimeout(releaseTownStartup, 0);
  });
}

/** Presentation-only hosts can wait without mounting their hidden body. */
export function useTownStartupReady() {
  const [ready, setReady] = useState(() => !held);
  useEffect(() => afterTownStartup(() => setReady(true)), []);
  return ready;
}
