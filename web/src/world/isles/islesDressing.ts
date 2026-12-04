import { type BufferGeometry, IcosahedronGeometry, PlaneGeometry } from "three";
import type { IslandLayout, IslandPlot } from "../spatial/islands";
import { ISLES_PALETTE } from "./islesPalette";
import { box, part } from "./islesParts";
import {
  ISLES_BEACH,
  ISLES_GROUND,
  type IslesBeach,
  islesHash,
  shoreWobble,
} from "./islesPlaces";

/**
 * An island's dressing (world-view design D8, the prototype's island
 * ground): paving under its plots with paths to the gate and every landing,
 * street lamps along them, bushes and flowers on the grass and rocks at the
 * waterline. Placed from the island's key, so an island always dresses the
 * same, and kept clear of plots, paths, the beach's spots and every deck.
 * `lit` parts take the scene's light; `glow` parts are the lamps' heads,
 * dark glass by day and lit toward night (islesGlow.ts).
 */
export type IslesDressing = { lit: BufferGeometry[]; glow: BufferGeometry[] };

/** Half a pad (3.2 m) plus the street around it. */
const PAVE_HALF = 2;
const PATH = 0.8;
/** Half a deck's width plus clearance, for rocks at the waterline. */
const DECK_CLEAR = 2;
const BUSHES = ["#6f9a55", "#7fae5f", "#5e8a4a"];
const FLOWERS = ["#f2a7c3", "#f6d860", "#fffaf0", "#e76f6f"];

type Rect = { x0: number; x1: number; z0: number; z1: number };
type Segment = { ax: number; az: number; bx: number; bz: number };

/** The paved rectangle under `plots`, or null with none. */
function paving(plots: readonly IslandPlot[]): Rect | null {
  if (!plots.length) return null;
  const xs = plots.map((plot) => plot.x);
  const zs = plots.map((plot) => plot.z);
  return {
    x0: Math.min(...xs) - PAVE_HALF,
    x1: Math.max(...xs) + PAVE_HALF,
    z0: Math.min(...zs) - PAVE_HALF,
    z1: Math.max(...zs) + PAVE_HALF,
  };
}

const clamp = (v: number, lo: number, hi: number) =>
  Math.min(hi, Math.max(lo, v));

/** Distance from (x, z) to a segment. */
function fromSegment(x: number, z: number, s: Segment) {
  const dx = s.bx - s.ax;
  const dz = s.bz - s.az;
  const length = dx * dx + dz * dz || 1;
  const t = clamp(((x - s.ax) * dx + (z - s.az) * dz) / length, 0, 1);
  return Math.hypot(x - (s.ax + t * dx), z - (s.az + t * dz));
}

/** Where the grass meets the beach at `angle`, `inset` metres in. */
function grassEdge(island: IslandLayout, angle: number, inset: number) {
  const r = island.radius - 1.2 + shoreWobble(island.key)(angle) - inset;
  return { x: Math.cos(angle) * r, z: Math.sin(angle) * r };
}

/** The angular gap between two angles, 0–π. */
function apart(a: number, b: number) {
  const d = Math.abs(a - b) % (Math.PI * 2);
  return d > Math.PI ? Math.PI * 2 - d : d;
}

function lamp(x: number, z: number, grey: boolean, dressing: IslesDressing) {
  dressing.lit.push(
    part(box(0.07, 0.95, 0.07), "#3d3a36", x, ISLES_GROUND + 0.47, z, grey),
  );
  dressing.glow.push(
    part(
      box(0.18, 0.18, 0.18),
      grey ? ISLES_PALETTE.lampDark : ISLES_PALETTE.lampLit,
      x,
      ISLES_GROUND + 1.02,
      z,
    ),
  );
}

