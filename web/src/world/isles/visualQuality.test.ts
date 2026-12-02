import { afterAll, afterEach, beforeAll, expect, test } from "bun:test";
import { Window } from "happy-dom";
import { worldLocalStorage } from "../../browserStorage";
import {
  ISLES_QUALITY_KEY,
  IslesFrameWatch,
  islesAutoLabel,
  islesQuality,
  islesQualityChoice,
  resetIslesQualityForTest,
  setIslesQualityChoice,
  subscribeIslesQuality,
} from "./visualQuality";

const hadStorage = "localStorage" in globalThis;
beforeAll(() => {
  if (!hadStorage)
    Object.assign(globalThis, { localStorage: new Window().localStorage });
});
afterEach(() => {
  worldLocalStorage.removeItem(ISLES_QUALITY_KEY);
  resetIslesQualityForTest();
});
afterAll(() => {
  if (!hadStorage) Reflect.deleteProperty(globalThis, "localStorage");
});

/** Feeds `seconds` of back-to-back frames of `ms` each from time `from`. */
function feed(watch: IslesFrameWatch, ms: number, seconds: number, from = 0) {
  let at = from;
  while (at < from + seconds * 1000) {
    at += ms;
    watch.sample(at, ms);
  }
  return at;
}

test("Auto is High on the desktop layout and Low on phones", () => {
  expect(islesQualityChoice()).toBe("auto");
  expect(islesQuality(false)).toBe("high");
  expect(islesQuality(true)).toBe("low");
});

test("a held choice is kept per browser and wins on any layout", () => {
  setIslesQualityChoice("high");
  expect(worldLocalStorage.getItem(ISLES_QUALITY_KEY)).toBe("high");
  resetIslesQualityForTest();
  expect(islesQualityChoice()).toBe("high");
  expect(islesQuality(true)).toBe("high");
  setIslesQualityChoice("auto");
  expect(worldLocalStorage.getItem(ISLES_QUALITY_KEY)).toBeNull();
});

test("slow frames for 5 s drop Auto to Low for the session, and it never rises", async () => {
  const watch = new IslesFrameWatch();
  let told = 0;
  subscribeIslesQuality(() => told++);
  expect(islesQuality(false)).toBe("high");
  // 40 ms frames: p95 above 25 ms (1.5 × a 60 Hz refresh) after 5 s.
  const at = feed(watch, 40, 4.9);
  expect(islesQuality(false)).toBe("high");
  feed(watch, 40, 0.3, at);
  expect(islesQuality(false)).toBe("low");
  await Promise.resolve();
  expect(islesAutoLabel()).toBe("Auto (Low)");
  expect(told).toBeGreaterThan(0);
  // Fast frames later do not raise it.
  feed(watch, 16, 10, 20_000);
  expect(islesQuality(false)).toBe("low");
});

test("frames within 1.5 refresh intervals keep High", () => {
  const watch = new IslesFrameWatch();
  // Mostly 60 Hz frames with an occasional slow one: p95 stays at 16.7 ms.
  let at = 0;
  for (let n = 0; n < 600; n++) {
    const ms = n % 40 === 0 ? 50 : 1000 / 60;
    at += ms;
    watch.sample(at, ms);
  }
  expect(islesQuality(false)).toBe("high");
});

test("a 120 Hz display is held to its own refresh interval", () => {
  const watch = new IslesFrameWatch();
  // Its fastest frames are 8.3 ms, so 14 ms frames (over 12.5 ms) are slow.
  let at = 0;
  for (let n = 0; n < 900; n++) {
    const ms = n % 10 === 0 ? 1000 / 120 : 14;
    at += ms;
    watch.sample(at, ms);
  }
  expect(islesQuality(false)).toBe("low");
});

test("a pause starts the window again, and held choices are never changed", () => {
  const watch = new IslesFrameWatch();
  const at = feed(watch, 40, 4);
  watch.reset();
  feed(watch, 40, 4, at + 60_000);
  expect(islesQuality(false)).toBe("high");
  setIslesQualityChoice("high");
  feed(watch, 40, 10, 200_000);
  expect(islesQuality(false)).toBe("high");
});
