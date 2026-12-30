import type { ArchipelagoLayout, IslandBridge } from "../spatial/islands";
import {
  ISLES_GROUND,
  type IslesBeach,
  islesBeaches,
  islesRoads,
} from "./islesPlaces";
import { islesDoor, islesIslandRoads } from "./islesStreets";

/*
 * Walking the World view's roads (owner try 5, item 7): a new agent walks
 * from the University's door to its office's, along the streets, the
 * walks from the doors, the ring, the gate's and landings' paths and the
 * bridges the view draws (islesStreets.ts, islesPlaces.ts `islesRoads`),
 * the shortest way. Pure.
 */

export type IslesWalkPoint = { x: number; z: number };

/** A figure on its way: its path in world metres (with each point's height) and when it sets off and arrives (clock.monotonic()). */
export type IslesWalk = {
  key: string;
  path: readonly (IslesWalkPoint & { y: number })[];
  begin: number;
  end: number;
};

/**
 * Walking pace, in metres a second, and the longest walk: a far place is
 * hurried to, but never faster than the fastest walk, so the bus, at
 * least 2.5 m/s (spatial/busDrive.ts CRUISE_MIN at islesBus.ts's scale),
 * is always clearly the faster (owner try 6, item 14).
 */
const ISLES_WALK_SPEED = 1.2;
const ISLES_WALK_FASTEST = 2;
const ISLES_WALK_MAX_MS = 9000;
/** A bridge's deck top, below the island's ground (islesPlaces.ts DECK_TOP). */
const DECK_TOP = 0.68;

/** A road's end lying on another road within this joins it, in metres. */
const ON_ROAD = 0.05;
/** A loose end (a landing's path, a bridge's end) joins the nearest road within this. */
const LOOSE_REACH = 3;
/** Points closer than this are one node. */
const SAME = 0.01;
/** The grid that finds the road ends near a road, in metres. */
const CELL = 4;

type Segment = readonly [IslesWalkPoint, IslesWalkPoint];

/**
 * Every road drawn, in world metres: the islands' and the bridges; with
 * the walks from the doors (`doors`), which one walks and the bus does not.
 */
export function islesRoadSegments(
  layout: ArchipelagoLayout,
  bridges: readonly IslandBridge[],
  doors: boolean,
  beaches: ReadonlyMap<string, IslesBeach> = islesBeaches(layout, bridges),
): Segment[] {
  const roads: Segment[] = [];
  for (const island of layout.islands) {
    const beach = beaches.get(island.key);
    if (!beach) continue;
    for (const road of islesIslandRoads(island, island.plots, beach))
      if (doors || road.kind !== "walk")
        roads.push([
          { x: island.x + road.ax, z: island.z + road.az },
          { x: island.x + road.bx, z: island.z + road.bz },
        ]);
  }
  for (const road of islesRoads(layout, bridges, () => true))
    roads.push([road.start, road.end]);
  return roads;
}

/** Where `p` falls on `a`–`b`: its share along it and its distance off it. */
function onto(p: IslesWalkPoint, a: IslesWalkPoint, b: IslesWalkPoint) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const length = dx * dx + dz * dz || 1;
  const t = Math.max(
    0,
    Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / length),
  );
  const x = a.x + dx * t;
  const z = a.z + dz * t;
  return { t, x, z, off: Math.hypot(p.x - x, p.z - z) };
}

/** The roads as a graph: their ends, where they cross another's line, and loose ends joined to the nearest road. */
export type IslesWalkGraph = {
  nodes: IslesWalkPoint[];
  next: Map<number, number>[];
};

/** The graph of the roads one walks over `layout` (memoize it per layout). */
export function islesWalkGraph(
  layout: ArchipelagoLayout,
  bridges: readonly IslandBridge[],
): IslesWalkGraph {
  return islesRoadGraph(islesRoadSegments(layout, bridges, true));
}

/** Where two roads' centre lines cross, both strictly between their ends. */
function crossing(a: Segment, b: Segment): IslesWalkPoint | null {
  const r = { x: a[1].x - a[0].x, z: a[1].z - a[0].z };
  const s = { x: b[1].x - b[0].x, z: b[1].z - b[0].z };
  const across = r.x * s.z - r.z * s.x;
  if (Math.abs(across) < 1e-9) return null;
  const qx = b[0].x - a[0].x;
  const qz = b[0].z - a[0].z;
  const t = (qx * s.z - qz * s.x) / across;
  const u = (qx * r.z - qz * r.x) / across;
  if (t <= 0 || t >= 1 || u <= 0 || u >= 1) return null;
  return { x: a[0].x + r.x * t, z: a[0].z + r.z * t };
}

