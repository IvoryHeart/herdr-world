import { expect, test } from "bun:test";
import { Ticker } from "pixi.js";
import { injectClock } from "../../clock";
import {
  advancePixiSystemTicker,
  holdPixiSystemTicker,
} from "./pixiSystemTicker";

test("Pixi advances only on the injected frame time with no native ticker", () => {
  let now = 120;
  const restore = injectClock({ monotonic: () => now });
  const system = Ticker.system;
  const frames: number[] = [];
  const listener = () => frames.push(system.lastTime);
  holdPixiSystemTicker();
  system.lastTime = now;
  system.add(listener);
  try {
    expect(system.started).toBe(false);
    expect(frames).toEqual([]);
    now += 16;
    advancePixiSystemTicker();
    expect(system.lastTime).toBe(now);
    expect(frames).toHaveLength(1);
    expect(system.started).toBe(false);
    now += 16;
    expect(frames).toHaveLength(1);
    advancePixiSystemTicker();
    expect(system.lastTime).toBe(now);
    expect(frames).toHaveLength(2);
  } finally {
    system.remove(listener);
    restore();
  }
});
