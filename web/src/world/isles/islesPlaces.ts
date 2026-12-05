import { RECEPTION_QUEUE_SLOTS } from "../spatial/agentPlaces";
import { houseSize } from "../spatial/islands";

export { houseSize };
import type {
  ArchipelagoLayout,
  IslandBridge,
  IslandLayout,
  IslandPlot,
} from "../spatial/islands";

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

/** A house's walls' height (the prototype's 2.25 at half scale). */
export const HOUSE_HEIGHT = 1.125;
/**
 * A tower: the prototype's apartment block (`buildApartment`, at half
 * scale), three flats a floor this far apart.
 */
export const TOWER_WIDTH = 3.4;
export const TOWER_DEPTH = 2.9;
export const TOWER_STOREY = 1.175;
export const TOWER_UNIT = 1.05;

/** A tower's height to its roof, 0 for a house (the camera aims halfway up). */
export const towerHeight = (plot: Pick<IslandPlot, "kind" | "floors">) =>
  plot.kind === "tower" ? ISLES_FLOOR + plot.floors * TOWER_STOREY : 0;
const DESKS_PER_FLOOR = 3;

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

const shores = new WeakMap<IslandLayout, (angle: number) => number>();

/**
 * The island's shore, as the prototype draws its coastlines
 * (docs/design/world-view/prototype.html, `islR`): a superellipse round its
 * plots, squarish like its towns, with three small harmonics so no two
 * islands are alike. Returns how far the shore stands from `island.radius`
 * at an angle, the same for every layer: the land, the beach, the sea's
 * shallows and the bridges' ends. It stays inside the radius the layout
 * spaces islands by, give or take the harmonics.
 */
export function shoreWobble(island: IslandLayout) {
  const known = shores.get(island);
  if (known) return known;
  // The plots' box: the coast is centred on it, not on the spiral's start.
  let x0 = Infinity;
  let x1 = -Infinity;
  let z0 = Infinity;
  let z1 = -Infinity;
  const plots = island.plots ?? [];
  for (const plot of plots) {
    const half = ((plot.span ?? 1) * 4) / 2;
    x0 = Math.min(x0, plot.x - half);
    x1 = Math.max(x1, plot.x + half);
    z0 = Math.min(z0, plot.z - 2);
    z1 = Math.max(z1, plot.z + 2);
  }
  const empty = !plots.length;
  const cx = empty ? 0 : (x0 + x1) / 2;
  const cz = empty ? 0 : (z0 + z1) / 2;
  const seed = island.key;
  // Squarish for a town, rounder for a small island, as the prototype's
  // (its Pi lab 2.6, its home town 3.4).
  const n =
    2.6 +
    0.6 * Math.min(1, Math.max(0, plots.length - 1) / 8) +
    0.2 * islesHash(seed, 3);
  // The plots' outer corner lies on the superellipse, inside the harmonics.
  const f = 2 ** (1 / n) / (1 - HARMONICS);
  const rx = empty ? island.radius * 0.92 : ((x1 - x0) / 2 + SHORE_MARGIN) * f;
  const rz = empty ? island.radius * 0.92 : ((z1 - z0) / 2 + SHORE_MARGIN) * f;
  const h = [0.022, 0.018, 0.012].map(
    (amount, k) => amount * (0.8 + 0.6 * islesHash(seed, 4 + k)),
  );
  const ph = [5, 6, 7].map((salt) => islesHash(seed, salt) * Math.PI * 2);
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
  const shore = (angle: number) => {
    const turn = angle / (Math.PI * 2);
    const at = (turn - Math.floor(turn)) * TABLE;
    // A turn a hair under zero wraps to exactly one whole turn.
    const k = Math.min(TABLE - 1, Math.floor(at));
    const t = at - k;
    return table[k]! + (table[k + 1]! - table[k]!) * t - island.radius;
  };
  shores.set(island, shore);
  return shore;
}

/** A point on an island, facing `face` radians (0 = +x, counter-clockwise from above). */
export type IslesSpot = { x: number; y: number; z: number; face: number };