/**
 * The graph of `roads`: cut where another's end lies on one, where two
 * cross (a corner one turns at, owner try 6, item 13) and at each of
 * `stops` lying on one, so each is a node; a loose end joined to the
 * nearest road near it.
 */
export function islesRoadGraph(
  roads: readonly Segment[],
  stops: readonly IslesWalkPoint[] = [],
): IslesWalkGraph {
  const keyOf = (p: IslesWalkPoint) =>
    `${Math.round(p.x / SAME)},${Math.round(p.z / SAME)}`;
  // Grid cells a box covers (a road's, or a point's reach), so each look
  // is at what is near only.
  const cellOf = (v: number) => Math.floor(v / CELL);
  const cells = (a: IslesWalkPoint, b: IslesWalkPoint, reach: number) => {
    const out: string[] = [];
    const x1 = cellOf(Math.max(a.x, b.x) + reach);
    const z1 = cellOf(Math.max(a.z, b.z) + reach);
    for (let cx = cellOf(Math.min(a.x, b.x) - reach); cx <= x1; cx++)
      for (let cz = cellOf(Math.min(a.z, b.z) - reach); cz <= z1; cz++)
        out.push(`${cx},${cz}`);
    return out;
  };
  const filed = <T>(grid: Map<string, T[]>, cell: string, item: T) => {
    const list = grid.get(cell);
    if (list) list.push(item);
    else grid.set(cell, [item]);
  };
  const keys = roads.map(([a, b]) => [keyOf(a), keyOf(b)] as const);
  const count = new Map<string, number>();
  for (const key of keys.flat()) count.set(key, (count.get(key) ?? 0) + 1);
  const roadGrid = new Map<string, number[]>();
  roads.forEach(([a, b], n) => {
    for (const cell of cells(a, b, 0)) filed(roadGrid, cell, n);
  });
  // A loose end joins the nearest point of another road near it.
  const joins: Segment[] = [];
  roads.forEach((road, n) =>
    road.forEach((p, end) => {
      const key = keys[n]![end]!;
      if (count.get(key) !== 1) return;
      let best: { x: number; z: number; off: number } | null = null;
      const seen = new Set<number>();
      for (const cell of cells(p, p, LOOSE_REACH))
        for (const other of roadGrid.get(cell) ?? []) {
          if (seen.has(other)) continue;
          seen.add(other);
          if (keys[other]!.includes(key)) continue;
          const near = onto(p, roads[other]![0], roads[other]![1]);
          if (near.off < LOOSE_REACH && (!best || near.off < best.off))
            best = near;
        }
      if (best && best.off > ON_ROAD) joins.push([p, { x: best.x, z: best.z }]);
    }),
  );
  const all = [...roads, ...joins];
  const nodes: IslesWalkPoint[] = [];
  const index = new Map<string, number>();
  const node = (p: IslesWalkPoint) => {
    const key = keyOf(p);
    let n = index.get(key);
    if (n === undefined) {
      n = nodes.length;
      nodes.push({ x: p.x, z: p.z });
      index.set(key, n);
    }
    return n;
  };
  const next: Map<number, number>[] = [];
  const link = (a: number, b: number) => {
    if (a === b) return;
    const length = Math.hypot(
      nodes[a]!.x - nodes[b]!.x,
      nodes[a]!.z - nodes[b]!.z,
    );
    (next[a] ??= new Map()).set(b, length);
    (next[b] ??= new Map()).set(a, length);
  };
  // Each road, cut where another's end, a crossing or a stop lies on it.
  const ends = new Map<string, IslesWalkPoint[]>();
  for (const p of [...all.flat(), ...stops]) filed(ends, cells(p, p, 0)[0]!, p);
  const allGrid = new Map<string, number[]>();
  all.forEach(([a, b], n) => {
    for (const cell of cells(a, b, 0)) filed(allGrid, cell, n);
  });
  all.forEach((road, n) => {
    const seen = new Set<number>();
    for (const cell of cells(road[0], road[1], 0))
      for (const other of allGrid.get(cell) ?? []) {
        if (other <= n || seen.has(other)) continue;
        seen.add(other);
        const at = crossing(road, all[other]!);
        if (at) filed(ends, cells(at, at, 0)[0]!, at);
      }
  });
  for (const [a, b] of all) {
    const cuts = cells(a, b, ON_ROAD)
      .flatMap((cell) => ends.get(cell) ?? [])
      .map((p) => ({ p, ...onto(p, a, b) }))
      .filter((cut) => cut.off < ON_ROAD && cut.t > 0 && cut.t < 1)
      .sort((x, y) => x.t - y.t)
      .map((cut) => cut.p);
    const run = [a, ...cuts, b].map(node);
    for (let k = 1; k < run.length; k++) link(run[k - 1]!, run[k]!);
  }
  for (let n = 0; n < nodes.length; n++) next[n] ??= new Map();
  return { nodes, next };
}

