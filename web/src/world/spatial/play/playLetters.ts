/**
 * F's letters (spatial/play/): one on everything in view, nearest the
 * middle first, so a small or half-hidden thing is reached without aiming.
 */

/** Home row first; I, L and O read as digits. */
const LETTERS = "ASDFGHJKQWERTYUPZXCVBNM";

/**
 * A letter for each target, or two for those furthest out when the letters
 * run out. No label starts another, so typing one is never ambiguous.
 */
export function playLetters(
  targets: readonly { key: string; x: number; y: number }[],
  middle: { x: number; y: number },
): Map<string, string> {
  const reach = LETTERS.length * LETTERS.length;
  const near = [...targets]
    .map((target) => ({
      key: target.key,
      far: Math.hypot(target.x - middle.x, target.y - middle.y),
    }))
    .sort((a, b) => a.far - b.far)
    .slice(0, reach);
  // Each letter that starts two gives up itself and gains a whole set.
  const starts = Math.max(
    0,
    Math.ceil((near.length - LETTERS.length) / (LETTERS.length - 1)),
  );
  const single = [...LETTERS].slice(0, LETTERS.length - starts);
  const double = [...LETTERS]
    .slice(LETTERS.length - starts)
    .flatMap((first) => [...LETTERS].map((second) => first + second));
  const labels = [...single, ...double];
  return new Map(near.map(({ key }, index) => [key, labels[index]!]));
}

/** Typing `typed` so far: the one target it names, or whether any still can. */
export function playLetterTyped(
  labels: ReadonlyMap<string, string>,
  typed: string,
): { key: string } | "more" | "none" {
  let more = false;
  for (const [key, label] of labels) {
    if (label === typed) return { key };
    more ||= label.startsWith(typed);
  }
  return more ? "more" : "none";
}
