import { expect, test } from "bun:test";
import type { WorldShareContainers } from "../../../shared/shareContainers";
import {
  createContainerInventory,
  INVENTORY_DEADLINE_MS,
  INVENTORY_INTERVAL_MS,
  INVENTORY_LOOK_MS,
} from "./inventory";

const empty: WorldShareContainers = {
  containers: [],
  retained: [],
  omitted: { containers: 0, retained: 0 },
  unavailable: [],
  images: [{ engine: "docker", built: true }],
  building: null,
};
const one: WorldShareContainers = {
  ...empty,
  containers: [
    {
      engine: "docker",
      id: "a".repeat(12),
      name: "herdr-world-share-demo",
      share_id: "demo",
      access: "shared-account",
      network: "none",
      image: "localhost/herdr-world-pair-box:dev",
      state: "running",
      status: "Up 1 minute",
    },
  ],
};

/** A scheduler that runs a timer only when the test says so. */
function manual() {
  let now = 0;
  const timers: { at: number; run(): void; cancelled: boolean }[] = [];
  return {
    now: () => now,
    scheduler: {
      schedule(run: () => void, delay: number) {
        const timer = { at: now + delay, run, cancelled: false };
        timers.push(timer);
        return {
          cancel: () => {
            timer.cancelled = true;
          },
        };
      },
    },
    pending: () => timers.filter((timer) => !timer.cancelled).length,
    /** Moves time on and runs what was due. */
    async advance(ms: number) {
      now += ms;
      for (const timer of timers.splice(0)) {
        if (timer.cancelled) continue;
        if (timer.at <= now) timer.run();
        else timers.push(timer);
      }
      // The read a timer started finishes in the next turns.
      await new Promise((resolve) => setImmediate(resolve));
      await new Promise((resolve) => setImmediate(resolve));
    },
  };
}

function inventory(
  reads: WorldShareContainers[],
  hasShares = false,
  sharing?: { on: boolean },
) {
  const time = manual();
  let calls = 0;
  let published = 0;
  const value = createContainerInventory({
    read: async () => reads[Math.min(calls++, reads.length - 1)]!,
    publish: () => {
      published++;
    },
    now: time.now,
    scheduler: time.scheduler,
    hasShares: () => hasShares,
    ...(sharing ? { enabled: async () => sharing.on } : {}),
  });
  return { value, time, reads: () => calls, published: () => published };
}

test("a person who never shares costs no engine call and no timer", async () => {
  const world = inventory([empty]);
  world.value.start();
  await world.time.advance(10 * INVENTORY_INTERVAL_MS);
  expect(world.reads()).toBe(0);
  expect(world.time.pending()).toBe(0);
  expect(world.value.published()).toBeNull();
});

test("an action reads the engines and publishes once; an unchanged read publishes nothing", async () => {
  const world = inventory([one, one]);
  await world.value.refresh();
  expect(world.value.published()).toEqual(one);
  expect(world.published()).toBe(1);
  await world.value.refresh();
  expect(world.reads()).toBe(2);
  expect(world.published()).toBe(1);
});

test("while a container exists the watch reads once per interval and publishes changes; it stops with the service", async () => {
  const world = inventory([one, one, empty, empty]);
  await world.value.refresh();
  expect(world.time.pending()).toBe(1);
  await world.time.advance(INVENTORY_INTERVAL_MS - 1);
  expect(world.reads()).toBe(1);
  await world.time.advance(1);
  expect(world.reads()).toBe(2);
  expect(world.published()).toBe(1);
  await world.time.advance(INVENTORY_INTERVAL_MS);
  // The container is gone: published, and the watch ends (no reason left).
  expect(world.value.published()).toEqual(empty);
  expect(world.published()).toBe(2);
  expect(world.time.pending()).toBe(0);
  world.value.stop();
});

test("a view's look keeps the watch going for a while, then it ends with nothing to look at", async () => {
  const world = inventory([empty]);
  // The look is a read in line with every other, answered once it is in.
  await world.value.look();
  expect(world.reads()).toBe(1);
  expect(world.value.published()).toEqual(empty);
  expect(world.time.pending()).toBe(1);
  await world.time.advance(INVENTORY_INTERVAL_MS);
  expect(world.reads()).toBe(2);
  await world.time.advance(INVENTORY_LOOK_MS);
  expect(world.time.pending()).toBe(0);
  const reads = world.reads();
  await world.time.advance(10 * INVENTORY_INTERVAL_MS);
  expect(world.reads()).toBe(reads);
});

