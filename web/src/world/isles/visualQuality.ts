import { worldLocalStorage } from "../../browserStorage";

/**
 * The World view's Visual quality (world-view design D2): Auto, High or
 * Low, kept per browser (Settings › Appearance). High draws bloom, 2048 px
 * soft shadows and up to 2 device pixels per CSS pixel; Low no bloom, 1024
 * px shadows, up to 1.25, and no ambient motion. Auto is High on the desktop
 * layout and Low on phones, and drops to Low for the rest of the page's life
 * when frames run slow (`IslesFrameWatch`, visualQualityWatch.ts); it never
 * raises itself again. Presentation only: never a World fact. It does not
 * import three.js. Settings loads this part with the first load; the
 * profiles and the frame watch load with the scene.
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

/** Whether Auto has dropped to Low this page load. */
export const islesAutoLow = () => autoLow;

/** Auto drops to Low for this page load (visualQualityWatch.ts). */
export function dropIslesAutoToLow() {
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
