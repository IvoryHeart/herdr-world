import { afterAll, afterEach, beforeAll, expect, test } from "bun:test";
import { Window } from "happy-dom";
import { worldLocalStorage } from "../../browserStorage";
import { IslesFrameWatch, islesFrameSample } from "./visualQualityWatch";
import {
  ISLES_QUALITY_KEY,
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

test("a faster display is held to the same 25 ms bar as a 60 Hz one", () => {
  // 120 Hz: its fastest frames are 8.3 ms. 20 ms frames miss its own
  // refresh but meet the 60 fps budget's bar, so Auto keeps High.
  const feed120 = (watch: IslesFrameWatch, slow: number) => {
    let at = 0;
    for (let n = 0; n < 900; n++) {
      const ms = n % 10 === 0 ? 1000 / 120 : slow;
      at += ms;
      watch.sample(at, ms);
    }
  };
  feed120(new IslesFrameWatch(), 20);
  expect(islesQuality(false)).toBe("high");
  // Over 25 ms it drops, as on a 60 Hz display.
  feed120(new IslesFrameWatch(), 26);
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

/**
 * Draws as the stage makes them: input arrives every `inputMs`, each input
 * asks for a frame, and the frame lands at the next display interval after
 * rendering for `renderMs`. Returns the samples the stage would record.
 */
function draws(inputMs: number, renderMs: number, seconds: number, from = 0) {
  const watch = new IslesFrameWatch();
  let lastFrame = from;
  let input = from;
  while (input < from + seconds * 1000) {
    input += inputMs;
    // The next frame begins at the first 60 Hz boundary after the input,
    // and no earlier than the last frame plus its render time.
    const ready = Math.max(input, lastFrame + renderMs);
    const frame = Math.ceil(ready / (1000 / 60)) * (1000 / 60);
    const sample = islesFrameSample(input - lastFrame, frame - lastFrame);
    if (sample !== null) watch.sample(frame, sample);
    lastFrame = frame;
  }
}

test("only a frame that waited on the renderer is a frame-time sample", () => {
  // Asked for within one 60 Hz interval of the last frame: rendering time.
  expect(islesFrameSample(4, 16.7)).toBe(16.7);
  expect(islesFrameSample(0, 40)).toBe(40);
  // Asked for later: the input's spacing, not the renderer's.
  expect(islesFrameSample(17, 90)).toBeNull();
  expect(islesFrameSample(88, 100)).toBeNull();
  // Nothing asked (an ambient or clock frame), or a pause.
  expect(islesFrameSample(null, 33)).toBeNull();
  expect(islesFrameSample(2, 800)).toBeNull();
});

test("a notched mouse wheel or a paused drag on a fast GPU keeps Auto on High", () => {
  // One quick frame, then a notched wheel 6 s later: a notch every 50, 90
  // or 150 ms, each drawing one fast frame, for 10 s.
  for (const notch of [50, 90, 150]) {
    draws(16, 2, 0.1);
    draws(notch, 2, 10, 6000);
    expect(islesQuality(false)).toBe("high");
  }
  // A drag that moves, pauses a second, and moves again.
  const watch = new IslesFrameWatch();
  let at = 0;
  for (let burst = 0; burst < 10; burst++) {
    for (let n = 0; n < 20; n++) {
      at += 1000 / 60;
      const sample = islesFrameSample(5, 1000 / 60);
      if (sample !== null) watch.sample(at, sample);
    }
    at += 1000;
    const pause = islesFrameSample(1000, 1000 + 1000 / 60);
    if (pause !== null) watch.sample(at, pause);
  }
  expect(islesQuality(false)).toBe("high");
});

test("a renderer that cannot keep up with input still drops Auto to Low", () => {
  // Pointer moves every 8 ms; each frame takes 40 ms to render.
  draws(8, 40, 10);
  expect(islesQuality(false)).toBe("low");
});