/**
 * Where one at `p` steps onto the roads: the nearest point on any road,
 * and the road's two ends with how far each is from it.
 */
function entry(graph: IslesWalkGraph, p: IslesWalkPoint) {
  let best: {
    at: IslesWalkPoint;
    off: number;
    ends: [number, number][];
  } | null = null;
  graph.next.forEach((next, a) => {
    for (const b of next.keys()) {
      if (b < a) continue;
      const near = onto(p, graph.nodes[a]!, graph.nodes[b]!);
      if (best && near.off >= best.off) continue;
      const at = { x: near.x, z: near.z };
      const from = (n: number) =>
        Math.hypot(graph.nodes[n]!.x - at.x, graph.nodes[n]!.z - at.z);
      best = {
        at,
        off: near.off,
        ends: [
          [a, from(a)],
          [b, from(b)],
        ],
      };
    }
  });
  // A graph of lone points has no road: step onto the nearest point.
  if (!best)
    graph.nodes.forEach((node, n) => {
      const off = Math.hypot(node.x - p.x, node.z - p.z);
      if (!best || off < best.off)
        best = { at: { x: node.x, z: node.z }, off, ends: [[n, 0]] };
    });
  return best as {
    at: IslesWalkPoint;
    off: number;
    ends: [number, number][];
  } | null;
}

/**
 * @internal Exported for its tests; islesGroundedWalk walks it.
 * The shortest way along the roads from `from` to `to`, both included:
 * onto the nearest point of the road nearest each, so no one cuts across
 * to a far corner; null when no road joins them.
 */
export function islesWalkPath(
  graph: IslesWalkGraph,
  from: IslesWalkPoint,
  to: IslesWalkPoint,
): IslesWalkPoint[] | null {
  const on = entry(graph, from);
  const off = entry(graph, to);
  if (!on || !off) return null;
  const distance = new Map<number, number>(on.ends);
  const back = new Map<number, number>();
  const done = new Set<number>();
  const goal = new Map<number, number>(off.ends);
  let best = Infinity;
  let last = -1;
  for (;;) {
    let at = -1;
    let least = Infinity;
    for (const [n, d] of distance)
      if (!done.has(n) && d < least) {
        least = d;
        at = n;
      }
    if (at < 0 || least >= best) break;
    done.add(at);
    const out = goal.get(at);
    if (out !== undefined && least + out < best) {
      best = least + out;
      last = at;
    }
    for (const [to, length] of graph.next[at]!) {
      const d = least + length;
      if (d < (distance.get(to) ?? Infinity)) {
        distance.set(to, d);
        back.set(to, at);
      }
    }
  }
  if (last < 0) return null;
  const run = [last];
  while (back.has(run[0]!)) run.unshift(back.get(run[0]!)!);
  // Both on one road: straight along it, round no corner.
  const shared =
    on.ends.length === 2 &&
    off.ends.length === 2 &&
    on.ends.every(([n]) => off.ends.some(([m]) => m === n));
  const points = shared
    ? [from, on.at, off.at, to]
    : [from, on.at, ...run.map((n) => graph.nodes[n]!), off.at, to];
  // Without the repeats, where one stands on a road or at its end.
  return points.filter(
    (p, k) =>
      k === 0 ||
      k === points.length - 1 ||
      Math.hypot(p.x - points[k - 1]!.x, p.z - points[k - 1]!.z) > SAME,
  );
}

/**
 * How far one at `from` walks along the roads to each of `targets`, in
 * metres (Infinity where no road joins them): onto the road nearest each,
 * as islesWalkPath walks it.
 */
export function islesWalkDistances(
  graph: IslesWalkGraph,
  from: IslesWalkPoint,
  targets: readonly IslesWalkPoint[],
): number[] {
  const on = entry(graph, from);
  if (!on) return targets.map(() => Number.POSITIVE_INFINITY);
  const offs = targets.map((target) => entry(graph, target));
  // Once the roads' ends beside every target are reached the rest of the
  // roads, other islands' too, can bring none nearer.
  const wanted = new Set(
    offs.flatMap((off) => off?.ends.map(([n]) => n) ?? []),
  );
  const distance = new Map<number, number>(on.ends);
  const done = new Set<number>();
  while (wanted.size) {
    let at = -1;
    let least = Number.POSITIVE_INFINITY;
    for (const [n, d] of distance)
      if (!done.has(n) && d < least) {
        least = d;
        at = n;
      }
    if (at < 0) break;
    done.add(at);
    wanted.delete(at);
    for (const [to, length] of graph.next[at]!)
      if (least + length < (distance.get(to) ?? Number.POSITIVE_INFINITY))
        distance.set(to, least + length);
  }
  return offs.map((off) => {
    if (!off) return Number.POSITIVE_INFINITY;
    // Both on one road: straight along it.
    const shared =
      on.ends.length === 2 &&
      off.ends.length === 2 &&
      on.ends.every(([n]) => off.ends.some(([m]) => m === n));
    const along = shared
      ? Math.hypot(on.at.x - off.at.x, on.at.z - off.at.z)
      : Math.min(
          ...off.ends.map(
            ([n, d]) => (distance.get(n) ?? Number.POSITIVE_INFINITY) + d,
          ),
        );
    return on.off + along + off.off;
  });
}