/** A point on the beach band at `angle`, facing out to sea. */
function beach(island: IslandLayout, angle: number, inset = 0.55): IslesSpot {
  const shore = shoreWobble(island);
  const r = island.radius + shore(angle) - inset;
  // Facing straight out across the coast, not along the radius: a squarish
  // coast turns its corners faster than a circle.
  const step = 0.01;
  const slope = (shore(angle + step) - shore(angle - step)) / (2 * step);
  return {
    x: Math.cos(angle) * r,
    y: ISLES_BEACH,
    z: Math.sin(angle) * r,
    face: angle - Math.atan2(slope, island.radius + shore(angle)),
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
    const x = plot.x + (unit - 1) * TOWER_UNIT;
    const y = ISLES_FLOOR + floor * TOWER_STOREY;
    return {
      // The prototype's desk a flat, set back from the window.
      seat: { x, y, z: plot.z + 0.125 - 0.39, face: Math.PI / 2 },
      window: {
        x,
        y: y + TOWER_STOREY * 0.5,
        z: plot.z + TOWER_DEPTH / 2 + 0.03,
        face: Math.PI / 2,
      },
    };
  }
  // The prototype's two columns facing the street, a row of two behind the
  // other; the chair 0.39 m behind its desk; the light in the side window.
  const { w, d } = houseSize(plot);
  const rows = Math.max(1, Math.ceil(desks / 2));
  const column = desks === 1 ? 0.5 : desk % 2;
  const row = Math.floor(desk / 2);
  const x = plot.x + (column - 0.5) * (w >= 3 ? 1.4 : 1.2);
  const front = rows === 1 ? 0.175 : d / 2 - 0.8;
  const z = plot.z + front - row * (rows >= 3 ? 0.9 : 1.15);
  const wall = w / 2 + 0.03;
  return {
    seat: { x, y: ISLES_FLOOR, z: z - 0.39, face: Math.PI / 2 },
    window:
      desks === 1
        ? {
            x: plot.x + wall,
            y: ISLES_FLOOR + 0.65,
            z,
            face: 0,
          }
        : {
            x: plot.x + (column ? wall : -wall),
            y: ISLES_FLOOR + 0.65,
            z,
            face: column ? 0 : Math.PI,
          },
  };
}

/**
 * @internal Exported for the place tests.
 *
 * The direction an island's gate faces: toward the island its bridge comes
 * from, or toward +z (the camera's first view) for the home island and an
 * island with no bridge.
 */
export function gateAngle(island: IslandLayout, from: IslandLayout | null) {
  return from ? angleOf(from.x - island.x, from.z - island.z) : Math.PI / 2;
}

/**
 * An island's beach as laid out (world-view design D3, D4): the gate faces
 * the island its bridge comes from; the reception pavilion and its queue
 * stand on one side of it; the lounge's benches take the rest of the beach.
 * Every bridge that lands here from an island farther out keeps its stretch
 * of beach clear, so no deck runs through a bench, a queue or the pavilion.
 */
export type IslesBeach = {
  island: IslandLayout;
  /** The gate's angle (gateAngle). */
  gate: number;
  /** The reception's side of the gate: 1 counter-clockwise, -1 clockwise. */
  side: 1 | -1;
  /** The pavilion's angle. */
  pavilion: number;
  /** Each queue slot's angle, nearest the pavilion first. */
  queue: number[];
  /** Each bench's angle, in the order the lounge fills them. */
  benches: number[];
  /** Where bridges and the harbour land, besides the gate. */
  landings: readonly number[];
};

/** Half a bridge's widest deck (three lanes and rails), in metres. */
const LANDING_HALF = 1.4;
/** Clear beach between a landing's deck and a figure or the pavilion. */
const LANDING_CLEAR = 0.5;
/** The pavilion's half length along the beach. */
const PAVILION_HALF = 0.85;
/** Queue slots this far apart, starting this far past the pavilion. */
const QUEUE_STEP = 0.55;
const QUEUE_AFTER = 0.35;
/** A queuing figure's half width. */
const FIGURE_HALF = 0.25;
/**
 * The lounge: tables with a bench of three seats on each side, this far
 * apart along the beach, this long, the table this far inside the shore
 * and each bench this far from it.
 */
const BENCH_SEATS = 3;
const TABLE_SEATS = 2 * BENCH_SEATS;
const BENCH_GAP = 2.2;
const BENCH_HALF = 0.8;
const TABLE_INSET = 0.6;
const BENCH_FROM_TABLE = 0.4;
/** How far along the beach a search moves at a time, in metres. */
const SEARCH_STEP = 0.1;

/** How far point (x, z) is from the deck running out along `angle`. */
function fromDeck(x: number, z: number, angle: number) {
  const along = x * Math.cos(angle) + z * Math.sin(angle);
  return along > 0
    ? Math.abs(x * Math.sin(angle) - z * Math.cos(angle))
    : Math.hypot(x, z);
}

