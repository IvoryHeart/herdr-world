export type TimedTraceEvent = { name: string; ts: number };

/** Tracing.start/end also collect frames begun before the measured gesture. */
export function gestureTrace<T extends TimedTraceEvent>(
  events: T[],
  start: string,
  end: string,
): T[] {
  const beginning = events.find((event) => event.name === start);
  const ending = events.find((event) => event.name === end);
  if (!beginning || !ending || ending.ts <= beginning.ts)
    throw new Error("Missing gesture trace boundaries");
  return events.filter(
    (event) => event.ts >= beginning.ts && event.ts <= ending.ts,
  );
}

export type ThreadTraceEvent = TimedTraceEvent & {
  ph: string;
  dur?: number;
  pid: number;
  tid: number;
  args?: { data?: { startTime?: number } };
};

/**
 * The renderer main thread's own work in a frame the page reported (a long
 * animation frame's `startTime` and `duration`, in performance.now() ms): the
 * union of the main thread's top-level tasks inside it, in ms. A long
 * animation frame also spans the time an idle main thread waits for the
 * compositor and GPU process to take its next frame; under SwiftShader that
 * is the CPU rastering and swapping the previous frame, which is not page
 * work. `mark` is a user-timing mark the page made on its main thread before
 * the frame: it names the thread and maps page time onto trace time.
 */
export function mainThreadWork(
  events: ThreadTraceEvent[],
  mark: string,
  frame: { start: number; duration: number },
) {
  const anchor = events.find((event) => event.name === mark);
  const markTime = anchor?.args?.data?.startTime;
  if (!anchor || markTime === undefined)
    throw new Error(`Missing trace mark ${mark}`);
  const from = anchor.ts + (frame.start - markTime) * 1000;
  const to = from + frame.duration * 1000;
  const tasks = events
    .filter(
      (event) =>
        event.name === "RunTask" &&
        event.ph === "X" &&
        event.pid === anchor.pid &&
        event.tid === anchor.tid,
    )
    .map((event) => [event.ts, event.ts + (event.dur ?? 0)] as const)
    .sort((a, b) => a[0] - b[0]);
  let work = 0;
  let covered = from;
  for (const [start, end] of tasks) {
    const low = Math.max(start, covered);
    const high = Math.min(end, to);
    if (high > low) {
      work += high - low;
      covered = high;
    }
  }
  return work / 1000;
}
