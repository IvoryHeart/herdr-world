import { type BufferGeometry, IcosahedronGeometry } from "three";
import {
  ISLES_HOME_STREETS,
  type IslandLayout,
  type IslandPlot,
  plotRect,
} from "../spatial/islands";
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

/** A street's width: on the edges of the plot cells, between their pads. */
const STREET = 0.6;
const PATH = 0.8;
/** The prototype's cobbles (`cobbleTex`): pale stone, light by day and by lamplight. */
const STREET_COLOUR = "#e2d9c9";
/** Half a deck's width plus clearance, for rocks at the waterline. */
const DECK_CLEAR = 2;
const BUSHES = ["#6f9a55", "#7fae5f", "#5e8a4a"];
/** Small blooms beside a bush, soft so they read as flowers, not confetti. */
const FLOWERS = ["#e9a9bf", "#f0d57e", "#f6f0e2"];
/** The prototype's small light stones at the waterline. */
const STONES = [0xd6cdbb, 0xc4b9a5, 0xe4ddcf];

type Rect = { x0: number; x1: number; z0: number; z1: number };
type Segment = { ax: number; az: number; bx: number; bz: number };

/** The rectangle the plots' cells cover, streets included, or null with none. */
function paving(plots: readonly IslandPlot[]): Rect | null {
  if (!plots.length) return null;
  const rects = plots.map(plotRect);
  return {
    x0: Math.min(...rects.map((rect) => rect.x0)),
    x1: Math.max(...rects.map((rect) => rect.x1)),
    z0: Math.min(...rects.map((rect) => rect.z0)),
    z1: Math.max(...rects.map((rect) => rect.z1)),
  };
}

/** `[from, to]` spans joined where they touch or overlap. */
function joined(spans: [number, number][]) {
  const out: [number, number][] = [];
  for (const [from, to] of [...spans].sort((a, b) => a[0] - b[0])) {
    const last = out.at(-1);
    if (last && from <= last[1] + 1e-6) last[1] = Math.max(last[1], to);
    else out.push([from, to]);
  }
  return out;
}

/**
 * The streets: the edges of every plot's cells, joined into runs, so the
 * town reads as blocks with grass round each pad, as the prototype's grid
 * does. A plot that covers two cells has no street through it.
 */
function streets(plots: readonly IslandPlot[], grey: boolean) {
  const across = new Map<number, [number, number][]>();
  const along = new Map<number, [number, number][]>();
  const add = (
    lines: Map<number, [number, number][]>,
    at: number,
    span: [number, number],
  ) => {
    const key = Math.round(at * 100) / 100;
    lines.set(key, [...(lines.get(key) ?? []), span]);
  };
  for (const plot of plots) {
    const { x0, x1, z0, z1 } = plotRect(plot);
    for (const z of [z0, z1]) add(across, z, [x0, x1]);
    for (const x of [x0, x1]) add(along, x, [z0, z1]);
  }
  const out: BufferGeometry[] = [];
  for (const [z, spans] of across)
    for (const [from, to] of joined(spans))
      out.push(
        part(
          box(to - from + STREET, 0.05, STREET),
          STREET_COLOUR,
          (from + to) / 2,
          ISLES_GROUND + 0.025,
          z,
          grey,
        ),
      );
  for (const [x, spans] of along)
    for (const [from, to] of joined(spans))
      out.push(
        part(
          box(STREET, 0.05, to - from),
          STREET_COLOUR,
          x,
          ISLES_GROUND + 0.025,
          (from + to) / 2,
          grey,
        ),
      );
  return out;
}

/** A street from (ax, az) to (bx, bz), `width` wide. */
function street(
  [ax, az, bx, bz, width]: readonly [number, number, number, number, number],
  grey: boolean,
) {
  const length = Math.hypot(bx - ax, bz - az);
  return part(
    box(width, 0.05, length + width),
    STREET_COLOUR,
    (ax + bx) / 2,
    ISLES_GROUND + 0.025,
    (az + bz) / 2,
    grey,
    Math.atan2(bx - ax, bz - az),
  );
}

/**
 * The home town's streets (ISLES_HOME_STREETS, the prototype's avenue and
 * lane), and a footpath from each room's door to the street in front of it.
 */
function homeStreets(plots: readonly IslandPlot[], grey: boolean) {
  const out = ISLES_HOME_STREETS.map((line) => street(line, grey));
  for (const plot of plots) {
    if (plot.kind === "civic") continue;
    const front = plot.z + 1.4;
    const to = ISLES_HOME_STREETS.filter(
      ([ax, az, bx, bz]) =>
        az === bz &&
        az > front &&
        Math.min(ax, bx) <= plot.x &&
        Math.max(ax, bx) >= plot.x,
    ).sort((a, b) => a[1] - b[1])[0];
    out.push(
      street([plot.x, front, plot.x, to?.[1] ?? plot.z + 2.6, 0.5], grey),
    );
  }
  return out;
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
  const r = island.radius - 1.2 + shoreWobble(island)(angle) - inset;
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
  dressing.lit.push(
    ...(island.home ? homeStreets(plots, grey) : streets(plots, grey)),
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
        STREET_COLOUR,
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
    const reach = island.radius - 1.6 + shoreWobble(island)(angle);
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
    // Every other bush has a pair of small blooms at its foot.
    for (let f = 0; f < (tries % 2 ? 0 : 2); f++) {
      const turn = islesHash(island.key, 1000 + tries * 3 + f) * Math.PI * 2;
      const fx = x + Math.cos(turn) * (size + 0.08);
      const fz = z + Math.sin(turn) * (size + 0.08);
      if (!clear(fx, fz, 0.2)) continue;
      dressing.lit.push(
        part(
          new IcosahedronGeometry(0.055, 0),
          FLOWERS[tries % FLOWERS.length]!,
          fx,
          ISLES_GROUND + 0.07,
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
    const r = island.radius + 0.15 + shoreWobble(island)(angle);
    if (decks.some((deck) => apart(angle, deck) * r < DECK_CLEAR)) continue;
    n++;
    const size = 0.12 + 0.16 * islesHash(island.key, 2400 + tries);
    const stone = new IcosahedronGeometry(size, 0);
    stone.scale(1, 0.6, 1);
    dressing.lit.push(
      part(
        stone,
        STONES[tries % STONES.length]!,
        Math.cos(angle) * r,
        ISLES_BEACH - 0.08 + size * 0.3,
        Math.sin(angle) * r,
        grey,
        angle * 3,
      ),
    );
  }
  return dressing;
}
