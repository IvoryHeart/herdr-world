import { injectClock } from "../../clock";
import { installCaptureClock } from "./captureClock";

/** Stable source time; native monotonic time, one-shot timers and RAF are untouched. */
export const captureClock = installCaptureClock(
  window,
  Date.UTC(2026, 10, 24, 12),
);
Date.now = captureClock.wall;
injectClock({
  now: captureClock.wall,
  setInterval: (callback, delay) => window.setInterval(callback, delay),
  clearInterval: (id) => window.clearInterval(id),
});