/** An island's beach, clear of its gate's deck and the bridges landing at `landings`. */
function islesBeach(
  island: IslandLayout,
  gate: number,
  landings: readonly number[],
): IslesBeach {
  // Metres along the beach to angles by its nearest stretch of coast, so
  // spots set metres apart stay at least that far apart all round it.
  const shore = shoreWobble(island);
  let r = island.radius;
  for (let k = 0; k < 72; k++)
    r = Math.min(r, island.radius + shore((k / 72) * Math.PI * 2) - 0.55);
  const decks = [gate, ...landings];
  // A spot `half` metres wide clears every deck by LANDING_CLEAR.
  const clear = (angle: number, half: number) => {
    const { x, z } = beach(island, angle);
    return decks.every(
      (deck) => fromDeck(x, z, deck) >= LANDING_HALF + LANDING_CLEAR + half,
    );
  };
  const at = (side: number, m: number) => gate + (side * m) / r;
  const half = Math.PI * r;
  // The first clear stretch from the gate, on `side`, for a spot `size` wide.
  const firstClear = (side: number, from: number, size: number) => {
    let m = from;
    while (m < half && !clear(at(side, m), size)) m += SEARCH_STEP;
    return m;
  };
  // The pavilion's side: counter-clockwise unless a landing crowds it.
  const near = (side: number) => firstClear(side, PAVILION_HALF, PAVILION_HALF);
  const side: 1 | -1 = near(1) <= near(-1) + 1 ? 1 : -1;
  const pavilion = near(side);
  const queue: number[] = [];
  let m = pavilion + PAVILION_HALF + QUEUE_AFTER;
  for (let slot = 0; slot < RECEPTION_QUEUE_SLOTS && m < half; slot++) {
    m = firstClear(side, m, FIGURE_HALF);
    queue.push(at(side, m));
    m += QUEUE_STEP;
  }
  const taken = [
    { at: beach(island, at(side, pavilion)), half: PAVILION_HALF },
    ...queue.map((angle) => ({ at: beach(island, angle), half: FIGURE_HALF })),
  ];
  const benches: { angle: number; x: number; z: number }[] = [];
  // Opposite the gate first, then alternating either side: clear of every
  // deck, the pavilion, the queue and the benches already placed.
  for (let step = 0; step * BENCH_GAP <= half; step++)
    for (const way of step ? [1, -1] : [1]) {
      const angle = gate + Math.PI + (way * step * BENCH_GAP) / r;
      const { x, z } = beach(island, angle, TABLE_INSET);
      if (
        clear(angle, BENCH_HALF) &&
        taken.every(
          (spot) =>
            Math.hypot(spot.at.x - x, spot.at.z - z) >=
            spot.half + BENCH_HALF + LANDING_CLEAR,
        ) &&
        benches.every(
          (other) => Math.hypot(other.x - x, other.z - z) >= BENCH_GAP,
        )
      )
        benches.push({ angle, x, z });
    }
  return {
    island,
    gate,
    side,
    pavilion: at(side, pavilion),
    queue,
    benches: benches.map(({ angle }) => angle),
    landings,
  };
}

/**
 * Every island's beach: its gate from the unfiltered bridge tree
 * (spatial/islands.ts islandBridges), so the Hosts filter never turns a
 * gate or moves a reception, queue or bench (design D3), and every bridge
 * landing on it from farther out kept clear.
 */
export function islesBeaches(
  layout: ArchipelagoLayout,
  bridges: readonly IslandBridge[],
): Map<string, IslesBeach> {
  const byKey = new Map(layout.islands.map((island) => [island.key, island]));
  const fromOf = new Map(bridges.map(({ island, from }) => [island, from]));
  const landings = new Map<string, number[]>();
  for (const { island, from } of bridges) {
    const outer = byKey.get(island);
    const inner = byKey.get(from);
    if (!outer || !inner) continue;
    const list = landings.get(from) ?? [];
    list.push(angleOf(outer.x - inner.x, outer.z - inner.z));
    landings.set(from, list);
  }
  return new Map(
    layout.islands.map((island) => [
      island.key,
      islesBeach(
        island,
        gateAngle(island, byKey.get(fromOf.get(island.key) ?? "") ?? null),
        [
          ...(landings.get(island.key) ?? []),
          ...(island.home ? [ISLES_HARBOUR_ANGLE] : []),
        ],
      ),
    ]),
  );
}

/**
 * The harbour quay's angle from the home island's centre (islesHarbour.ts):
 * on the gate's clockwise side, halfway between two first-ring bridge
 * directions. The home beach keeps it clear, as a bridge's landing.
 */
export const ISLES_HARBOUR_ANGLE = (3 * Math.PI) / 8;

/** Where the gate stands on the beach. */
export function gateSpot(beachOf: IslesBeach): IslesSpot {
  return beach(beachOf.island, beachOf.gate);
}

/** The reception pavilion on the beach, beside the gate. */
export function receptionSpot(beachOf: IslesBeach): IslesSpot {
  return beach(beachOf.island, beachOf.pavilion);
}

