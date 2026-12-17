/**
 * Shaved hair up close (townCloseup.ts, hair style 4): short stubble that
 * follows the skull in one solid tone between the skin and the hair, paler
 * where the light catches it and at the hairline, with a sparse grain.
 */

import type { TownLook } from "../spatial/look";

type Rect = (x: number, y: number, w: number, h: number, color: string) => void;

/** A colour `t` of the way from `a` to `b` (0 is `a`, 1 is `b`). */
function mix(a: string, b: string, t: number) {
  const channel = (hex: string, at: number) =>
    Number.parseInt(hex.slice(at, at + 2), 16);
  const n = [1, 3, 5].reduce(
    (sum, at) =>
      sum * 256 +
      Math.round(channel(a, at) + (channel(b, at) - channel(a, at)) * t),
    1,
  );
  return `#${n.toString(16).slice(1)}`;
}

/**
 * @internal Shaved hair's tones: the stubble's `tone`, the scalp seen through
 * hair cut to the skin, halfway between the skin and the hair; a `soft` tone
 * nearer the skin where the light catches it and at the hairline; and the
 * `grain`, nearer the hair.
 */
export function townStubbleTones(look: Pick<TownLook, "skin" | "hair">) {
  return {
    tone: mix(look.skin, look.hair, 0.5),
    soft: mix(look.skin, look.hair, 0.34),
    grain: mix(look.skin, look.hair, 0.66),
  };
}

type TownStubbleArea = readonly (readonly [
  x: number,
  y: number,
  w: number,
  h: number,
])[];

/**
 * Shaved hair: short stubble over the scalp `area`, one solid tone that
 * follows the skull, its `soft` rectangles (the lit side and the hairline)
 * paler. A sparse, irregular grain sits inside it, away from its edges and
 * the lit side. It is never a lattice of dots, which reads as a net cap.
 */
export function townStubble(
  R: Rect,
  look: Pick<TownLook, "skin" | "hair">,
  area: TownStubbleArea,
  soft: TownStubbleArea,
) {
  const tones = townStubbleTones(look);
  const inside = (set: TownStubbleArea, x: number, y: number) =>
    set.some(
      ([ax, ay, w, h]) => x >= ax && x < ax + w && y >= ay && y < ay + h,
    );
  for (const [x, y, w, h] of area) R(x, y, w, h, tones.tone);
  for (const [x, y, w, h] of soft) R(x, y, w, h, tones.soft);
  // A sparse, irregular grain: a fixed scatter, specks never touching and
  // never two to a row in a dotted line.
  const specks = new Set<string>();
  const crowded = (x: number, y: number) =>
    [
      [x - 3, y],
      [x - 2, y],
      [x - 1, y],
      [x - 2, y - 1],
      [x - 1, y - 1],
      [x, y - 1],
      [x + 1, y - 1],
      [x + 2, y - 1],
    ].some(([nx, ny]) => specks.has(`${nx},${ny}`));
  const clear = (x: number, y: number) =>
    inside(area, x, y) && !inside(soft, x, y);
  const top = Math.min(...area.map(([, y]) => y));
  const bottom = Math.max(...area.map(([, y, , h]) => y + h));
  const left = Math.min(...area.map(([x]) => x));
  const right = Math.max(...area.map(([x, , w]) => x + w));
  for (let y = top; y < bottom; y += 1)
    for (let x = left; x < right; x += 1) {
      const inner =
        clear(x, y) &&
        clear(x - 1, y) &&
        clear(x + 1, y) &&
        clear(x, y - 1) &&
        clear(x, y + 1);
      if (!inner || crowded(x, y) || scatter(x, y) >= 0.25) continue;
      specks.add(`${x},${y}`);
      R(x, y, 1, 1, tones.grain);
    }
}

/** A fixed pseudo-random value in [0, 1) for an art pixel, the same every frame. */
function scatter(x: number, y: number) {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 2 ** 32;
}
