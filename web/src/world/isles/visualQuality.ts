import { worldLocalStorage } from "../../browserStorage";

/**
 * The World view's Visual quality (world-view design D2): Auto, High or
 * Low, kept per browser (Settings › Appearance). High draws bloom, 2048 px
 * soft shadows and up to 2 device pixels per CSS pixel; Low no bloom, 1024
 * px shadows, up to 1.25, and no ambient motion. Auto is High on the desktop
 * layout and Low on phones, and drops to Low for the rest of the page's life
 * when frames run slow (`IslesFrameWatch`); it never raises itself again.
 * Presentation only: never a World fact. It does not import three.js.
 */

export type IslesQualityChoice = "auto" | "high" | "low";
export type IslesQuality = "high" | "low";

const ISLES_QUALITY_CHOICES: readonly IslesQualityChoice[] = [
  "auto",
  "high",
  "low",
];
/** @internal The storage key, for tests. */
export const ISLES_QUALITY_KEY = "worldVisualQuality.v1";

export type IslesQualityProfile = {
  bloom: boolean;
  /** Shadow map size, px. */
  shadows: number;
  maxPixelRatio: number;
  /** Water, sway, smoke and clouds under the default motion setting. */
  ambient: boolean;
};

export const ISLES_QUALITY_PROFILES: Record<IslesQuality, IslesQualityProfile> =
  {
    high: { bloom: true, shadows: 2048, maxPixelRatio: 2, ambient: true },
    low: { bloom: false, shadows: 1024, maxPixelRatio: 1.25, ambient: false },
  };

const isChoice = (value: unknown): value is IslesQualityChoice =>
  (ISLES_QUALITY_CHOICES as readonly unknown[]).includes(value);

let choice: IslesQualityChoice | null = null;
/** Auto dropped to Low this page load. */
let autoLow = false;
/** What Auto last resolved to where the view ran, for Settings. */
let autoShown: IslesQuality | null = null;
const listeners = new Set<() => void>();
const notify = () => {
  for (const listener of listeners) listener();
};

export function islesQualityChoice(): IslesQualityChoice {
  if (choice === null) {
    const saved = worldLocalStorage.getItem(ISLES_QUALITY_KEY);
    choice = isChoice(saved) ? saved : "auto";
  }
  return choice;
}

export function setIslesQualityChoice(next: IslesQualityChoice) {
  if (next === islesQualityChoice()) return;
  choice = next;
  try {
    if (next === "auto") worldLocalStorage.removeItem(ISLES_QUALITY_KEY);
    else worldLocalStorage.setItem(ISLES_QUALITY_KEY, next);
  } catch {
    // Storage refused (a private window): the choice lasts for this page.
  }
  notify();
}

export function subscribeIslesQuality(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The quality the view draws at, on the phone layout or not. */
export function islesQuality(phone: boolean): IslesQuality {
  const current = islesQualityChoice();
  if (current !== "auto") return current;
  const resolved = phone || autoLow ? "low" : "high";
  if (resolved !== autoShown) {
    autoShown = resolved;
    queueMicrotask(notify);
  }
  return resolved;
}

/** Auto's label in Settings: "Auto (Low)" once the view has decided. */
export function islesAutoLabel() {
  return autoShown === "low"
    ? "Auto (Low)"
    : autoShown === "high"
      ? "Auto (High)"
      : "Auto";
}

/** Auto drops to Low for this page load. */
function dropAutoToLow() {
  if (autoLow) return;
  autoLow = true;
  notify();
}

/** @internal Tests: forget the choice and the session's Auto drop. */
export function resetIslesQualityForTest() {
  choice = null;
  autoLow = false;
  autoShown = null;
  listeners.clear();
}

/** How long the frame window is, ms. */
const WINDOW_MS = 5000;
/** Slow: the window's p95 frame time above this many refresh intervals. */
const SLOW_FACTOR = 1.5;
/** A 60 Hz display's refresh interval: the longest one we assume. */
const REFRESH_60HZ = 1000 / 60;

const percentile = (sorted: readonly number[], p: number) =>
  sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] ?? 0;

/**
 * Auto's downgrade rule (D2): over a 5 s window of frames drawn back to back,
 * a p95 frame time above 1.5 times the display's refresh interval (25 ms at
 * 60 Hz) drops Auto to Low for the session. A frame's time is the interval
 * since the frame before it, which includes the GPU's work the browser
 * waited on; only frames the view asked for straight after the previous one
 * count. The refresh interval is the window's fastest frames (its 5th
 * percentile), never above a 60 Hz display's.
 */
/** A pause longer than this before a draw is a still scene, not a frame. */
const PAUSE_MS = 500;

/**
 * The frame-time sample a draw gives, or null when it says nothing about
 * rendering. `requestDelay` is how long after the previous frame began the
 * draw was asked for (null when nothing asked: an ambient or clock frame);
 * `interval` is the time between the two frames. Only a frame asked for
 * within one 60 Hz interval of the previous one was waiting on the
 * renderer. One asked for later (a notched wheel's next click, a pause in a
 * drag, an ambient timer) measures the input's or the timer's spacing.
 */
export function islesFrameSample(
  requestDelay: number | null,
  interval: number,
): number | null {
  if (requestDelay === null || requestDelay >= REFRESH_60HZ) return null;
  return interval > 0 && interval < PAUSE_MS ? interval : null;
}

export class IslesFrameWatch {
  private samples: { at: number; ms: number }[] = [];
  private first: number | null = null;

  /** One waiting frame (islesFrameSample), `ms` after the one before, at `at`. */
  sample(at: number, ms: number) {
    if (islesQualityChoice() !== "auto" || autoLow) return;
    this.first ??= at;
    this.samples.push({ at, ms });
    while (this.samples.length && this.samples[0]!.at < at - WINDOW_MS)
      this.samples.shift();
    if (at - this.first < WINDOW_MS || this.samples.length < 30) return;
    if (this.slow()) dropAutoToLow();
  }

  /** A pause (hidden tab, a still scene): the window starts again. */
  reset() {
    this.samples = [];
    this.first = null;
  }

  private slow() {
    const sorted = this.samples
      .map((sample) => sample.ms)
      .sort((a, b) => a - b);
    const refresh = Math.min(REFRESH_60HZ, percentile(sorted, 0.05));
    return percentile(sorted, 0.95) > SLOW_FACTOR * refresh;
  }
}