test("while sharing is off a view's look reads nothing and arms no watch, and starting looks at nothing", async () => {
  const world = inventory([one], true, { on: false });
  await world.value.look();
  await world.value.start();
  await world.time.advance(10 * INVENTORY_INTERVAL_MS);
  expect(world.time.pending()).toBe(0);
  expect(world.reads()).toBe(0);
  expect(world.value.published()).toBeNull();
});

test("turning sharing off ends a running watch at its next turn, without reading", async () => {
  const sharing = { on: true };
  const world = inventory([one], false, sharing);
  await world.value.look();
  expect(world.time.pending()).toBe(1);
  sharing.on = false;
  await world.time.advance(INVENTORY_INTERVAL_MS);
  // Only the look's own read: the watch's turn found sharing off.
  expect(world.reads()).toBe(1);
  expect(world.time.pending()).toBe(0);
});

test("an active share of this World is a reason to look from the start", async () => {
  const world = inventory([one], true);
  world.value.start();
  await world.time.advance(0);
  expect(world.reads()).toBe(1);
  expect(world.value.published()).toEqual(one);
  expect(world.time.pending()).toBe(1);
  world.value.stop();
  expect(world.time.pending()).toBe(0);
});

test("a read asked for while another runs starts after it, so an action is never missed", async () => {
  const time = manual();
  const gates: (() => void)[] = [];
  const starts: number[] = [];
  const value = createContainerInventory({
    read: () =>
      new Promise((resolve) => {
        starts.push(starts.length);
        gates.push(() => resolve(starts.length === 1 ? empty : one));
      }),
    publish: () => {},
    now: time.now,
  });
  const first = value.refresh();
  const second = value.refresh();
  await new Promise((resolve) => setImmediate(resolve));
  expect(starts).toHaveLength(1);
  gates[0]!();
  await first;
  await new Promise((resolve) => setImmediate(resolve));
  expect(starts).toHaveLength(2);
  gates[1]!();
  await second;
  expect(value.published()).toEqual(one);
});

test("a failed read keeps the last value and publishes nothing", async () => {
  const time = manual();
  let fail = false;
  const value = createContainerInventory({
    read: async () => {
      if (fail) throw new Error("engine down");
      return one;
    },
    publish: () => {},
    now: time.now,
  });
  await value.refresh();
  fail = true;
  await value.refresh();
  expect(value.published()).toEqual(one);
});

test("a view's look, an action's read and the watch are adopted in the order they started, so World never publishes backwards", async () => {
  const time = manual();
  const gates: ((value: WorldShareContainers) => void)[] = [];
  const value = createContainerInventory({
    read: () => new Promise((resolve) => gates.push(resolve)),
    publish: () => {},
    now: time.now,
  });
  const stopped = {
    ...one,
    containers: one.containers.map((row) => ({
      ...row,
      state: "stopped" as const,
    })),
  };
  // A view's look reads "running" and stalls; Stop's read-back is asked meanwhile.
  const looking = value.look();
  const stopRead = value.refresh();
  await new Promise((resolve) => setImmediate(resolve));
  expect(gates).toHaveLength(1);
  gates[0]!(one);
  await looking;
  await new Promise((resolve) => setImmediate(resolve));
  // Stop's read starts only after the look's ended, and it is the one kept.
  expect(gates).toHaveLength(2);
  gates[1]!(stopped);
  await stopRead;
  expect(value.published()).toEqual(stopped);
});

test("a read that outlasts the deadline is given up and never adopted later", async () => {
  const time = manual();
  const gates: ((value: WorldShareContainers) => void)[] = [];
  const value = createContainerInventory({
    read: () => new Promise((resolve) => gates.push(resolve)),
    publish: () => {},
    now: time.now,
    scheduler: time.scheduler,
  });
  const slow = value.refresh();
  await new Promise((resolve) => setImmediate(resolve));
  await time.advance(INVENTORY_DEADLINE_MS);
  await slow;
  expect(value.published()).toBeNull();
  // The next read goes ahead; the late answer of the first changes nothing.
  const next = value.refresh();
  await new Promise((resolve) => setImmediate(resolve));
  expect(gates).toHaveLength(2);
  gates[1]!(empty);
  await next;
  gates[0]!(one);
  await new Promise((resolve) => setImmediate(resolve));
  expect(value.published()).toEqual(empty);
  value.stop();
});
