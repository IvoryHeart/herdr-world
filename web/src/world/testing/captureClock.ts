import { installTestClock, type ClockTarget } from "./testClock";

/** Logical observation ticks are manual; native graphics and deadlines stay live. */
export function installCaptureClock(target: ClockTarget, epoch: number) {
  const timers: ClockTarget = {
    setTimeout: target.setTimeout.bind(target),
    clearTimeout: target.clearTimeout.bind(target),
    setInterval: target.setInterval.bind(target),
    clearInterval: target.clearInterval.bind(target),
    requestAnimationFrame: target.requestAnimationFrame.bind(target),
    cancelAnimationFrame: target.cancelAnimationFrame.bind(target),
  };
  const clock = installTestClock(timers, { now: () => 0 }, { startAt: 0 });
  target.setInterval = timers.setInterval;
  target.clearInterval = timers.clearInterval;
  return {
    ...clock,
    wall: () => epoch + clock.now(),
    after(ms: number, run: () => void) {
      const id = timers.setTimeout(run, ms);
      return () => timers.clearTimeout(id);
    },
  };
}
