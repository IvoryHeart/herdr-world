import { expect, test } from "bun:test";
import { HOST_WATCH_MS, HostWatch } from "./host-watch";

/** A scheduler the test fires by hand. */
function fakeScheduler() {
  const timers = new Set<{ delay: number; run(): void }>();
  let next = Promise.withResolvers<void>();
  return {
    timers,
    /** Settles when the watch schedules its next read. */
    scheduled: () => next.promise,
    schedule(callback: () => void, delay: number) {
      const timer = { delay, run: callback };
      timers.add(timer);
      next.resolve();
      next = Promise.withResolvers();
      return { cancel: () => timers.delete(timer) };
    },
    fire() {
      const due = [...timers];
      timers.clear();
      for (const timer of due) timer.run();
    },
  };
}

test("World re-reads its hosts only while a browser is connected and announces only a change", async () => {
  const scheduler = fakeScheduler();
  let browsers = 0,
    rereads = 0,
    announced = 0,
    changed = false;
  const watch = new HostWatch({
    scheduler,
    watching: () => browsers > 0,
    reread: async () => {
      rereads++;
      return changed;
    },
    announce: () => announced++,
  });
  watch.reconcile();
  expect(scheduler.timers.size).toBe(0);
  browsers = 1;
  watch.reconcile();
  watch.reconcile();
  expect([...scheduler.timers].map((timer) => timer.delay)).toEqual([
    HOST_WATCH_MS,
  ]);
  let rescheduled = scheduler.scheduled();
  scheduler.fire();
  await rescheduled;
  expect([rereads, announced]).toEqual([1, 0]);
  // The next read is scheduled after this one settled, never alongside it.
  expect(scheduler.timers.size).toBe(1);
  changed = true;
  rescheduled = scheduler.scheduled();
  scheduler.fire();
  await rescheduled;
  expect([rereads, announced]).toEqual([2, 1]);
  // The last browser leaves: nothing more is read.
  browsers = 0;
  watch.reconcile();
  expect(scheduler.timers.size).toBe(0);
  browsers = 1;
  watch.reconcile();
  watch.stop();
  expect(scheduler.timers.size).toBe(0);
  watch.reconcile();
  expect(scheduler.timers.size).toBe(0);
});

test("a failed re-read is retried on the next period", async () => {
  const scheduler = fakeScheduler();
  const watch = new HostWatch({
    scheduler,
    watching: () => true,
    reread: async () => {
      throw new Error("synthetic host read failure");
    },
    announce: () => {
      throw new Error("a failed read announces nothing");
    },
  });
  watch.reconcile();
  const rescheduled = scheduler.scheduled();
  scheduler.fire();
  await rescheduled;
  expect(scheduler.timers.size).toBe(1);
  watch.stop();
});
