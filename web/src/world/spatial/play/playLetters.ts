/**
 * F's letters (spatial/play/): one on everything in view, nearest the
 * middle first, so a small or half-hidden thing is reached without aiming.
 */

/** Home row first; I, L and O read as digits, and F puts the letters away. */
const ALL = "ASDGHJKQWERTYUPZXCVBNM";

/**
 * A letter for each target, or two for those furthest out when the letters
 * run out. No label starts another, so typing one is never ambiguous.
 * `closes`: the keys that put the letters away, where they are not F.
 */
export function playLetters(
  targets: readonly { key: string; x: number; y: number }[],
  middle: { x: number; y: number },
  closes: readonly string[] = [],
): Map<string, string> {
  const LETTERS = [...ALL].filter((letter) => !closes.includes(letter));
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
  const single = LETTERS.slice(0, LETTERS.length - starts);
  const double = LETTERS.slice(LETTERS.length - starts).flatMap((first) =>
    LETTERS.map((second) => first + second),
  );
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

/** A label's box as play.css draws it, with a little air around it. */
const LABEL = { edge: 16, letter: 10, height: 24 };
/** How far each ring of tries lies from the last, in pixels. */
const RING = 13;

/**
 * Where each label stands, by its middle: on its thing, or as near to it as
 * there is room, so crowded labels never cover each other. Those nearest the
 * middle, with one letter, choose first. All stay inside `size`.
 */
export function playLetterPlaces(
  targets: readonly { key: string; x: number; y: number }[],
  labels: ReadonlyMap<string, string>,
  size: { width: number; height: number },
): Map<string, { x: number; y: number }> {
  const at = new Map(targets.map((target) => [target.key, target]));
  const places = new Map<string, { x: number; y: number }>();
  const taken: { x: number; y: number; w: number }[] = [];
  for (const [key, label] of labels) {
    const target = at.get(key);
    if (!target) continue;
    const w = LABEL.edge + LABEL.letter * label.length;
    const inside = (x: number, y: number) => ({
      x: Math.min(Math.max(x, w / 2), Math.max(w / 2, size.width - w / 2)),
      y: Math.min(
        Math.max(y, LABEL.height / 2),
        Math.max(LABEL.height / 2, size.height - LABEL.height / 2),
      ),
    });
    const free = ({ x, y }: { x: number; y: number }) =>
      taken.every(
        (other) =>
          Math.abs(other.x - x) >= (other.w + w) / 2 ||
          Math.abs(other.y - y) >= LABEL.height,
      );
    let place = inside(target.x, target.y);
    const reach = Math.hypot(size.width, size.height);
    for (let far = RING; !free(place) && far < reach; far += RING) {
      const tries = Math.ceil((2 * Math.PI * far) / RING);
      for (let n = 0; n < tries; n++) {
        const turn = (2 * Math.PI * n) / tries - Math.PI / 2;
        const next = inside(
          target.x + Math.cos(turn) * far,
          target.y + Math.sin(turn) * far,
        );
        if (!free(next)) continue;
        place = next;
        break;
      }
    }
    taken.push({ ...place, w });
    places.set(key, place);
  }
  return places;
}