/** The island's dressing for these shown plots and its beach. */
export function islesDressing(
  island: IslandLayout,
  plots: readonly IslandPlot[],
  beach: IslesBeach,
  grey: boolean,
): IslesDressing {
  const dressing: IslesDressing = { lit: [], glow: [] };
  const rect = paving(plots);
  const paths: Segment[] = [];
  if (rect)
    dressing.lit.push(
      part(
        box(rect.x1 - rect.x0, 0.05, rect.z1 - rect.z0),
        "#cdbfa6",
        (rect.x0 + rect.x1) / 2,
        ISLES_GROUND + 0.025,
        (rect.z0 + rect.z1) / 2,
        grey,
      ),
    );
  // A path from the paving (or the middle) to the gate and each landing.
  for (const angle of [beach.gate, ...beach.landings]) {
    const end = grassEdge(island, angle, -0.6);
    const ax = rect ? clamp(end.x, rect.x0, rect.x1) : 0;
    const az = rect ? clamp(end.z, rect.z0, rect.z1) : 0;
    const length = Math.hypot(end.x - ax, end.z - az);
    if (length < 0.3) continue;
    paths.push({ ax, az, bx: end.x, bz: end.z });
    dressing.lit.push(
      part(
        box(PATH, 0.05, length),
        "#cdbfa6",
        (ax + end.x) / 2,
        ISLES_GROUND + 0.025,
        (az + end.z) / 2,
        grey,
        Math.atan2(end.x - ax, end.z - az),
      ),
    );
    // A lamp beside the path, halfway along.
    const side = PATH / 2 + 0.25;
    const nx = (end.z - az) / length;
    const nz = -(end.x - ax) / length;
    lamp(
      (ax + end.x) / 2 + nx * side,
      (az + end.z) / 2 + nz * side,
      grey,
      dressing,
    );
  }
  if (rect)
    for (const [x, z] of [
      [rect.x0, rect.z0],
      [rect.x1, rect.z0],
      [rect.x0, rect.z1],
      [rect.x1, rect.z1],
    ] as const)
      lamp(x, z, grey, dressing);
  // Bushes and flowers on the grass, clear of paving, paths and plots.
  const clear = (x: number, z: number, margin: number) =>
    (!rect ||
      x < rect.x0 - margin ||
      x > rect.x1 + margin ||
      z < rect.z0 - margin ||
      z > rect.z1 + margin) &&
    paths.every((path) => fromSegment(x, z, path) > PATH / 2 + margin);
  const bushes = Math.round(island.radius * 1.3);
  for (let n = 0, tries = 0; n < bushes && tries < bushes * 8; tries++) {
    const angle = islesHash(island.key, 100 + tries) * Math.PI * 2;
    const reach = island.radius - 1.6 + shoreWobble(island.key)(angle);
    const r =
      reach * Math.sqrt(0.25 + 0.75 * islesHash(island.key, 400 + tries));
    const x = Math.cos(angle) * r;
    const z = Math.sin(angle) * r;
    if (!clear(x, z, 0.5)) continue;
    n++;
    const size = 0.28 + 0.2 * islesHash(island.key, 700 + tries);
    const bush = new IcosahedronGeometry(size, 0);
    bush.scale(1, 0.8, 1);
    dressing.lit.push(
      part(
        bush,
        BUSHES[tries % BUSHES.length]!,
        x,
        ISLES_GROUND + size * 0.6,
        z,
        grey,
      ),
    );
    for (let f = 0; f < 3; f++) {
      const turn = islesHash(island.key, 1000 + tries * 3 + f) * Math.PI * 2;
      const fx = x + Math.cos(turn) * (size + 0.18);
      const fz = z + Math.sin(turn) * (size + 0.18);
      if (!clear(fx, fz, 0.2)) continue;
      // A flower is a flat dot of colour on the grass: two triangles.
      const flower = new PlaneGeometry(0.12, 0.12);
      flower.rotateX(-Math.PI / 2);
      dressing.lit.push(
        part(
          flower,
          FLOWERS[(tries + f) % FLOWERS.length]!,
          fx,
          ISLES_GROUND + 0.04,
          fz,
          grey,
        ),
      );
    }
  }
  // Rocks at the waterline, clear of every deck.
  const decks = [beach.gate, ...beach.landings];
  const rocks = Math.round(island.radius * 0.9);
  for (let n = 0, tries = 0; n < rocks && tries < rocks * 6; tries++) {
    const angle = islesHash(island.key, 2000 + tries) * Math.PI * 2;
    const r = island.radius + 0.15 + shoreWobble(island.key)(angle);
    if (decks.some((deck) => apart(angle, deck) * r < DECK_CLEAR)) continue;
    n++;
    const size = 0.22 + 0.3 * islesHash(island.key, 2400 + tries);
    dressing.lit.push(
      part(
        new IcosahedronGeometry(size, 0),
        tries % 3 ? ISLES_PALETTE.rock : ISLES_PALETTE.rockDeep,
        Math.cos(angle) * r,
        ISLES_BEACH - 0.15 + size * 0.3,
        Math.sin(angle) * r,
        grey,
        angle * 3,
      ),
    );
  }
  return dressing;
}
