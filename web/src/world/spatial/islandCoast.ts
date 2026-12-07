/**
 * An island's coastline, shared by the layout that spaces islands and the
 * views that draw them, so islands stand apart by the coasts drawn, not by
 * circles round them. As the prototype draws its coastlines
 * (docs/design/world-view/prototype.html, `islR`): a superellipse round the
 * plots, squarish like its towns, with three small harmonics so no two
 * islands are alike. Pure; no three.js.
 */

/** A small deterministic hash of a string, 0–1: the same island always dresses the same. */
export function islesHash(text: string, salt = 0) {
  let h = 2166136261 ^ salt;
  for (let i = 0; i < text.length; i++)
    h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return ((h >>> 0) % 100000) / 100000;
}

/** Grass and sand between the outermost plots and the shore, in metres. */
const SHORE_MARGIN = 2;
/** The prototype's coastline harmonics' greatest sum (its `h`). */
const HARMONICS = 0.06;
/** Rays the coast is found along, round the island. */
const TABLE = 360;

type Rect = { x0: number; x1: number; z0: number; z1: number };

/**
 * The coast's distance from the island's centre along a ray at `angle`
 * (0 = +x, counter-clockwise from above), for an island keyed `key` whose
 * plots cover `rects` (relative to its centre); an island without plots is
 * round, a little inside `radius`.
 */
export function islandCoast(
  key: string,
  rects: readonly Rect[],
  radius: number,
): (angle: number) => number {
  // The plots' box: the coast is centred on it, not on the spiral's start.
  let x0 = Infinity;
  let x1 = -Infinity;
  let z0 = Infinity;
  let z1 = -Infinity;
  for (const rect of rects) {
    x0 = Math.min(x0, rect.x0);
    x1 = Math.max(x1, rect.x1);
    z0 = Math.min(z0, rect.z0);
    z1 = Math.max(z1, rect.z1);
  }
  const empty = !rects.length;
  const cx = empty ? 0 : (x0 + x1) / 2;
  const cz = empty ? 0 : (z0 + z1) / 2;
  // Squarish for a town, rounder for a small island, as the prototype's
  // (its smallest island 2.6, its home town 3.4).
  const n =
    2.6 +
    0.6 * Math.min(1, Math.max(0, rects.length - 1) / 8) +
    0.2 * islesHash(key, 3);
  // The plots' outer corner lies on the superellipse, inside the harmonics.
  const f = 2 ** (1 / n) / (1 - HARMONICS);
  const rx = empty ? radius * 0.92 : ((x1 - x0) / 2 + SHORE_MARGIN) * f;
  const rz = empty ? radius * 0.92 : ((z1 - z0) / 2 + SHORE_MARGIN) * f;
  const h = [0.022, 0.018, 0.012].map(
    (amount, k) => amount * (0.8 + 0.6 * islesHash(key, 4 + k)),
  );
  const ph = [5, 6, 7].map((salt) => islesHash(key, salt) * Math.PI * 2);
  /** How far inside (negative) or outside the coast a point lies, scaled. */
  const outside = (x: number, z: number) => {
    const dx = x - cx;
    const dz = z - cz;
    const th = Math.atan2(dz, dx);
    const c = Math.abs(Math.cos(th)) / rx;
    const s = Math.abs(Math.sin(th)) / rz;
    const r =
      (c ** n + s ** n) ** (-1 / n) *
      (1 +
        h[0]! * Math.sin(3 * th + ph[0]!) +
        h[1]! * Math.sin(5 * th + ph[1]!) +
        h[2]! * Math.sin(8 * th + ph[2]!));
    return Math.hypot(dx, dz) - r;
  };
  // The coast along each ray from the island's own centre, found once.
  const table = new Float32Array(TABLE + 1);
  const far = Math.hypot(Math.abs(cx) + rx, Math.abs(cz) + rz) * 1.2;
  for (let k = 0; k <= TABLE; k++) {
    const angle = (k / TABLE) * Math.PI * 2;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    let lo = 0;
    let hi = far;
    for (let step = 0; step < 24; step++) {
      const mid = (lo + hi) / 2;
      if (outside(cos * mid, sin * mid) < 0) lo = mid;
      else hi = mid;
    }
    table[k] = lo;
  }
  return (angle: number) => {
    const turn = angle / (Math.PI * 2);
    const at = (turn - Math.floor(turn)) * TABLE;
    // A turn a hair under zero wraps to exactly one whole turn.
    const k = Math.min(TABLE - 1, Math.floor(at));
    const t = at - k;
    return table[k]! + (table[k + 1]! - table[k]!) * t;
  };
}
