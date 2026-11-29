import { expect, test } from "bun:test";
import { installCaptureClock } from "./captureClock";
import type { ClockTarget } from "./testClock";

const target = (): ClockTarget => ({
  setTimeout: globalThis.setTimeout,
  clearTimeout: globalThis.clearTimeout,
  setInterval: globalThis.setInterval,
  clearInterval: globalThis.clearInterval,
  requestAnimationFrame: () => 1,
  cancelAnimationFrame: () => {},
});

test("capture observation ticks require explicit time while native graphics ports remain unchanged", async () => {
  const page = target();
  const native = { ...page };
  const monotonic = performance.now;
  const clock = installCaptureClock(page, 1_000);
  let ticks = 0;
  let observations = 0;
  clock.after(32, () => observations++);
  const cancel = clock.after(32, () => {
    observations += 10;
  });
  cancel();
  const id = page.setInterval(() => ticks++, 32);
  expect(ticks).toBe(0);
  await clock.advance(16);
  expect(ticks).toBe(0);
  expect(observations).toBe(0);
  await clock.advance(16);
  expect(ticks).toBe(1);
  expect(observations).toBe(1);
  page.clearInterval(id);
  await clock.advance(64);
  expect(ticks).toBe(1);
  expect(observations).toBe(1);
  expect(clock.wall()).toBe(1_096);
  expect(page.setTimeout).toBe(native.setTimeout);
  expect(page.clearTimeout).toBe(native.clearTimeout);
  expect(page.requestAnimationFrame).toBe(native.requestAnimationFrame);
  expect(page.cancelAnimationFrame).toBe(native.cancelAnimationFrame);
  expect(performance.now).toBe(monotonic);
});

test("capture clocks and cancellation belong to their own fixture", async () => {
  const a = target(),
    b = target();
  const first = installCaptureClock(a, 0),
    second = installCaptureClock(b, 0);
  const ticks = [0, 0];
  const id = a.setInterval(() => ticks[0]++, 16);
  const other = b.setInterval(() => ticks[1]++, 16);
  await first.advance(32);
  expect(ticks).toEqual([2, 0]);
  a.clearInterval(id);
  await second.advance(16);
  await first.advance(16);
  expect(ticks).toEqual([2, 1]);
  b.clearInterval(other);
});
