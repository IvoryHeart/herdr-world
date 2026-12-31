import {
  dropIslesAutoToLow,
  type IslesQuality,
  islesAutoLow,
  islesQualityChoice,
} from "./visualQuality";

/**
 * The scene's half of Visual quality (world-view design D2, visualQuality.ts):
 * what each quality draws and Auto's frame watch. Only the scene imports it,
 * so it stays out of the first load.
 */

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

/** How long the frame window is, ms. */
const WINDOW_MS = 5000;
/** A 60 Hz display's refresh interval. */
const REFRESH_60HZ = 1000 / 60;
/**
 * Slow: the window's p95 frame time above 1.5 times a 60 Hz frame (25 ms),
 * on every display, so a faster display that meets the 60 fps budget keeps
 * High.
 */
const SLOW_MS = 1.5 * REFRESH_60HZ;

const percentile = (sorted: readonly number[], p: number) =>
  sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] ?? 0;

/**
 * Auto's downgrade rule (D2): over a 5 s window of frames drawn back to back,
 * a p95 frame time above 25 ms (1.5 times a 60 Hz frame, on every display)
 * drops Auto to Low for the session. A frame's time is the interval since
 * the frame before it, which includes the GPU's work the browser waited on;
 * only frames the view asked for straight after the previous one count.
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
    if (islesQualityChoice() !== "auto" || islesAutoLow()) return;
    this.first ??= at;
    this.samples.push({ at, ms });
    while (this.samples.length && this.samples[0]!.at < at - WINDOW_MS)
      this.samples.shift();
    if (at - this.first < WINDOW_MS || this.samples.length < 30) return;
    if (this.slow()) dropIslesAutoToLow();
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
    return percentile(sorted, 0.95) > SLOW_MS;
  }
}
