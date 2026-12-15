import { expect, test } from "bun:test";
import {
  TOWN_CONTEXT_RECOVERY_MS,
  watchTownContext,
} from "./townContextRecovery";

function fixture() {
  let now = 0;
  const timers = new Map<number, { at: number; run: () => void }>();
  let next = 0;
  const clock = {
    setTimeout: (run: () => void, delay = 0) => {
      timers.set(++next, { at: now + delay, run });
      return next;
    },
    clearTimeout: (id: number | undefined) => {
      if (id !== undefined) timers.delete(id);
    },
  };
  const advance = (ms: number) => {
    now += ms;
    for (const [id, timer] of [...timers])
      if (timer.at <= now) {
        timers.delete(id);
        timer.run();
      }
  };
  const canvas = Object.assign(new EventTarget(), {
    style: { visibility: "" },
  });
  const visibility = Object.assign(new EventTarget(), { hidden: false });
  const show = (hidden: boolean) => {
    visibility.hidden = hidden;
    visibility.dispatchEvent(new Event("visibilitychange"));
  };
  let replaced = 0;
  let losses = 0;
  const stop = watchTownContext(canvas, () => (replaced += 1), {
    clock,
    visibility,
    onLost: () => (losses += 1),
  });
  const fire = (type: string) => canvas.dispatchEvent(new Event(type));
  return {
    canvas,
    advance,
    show,
    fire,
    stop,
    timers,
    replaced: () => replaced,
    losses: () => losses,
  };
}

test("a restored context keeps its canvas and shows it again", () => {
  const town = fixture();
  town.fire("webglcontextlost");
  expect(town.canvas.style.visibility).toBe("hidden");
  expect(town.losses()).toBe(1);
  town.advance(TOWN_CONTEXT_RECOVERY_MS - 1);
  town.fire("webglcontextrestored");
  expect(town.canvas.style.visibility).toBe("");
  town.advance(TOWN_CONTEXT_RECOVERY_MS * 2);
  expect(town.replaced()).toBe(0);
  expect(town.timers.size).toBe(0);
});

test("a context never restored is replaced once, after the wait", () => {
  const town = fixture();
  town.fire("webglcontextlost");
  town.advance(TOWN_CONTEXT_RECOVERY_MS - 1);
  expect(town.replaced()).toBe(0);
  town.advance(1);
  expect(town.replaced()).toBe(1);
  // A late restore or a repeated loss does not replace it again.
  town.fire("webglcontextrestored");
  town.fire("webglcontextlost");
  town.show(false);
  town.advance(TOWN_CONTEXT_RECOVERY_MS * 2);
  expect(town.replaced()).toBe(1);
});

test("a hidden tab waits until it is shown, then replaces at once", () => {
  const town = fixture();
  town.show(true);
  town.fire("webglcontextlost");
  town.advance(TOWN_CONTEXT_RECOVERY_MS * 5);
  expect(town.replaced()).toBe(0);
  town.show(false);
  expect(town.replaced()).toBe(1);
});

test("shown again before the wait ends, a lost Town is replaced now", () => {
  const town = fixture();
  town.show(true);
  town.fire("webglcontextlost");
  town.show(false);
  expect(town.replaced()).toBe(1);
  expect(town.timers.size).toBe(0);
});

test("visibility alone never replaces a drawing Town", () => {
  const town = fixture();
  town.show(true);
  town.show(false);
  town.fire("webglcontextlost");
  town.fire("webglcontextrestored");
  town.show(true);
  town.show(false);
  expect(town.replaced()).toBe(0);
});

test("a disposed watch ignores later losses", () => {
  const town = fixture();
  town.fire("webglcontextlost");
  town.stop();
  expect(town.timers.size).toBe(0);
  town.fire("webglcontextlost");
  town.show(false);
  town.advance(TOWN_CONTEXT_RECOVERY_MS * 2);
  expect(town.replaced()).toBe(0);
});