/**
 * The way along the roads from `from` to `to` (islesWalkPath), each point
 * at its height: an island's ground or a bridge's deck; null with no way.
 */
export function islesGroundedWalk(
  layout: ArchipelagoLayout,
  graph: IslesWalkGraph,
  from: IslesWalkPoint,
  to: IslesWalkPoint,
) {
  const path = islesWalkPath(graph, from, to);
  if (!path) return null;
  const onLand = (p: IslesWalkPoint) =>
    layout.islands.some(
      (island) => Math.hypot(p.x - island.x, p.z - island.z) < island.radius,
    );
  return path.map((p) => ({ ...p, y: onLand(p) ? ISLES_GROUND : DECK_TOP }));
}

/**
 * How long a walk of `metres` takes, in ms: at walking pace, a far one
 * hurried to take at most `most`, though never faster than the fastest.
 */
export const islesWalkMs = (metres: number, most = ISLES_WALK_MAX_MS) =>
  Math.max(
    (metres / ISLES_WALK_FASTEST) * 1000,
    Math.min(most, (metres / ISLES_WALK_SPEED) * 1000),
  );

/**
 * How long one put in the bin takes to walk `metres` to its stop, in ms
 * (owner try 6, X25): at walking pace, so it is seen on the way; while a
 * trip is under way (`elapsed` ms in) and halts at its stop at `halt`
 * seconds, it arrives half a second before, taking at least one.
 */
export function islesBinWalkMs(
  metres: number,
  halt: number | null,
  elapsed: number | null,
) {
  const most =
    halt !== null && elapsed !== null
      ? Math.max(1000, halt * 1000 - elapsed - 500)
      : Number.POSITIVE_INFINITY;
  return islesWalkMs(metres, most);
}

/** The University's door on the home island and a room's own, in world metres. */
export function islesArrivalDoors(layout: ArchipelagoLayout, room: string) {
  const home = layout.islands.find((island) => island.home);
  const university = home?.plots.find((plot) => plot.key === "university");
  const island = layout.islands.find((one) =>
    one.plots.some((plot) => plot.key === room),
  );
  const plot = island?.plots.find((one) => one.key === room);
  if (!home || !university || !island || !plot) return null;
  const at = (x: number, z: number, door: IslesWalkPoint) => ({
    x: x + door.x,
    z: z + door.z,
  });
  return {
    from: at(home.x, home.z, islesDoor(university)),
    to: at(island.x, island.z, islesDoor(plot)),
  };
}

/** A path's length, in metres. */
export function islesWalkLength(path: readonly IslesWalkPoint[]) {
  let length = 0;
  for (let k = 1; k < path.length; k++)
    length += Math.hypot(
      path[k]!.x - path[k - 1]!.x,
      path[k]!.z - path[k - 1]!.z,
    );
  return length;
}

/** Where one is `walked` metres along `path`, facing the way it goes (a spot's `face`), at the height its points give, if any. */
export function islesWalkPose(
  path: readonly (IslesWalkPoint & { y?: number })[],
  walked: number,
): { x: number; y: number; z: number; face: number } {
  let left = Math.max(0, walked);
  for (let k = 1; k < path.length; k++) {
    const a = path[k - 1]!;
    const b = path[k]!;
    const step = Math.hypot(b.x - a.x, b.z - a.z);
    if (step === 0) continue;
    const face = Math.atan2(b.z - a.z, b.x - a.x);
    if (left <= step) {
      const t = left / step;
      const ay = a.y ?? 0;
      return {
        x: a.x + (b.x - a.x) * t,
        y: ay + ((b.y ?? 0) - ay) * t,
        z: a.z + (b.z - a.z) * t,
        face,
      };
    }
    left -= step;
  }
  const end = path.at(-1) ?? { x: 0, z: 0 };
  const before = path.at(-2) ?? end;
  return {
    x: end.x,
    y: end.y ?? 0,
    z: end.z,
    face: Math.atan2(end.z - before.z, end.x - before.x),
  };
}