/** Queue position `slot` on the beach past the pavilion. */
export function queueSpot(beachOf: IslesBeach, slot: number): IslesSpot {
  const angle =
    beachOf.queue[Math.min(slot, beachOf.queue.length - 1)] ?? beachOf.gate;
  const spot = beach(beachOf.island, angle);
  // Queuing agents face along the line, toward the pavilion.
  return { ...spot, face: spot.face - (beachOf.side * Math.PI) / 2 };
}

/** How many tables the lounge's spots need, of those the beach holds. */
export function benchCount(beachOf: IslesBeach, spots: number) {
  return Math.min(Math.ceil(spots / TABLE_SEATS), beachOf.benches.length);
}

/** Table `n`'s centre, facing out to sea. */
export function benchSpot(beachOf: IslesBeach, n: number) {
  return beach(
    beachOf.island,
    beachOf.benches[n % Math.max(1, beachOf.benches.length)] ??
      beachOf.gate + Math.PI,
    TABLE_INSET,
  );
}

/** Where table `n`'s two benches stand: inland, then seaward. */
export function tableBenches(table: IslesSpot): [IslesSpot, IslesSpot] {
  const out = { x: Math.cos(table.face), z: Math.sin(table.face) };
  return [
    {
      ...table,
      x: table.x - out.x * BENCH_FROM_TABLE,
      z: table.z - out.z * BENCH_FROM_TABLE,
    },
    {
      ...table,
      x: table.x + out.x * BENCH_FROM_TABLE,
      z: table.z + out.z * BENCH_FROM_TABLE,
      face: table.face + Math.PI,
    },
  ];
}

/**
 * Lounge spot `k`'s seat: at table k ÷ 6, the inland bench's three seats
 * (facing out to sea) first, then the seaward bench's (facing inland).
 */
export function loungeSpot(beachOf: IslesBeach, spot: number): IslesSpot {
  const table = benchSpot(beachOf, Math.floor(spot / TABLE_SEATS));
  const seat = spot % TABLE_SEATS;
  const bench = tableBenches(table)[seat < BENCH_SEATS ? 0 : 1];
  const along = ((seat % BENCH_SEATS) - 1) * 0.5;
  const tangent = table.face + Math.PI / 2;
  return {
    x: bench.x + Math.cos(tangent) * along,
    y: bench.y,
    z: bench.z + Math.sin(tangent) * along,
    face: bench.face,
  };
}

/**
 * A bridge's two ends, on each island's beach facing the other. A hidden
 * island's end is its centre, so a road through it stays one road.
 */
function bridgeEnds(
  from: IslandLayout,
  to: IslandLayout,
  hidden: { from: boolean; to: boolean },
) {
  const out = angleOf(to.x - from.x, to.z - from.z);
  const back = out + Math.PI;
  const start = hidden.from ? { x: 0, z: 0 } : beach(from, out, 0.7);
  const end = hidden.to ? { x: 0, z: 0 } : beach(to, back, 0.7);
  return {
    start: { x: from.x + start.x, z: from.z + start.z },
    end: { x: to.x + end.x, z: to.z + end.z },
  };
}

/** A road as drawn: a bridge, its ends, and whether it is a causeway. */
export type IslesRoad<B extends IslandBridge> = {
  bridge: B;
  start: { x: number; z: number };
  end: { x: number; z: number };
  /**
   * The bridge of an island the Hosts filter hides, drawn faint because a
   * shown island's road home runs through it.
   */
  causeway: boolean;
};

/**
 * The roads drawn for the islands `shown` (world-view design D3, D4): each
 * shown island's bridge, and a causeway for each hidden island on a shown
 * island's road home, so every shown island's road still reaches home
 * along the same tree. A hidden island's other bridges are not drawn.
 */
export function islesRoads<B extends IslandBridge>(
  layout: ArchipelagoLayout,
  bridges: readonly B[],
  shown: (island: IslandLayout) => boolean,
): IslesRoad<B>[] {
  const byKey = new Map(layout.islands.map((island) => [island.key, island]));
  const bridgeOf = new Map(bridges.map((bridge) => [bridge.island, bridge]));
  const onRoad = new Set<string>();
  for (const island of layout.islands) {
    if (!shown(island)) continue;
    let at = bridgeOf.get(island.key);
    for (let n = 0; at && n <= layout.islands.length; n++) {
      onRoad.add(at.island);
      at = bridgeOf.get(at.from);
    }
  }
  return bridges.flatMap((bridge) => {
    const from = byKey.get(bridge.from);
    const to = byKey.get(bridge.island);
    if (!from || !to || !onRoad.has(bridge.island)) return [];
    return [
      {
        bridge,
        ...bridgeEnds(from, to, { from: !shown(from), to: !shown(to) }),
        causeway: !shown(to),
      },
    ];
  });
}
