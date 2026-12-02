import type { IslandLayout, IslandPlot } from "../spatial/islands";

/**
 * Where things stand on an island, in metres from its centre (world-view
 * design D3, D4, D8): desks in houses and tower floors, their windows, the
 * reception pavilion by the bridge gate with its queue, the lounge's beach
 * benches, and each bridge's ends. Pure, so tests read the same positions
 * the stage draws; no three.js here.
 *
 * The beach is a band about a metre wide inside the shore. The reception,
 * its queue and the lounge stand on it, so they never collide with a plot.
 */

/** The grass top's height above the sea. */
export const ISLES_GROUND = 0.9;
/** The beach's top. */
export const ISLES_BEACH = 0.5;
/** A plot's pad top, where house floors stand. */
export const ISLES_FLOOR = ISLES_GROUND + 0.14;

/** A house's walls: square, this wide, this high. */
export const HOUSE_WIDTH = 2.8;
export const HOUSE_HEIGHT = 1.35;
/** A tower's footprint and storey height. */
export const TOWER_WIDTH = 2.5;
export const TOWER_STOREY = 1.1;
const DESKS_PER_FLOOR = 3;

/** A small deterministic hash of a string, 0–1. */
function islesHash(text: string, salt = 0) {
  let h = 2166136261 ^ salt;
  for (let i = 0; i < text.length; i++)
    h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return ((h >>> 0) % 100000) / 100000;
}

/** A gentle wobble of an island's shore by angle, the same for every layer. */
export function shoreWobble(seed: string) {
  const a = islesHash(seed, 1) * Math.PI * 2;
  const b = islesHash(seed, 2) * Math.PI * 2;
  return (angle: number) =>
    0.35 * Math.sin(3 * angle + a) + 0.25 * Math.sin(5 * angle + b);
}

/** A point on an island, facing `face` radians (0 = +x, counter-clockwise from above). */
export type IslesSpot = { x: number; y: number; z: number; face: number };

/** A point on the beach band at `angle`, facing out to sea. */
function beach(island: IslandLayout, angle: number, inset = 0.55): IslesSpot {
  const r = island.radius + shoreWobble(island.key)(angle) - inset;
  return {
    x: Math.cos(angle) * r,
    y: ISLES_BEACH,
    z: Math.sin(angle) * r,
    face: angle,
  };
}

/** The angle a point on an island faces from its centre. */
const angleOf = (x: number, z: number) => Math.atan2(z, x);

/**
 * A desk's place in its plot: where its agent sits (facing the street, +z),
 * and where its window is lit on the wall nearest it.
 */
export function deskSpot(
  plot: IslandPlot,
  desk: number,
  desks: number,
): { seat: IslesSpot; window: IslesSpot } {
  if (plot.kind === "tower") {
    const floor = Math.floor(desk / DESKS_PER_FLOOR);
    const unit = desk % DESKS_PER_FLOOR;
    const x = plot.x + (unit - 1) * 0.75;
    const y = ISLES_FLOOR + floor * TOWER_STOREY;
    return {
      seat: { x, y, z: plot.z + 0.1, face: Math.PI / 2 },
      window: {
        x,
        y: y + TOWER_STOREY * 0.5,
        z: plot.z + TOWER_WIDTH / 2 + 0.03,
        face: Math.PI / 2,
      },
    };
  }
  const column = desks === 1 ? 0.5 : desk % 2;
  const row = Math.floor(desk / 2);
  const x = plot.x + (column - 0.5) * 1.25;
  const z = plot.z + 0.75 - row * 0.75;
  const wall = HOUSE_WIDTH / 2 + 0.03;
  return {
    seat: { x, y: ISLES_FLOOR, z: z - 0.2, face: Math.PI / 2 },
    window:
      desks === 1
        ? {
            x,
            y: ISLES_FLOOR + 0.8,
            z: plot.z + wall,
            face: Math.PI / 2,
          }
        : {
            x: plot.x + (column ? wall : -wall),
            y: ISLES_FLOOR + 0.8,
            z,
            face: column ? 0 : Math.PI,
          },
  };
}

/**
 * The direction an island's gate faces: toward the island its bridge comes
 * from, or toward +z (the camera's first view) for the home island and an
 * island with no bridge.
 */
export function gateAngle(island: IslandLayout, from: IslandLayout | null) {
  return from ? angleOf(from.x - island.x, from.z - island.z) : Math.PI / 2;
}

/** The reception pavilion on the beach, beside the gate. */
export function receptionSpot(island: IslandLayout, gate: number): IslesSpot {
  return beach(island, gate + 1.7 / island.radius);
}

/** Queue positions, one per slot, along the beach past the pavilion. */
export function queueSpot(
  island: IslandLayout,
  gate: number,
  slot: number,
): IslesSpot {
  const spot = beach(island, gate + (2.7 + slot * 0.55) / island.radius);
  // Queuing agents face along the line, toward the pavilion.
  return { ...spot, face: spot.face - Math.PI / 2 };
}

/** The lounge: benches of three seats around the rest of the beach. */
const BENCH_SEATS = 3;
const BENCH_GAP = 2.2;
/** Arc kept clear for the gate, pavilion and queue. */
const RECEPTION_ARC = 9.5;

/** How many benches fit an island's beach, and how many its spots need. */
export function benchCount(island: IslandLayout, spots: number) {
  const arc = 2 * Math.PI * (island.radius - 0.55) - RECEPTION_ARC - BENCH_GAP;
  return Math.min(
    Math.ceil(spots / BENCH_SEATS),
    Math.max(0, Math.floor(arc / BENCH_GAP)),
  );
}

/** Bench `n`'s centre: opposite the gate, then alternating either side. */
export function benchSpot(island: IslandLayout, gate: number, n: number) {
  const side = n % 2 ? -1 : 1;
  const step = Math.ceil(n / 2);
  return beach(
    island,
    gate + Math.PI + (side * step * BENCH_GAP) / island.radius,
  );
}

/** Lounge spot `k`'s seat: on bench k ÷ 3, facing out to sea. */
export function loungeSpot(
  island: IslandLayout,
  gate: number,
  spot: number,
): IslesSpot {
  const bench = benchSpot(island, gate, Math.floor(spot / BENCH_SEATS));
  const along = ((spot % BENCH_SEATS) - 1) * 0.5;
  const tangent = bench.face + Math.PI / 2;
  return {
    x: bench.x + Math.cos(tangent) * along,
    y: bench.y,
    z: bench.z + Math.sin(tangent) * along,
    face: bench.face,
  };
}

/** A bridge's two ends, on each island's beach facing the other. */
export function bridgeEnds(from: IslandLayout, to: IslandLayout) {
  const out = angleOf(to.x - from.x, to.z - from.z);
  const back = out + Math.PI;
  const start = beach(from, out, 0.7);
  const end = beach(to, back, 0.7);
  return {
    start: { x: from.x + start.x, z: from.z + start.z },
    end: { x: to.x + end.x, z: to.z + end.z },
  };
}
