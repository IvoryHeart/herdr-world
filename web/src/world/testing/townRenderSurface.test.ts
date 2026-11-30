import { expect, test } from "bun:test";
import { frameRenderSurface, demandRenderSurface } from "./townRenderSurface";
import type { ClockTarget } from "./testClock";
import {
  createTownRaster,
  createTownRenderSurface,
  injectTownRenderSurface,
} from "../town/townRenderSurface";

test("a later ground-fill step retains the pending raster and acknowledges only the latest scene", () => {
  let pending: (() => void) | undefined;
  const restore = injectTownRenderSurface(() => ({
    draw: (submit) => {
      pending = submit;
    },
    destroy() {
      pending = undefined;
    },
  }));
  try {
    const surface = createTownRaster();
    const calls: string[] = [];
    surface.draw(
      true,
      () => calls.push("old"),
      () => calls.push("old acknowledgement"),
    );
    surface.draw(
      false,
      () => calls.push("latest"),
      () => calls.push("latest acknowledgement"),
    );
    expect(calls).toEqual([]);
    pending!();
    expect(calls).toEqual(["latest", "latest acknowledgement"]);
    surface.destroy();
    expect(pending).toBeUndefined();
  } finally {
    restore();
  }
});

test("production submits each requested raster synchronously", () => {
  const values: number[] = [];
  const surface = createTownRenderSurface();
  surface.draw(() => values.push(1));
  surface.draw(() => values.push(2));
  expect(values).toEqual([1, 2]);
  surface.destroy();
});

test("test frames present the latest scene and acknowledge only its actual draw", () => {
  const frames = new Map<number, () => void>();
  let id = 0;
  const restore = injectTownRenderSurface(() =>
    frameRenderSurface(
      (run) => {
        frames.set(++id, run);
        return id;
      },
      (key) => {
        frames.delete(key);
      },
    ),
  );
  try {
    const surface = createTownRenderSurface();
    const drawn: number[] = [];
    surface.draw(() => drawn.push(1));
    surface.draw(() => drawn.push(2));
    expect(frames.size).toBe(1);
    expect(drawn).toEqual([]);
    const first = frames.get(1)!;
    frames.delete(1);
    first();
    expect(drawn).toEqual([2]);
    surface.draw(() => drawn.push(3));
    expect(frames.size).toBe(1);
    surface.destroy();
    expect(frames.size).toBe(0);
    surface.draw(() => drawn.push(4));
    expect(frames.size).toBe(0);
    expect(drawn).toEqual([2]);
  } finally {
    restore();
  }
});

test("test time can advance without drawing until an explicit presentation boundary", async () => {
  const { installTestClock } = await import("./testClock");
  const callbacks = new Set<() => void>();
  const surface = demandRenderSurface((run) => {
    callbacks.add(run);
    return () => {
      callbacks.delete(run);
    };
  });
  const target = {
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    requestAnimationFrame: (() => 0) as typeof requestAnimationFrame,
    cancelAnimationFrame: (() => {}) as typeof cancelAnimationFrame,
  };
  const clock = installTestClock(
    target,
    { now: () => 0 },
    {
      beforePresent: () => {
        for (const run of callbacks) run();
      },
    },
  );
  const drawn: number[] = [];
  let logical = 0;
  const scene = () => {
    surface.draw(() => drawn.push(logical));
    logical++;
    target.requestAnimationFrame(scene);
  };
  target.requestAnimationFrame(scene);
  await clock.advance(1600);
  expect(logical).toBe(100);
  expect(drawn).toEqual([]);
  await clock.frame();
  expect(drawn).toEqual([102]);
  await clock.advance(160);
  expect(drawn).toEqual([102]);
  await clock.until(() => logical >= 114, "scene frames did not advance");
  expect(drawn).toEqual([102, 114]);
  await clock.until(
    () => drawn.length === 3,
    "capture never received an actual raster",
  );
  expect(drawn).toEqual([102, 114, 122]);
  surface.destroy();
  expect(callbacks.size).toBe(0);
  surface.draw(() => drawn.push(999));
  await clock.frame();
  expect(drawn).toEqual([102, 114, 122]);
});

test("demanded pictures coalesce before native presentation and disposal cancels them", () => {
  let present: (() => void) | undefined;
  const frames = new Map<number, () => void>();
  let id = 0;
  const surface = demandRenderSurface(
    (run) => {
      present = run;
      return () => {
        present = undefined;
      };
    },
    frameRenderSurface(
      (run) => {
        frames.set(++id, run);
        return id;
      },
      (key) => {
        frames.delete(key);
      },
    ),
  );
  const drawn: number[] = [];
  surface.draw(() => drawn.push(1));
  expect(frames.size).toBe(0);
  present!();
  // A later scene step must replace an already requested picture even when
  // no second presentation is requested; its receipt belongs to that scene.
  surface.draw(() => drawn.push(2));
  expect(frames.size).toBe(1);
  expect(drawn).toEqual([]);
  frames.get(1)!();
  frames.delete(1);
  expect(drawn).toEqual([2]);
  surface.draw(() => drawn.push(3));
  present!();
  surface.destroy();
  expect(present).toBeUndefined();
  expect(frames.size).toBe(0);
  expect(drawn).toEqual([2]);
});

test("scene-only waits retain a raster for an explicit frame or capture wait", async () => {
  const { installTestClock } = await import("./testClock");
  let present: (() => void) | undefined;
  const surface = demandRenderSurface((run) => {
    present = run;
    return () => {
      present = undefined;
    };
  });
  const target = {} as ClockTarget;
  const clock = installTestClock(
    target,
    { now: () => 0 },
    {
      beforePresent: () => present?.(),
    },
  );
  const drawn: number[] = [];
  let frames = 0;
  const step = () => {
    frames++;
    surface.draw(() => drawn.push(frames));
    target.requestAnimationFrame(step);
  };
  target.requestAnimationFrame(step);
  await clock.frame();
  expect(drawn).toEqual([2]);
  await clock.until(() => frames >= 18, "scene did not advance", 1_000, {
    render: false,
  });
  expect(frames).toBe(18);
  expect(drawn).toEqual([2]);
  await clock.frame();
  expect(drawn).toEqual([2, 20]);
  await clock.until(() => drawn.length === 3, "capture received no raster");
  expect(drawn).toEqual([2, 20, 28]);
  surface.destroy();
  expect(present).toBeUndefined();
});
