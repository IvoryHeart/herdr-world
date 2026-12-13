/**
 * The bin bus in the World view (world-view design D9, task 5.3): its
 * roads, its stops and where those waiting stand. Pure: a function of the
 * published layout and the bridge tree, so two browsers at one revision
 * draw the same route. The drive itself is the shared timeline
 * (spatial/busDrive.ts) fitted into World's published trip, as Town's is.
 *
 * - **Roads.** Each island has a ring road inside its beach, round its
 *   plots and its lounge, and each bridge joins the rings of the two
 *   islands it links, from beach to beach. The bus never crosses a plot.
 * - **Stops.** Every island's stop is on its ring at its gate: the bus
 *   halts where the island's road home leaves it. Those waiting stand just
 *   outside the ring, on the far side of the gate from the reception, in a
 *   short line; the rest are in its "+N".
 * - **The terminus** is the Bus depot's bay beside Apartments on the home
 *   island (owner try 6, item 7, X27): the bus drives the avenue from the
 *   ring, down the street on the depot's far side and along its front to
 *   its door. Its riders step off there and walk into Apartments
 *   (useIslesBus.ts). There is one bus, so another
 *   island's riders ride it home to the same depot.
 *
 * The timeline counts in Town's world pixels (its corner radius and speeds
 * are in them), so the route is handed to it scaled by ISLES_BUS_SCALE.
 */

import type { BinEntry } from "../../../../shared/bin";
import { binAgentKeys } from "../bin/binAgents";
import type { TownRoadGraph } from "../spatial/busDrive";
import {
  type ArchipelagoLayout,
  type IslandBridge,
  type IslandLayout,
  ISLES_BUS_DEPOT,
  ISLES_BUS_DEPOT_YARD,
  ISLES_HOME_STREETS,
} from "../spatial/islands";
import { type IslesBeach, islesRoads, shoreWobble } from "./islesPlaces";

type Point = { x: number; z: number };

/** The timeline's units (Town's world pixels) to a metre. */
const ISLES_BUS_SCALE = 16;
/** The ring road: this far inside the island's shore, following its coast. */
const RING_INSET = 2.2;
/** At least a node every sixteenth of a turn, so the ring follows the coast. */
const RING_STEP = Math.PI / 16;
/** Those waiting stand this far outside the ring, this far apart. */
const WAIT_OUT = 0.6;
const WAIT_FIRST = 0.55;
const WAIT_STEP = 0.45;
/** At most this many stand at a stop; the rest are in its "+N". */
export const ISLES_STOP_SHOWN = 4;
/** Angles closer than this are one node. */
const SAME = 1e-6;
/**
 * The bus parks along the Bus depot's front, at its door (islesCivicArt.ts
 * busDepot), island-relative; it comes off the avenue (the widest street,
 * spatial/islands.ts) down the depot's yard, clear of its walls.
 */
const DEPOT_BAY = { x: ISLES_BUS_DEPOT.x, z: ISLES_BUS_DEPOT_YARD.z };
const DEPOT_SIDE_X = ISLES_BUS_DEPOT_YARD.x;
const AVENUE_Z = ISLES_HOME_STREETS.reduce((wide, street) =>
  street[4] > wide[4] ? street : wide,
)[1];
/** Parked, the bus faces the way it came in along the depot's front. */
export const ISLES_BUS_PARKED_HEADING = Math.atan2(1, 0);

export type IslesBusStop = {
  /** Its island's key. */
  key: string;
  island: IslandLayout;
  /** Where the bus halts, in world metres. */
  halt: Point;
  /** Its gate's angle, and the side the line of those waiting runs. */
  angle: number;
  side: 1 | -1;
};

export type IslesBusRoute = {
  /** The roads, in the timeline's units (metres × ISLES_BUS_SCALE). */
  graph: TownRoadGraph;
  /** Where the bus parks, in world metres; null without a home island. */
  terminus: Point | null;
  stops: ReadonlyMap<string, IslesBusStop>;
};

const ringRadius = (island: IslandLayout, angle: number) =>
  island.radius + shoreWobble(island)(angle) - RING_INSET;

/** A point on an island's ring road, in world metres (islesStreets.ts draws the ring). */
export const islesRingPoint = (island: IslandLayout, angle: number): Point => ({
  x: island.x + Math.cos(angle) * ringRadius(island, angle),
  z: island.z + Math.sin(angle) * ringRadius(island, angle),
});

const norm = (angle: number) =>
  ((angle % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);

/** Metres to the timeline's units, and back. */
export const toBus = (point: Point) => ({
  x: point.x * ISLES_BUS_SCALE,
  y: point.z * ISLES_BUS_SCALE,
});
export const fromBus = (point: { x: number; y: number }): Point => ({
  x: point.x / ISLES_BUS_SCALE,
  z: point.y / ISLES_BUS_SCALE,
});

/** The bus's roads and stops over `layout`, every island's (D3: the filter never moves them). */
export function islesBusRoute(
  layout: ArchipelagoLayout,
  bridges: readonly IslandBridge[],
  beaches: ReadonlyMap<string, IslesBeach>,
): IslesBusRoute {
  const byKey = new Map(layout.islands.map((island) => [island.key, island]));
  const home = layout.islands.find((island) => island.home) ?? null;
  // Where the avenue meets the home ring on the depot's side: the bus's
  // way in to the depot.
  const laneAngle = home ? ringMeets(home, AVENUE_Z, ISLES_BUS_DEPOT.x) : null;
  // Every angle each ring needs a node at: its gate, each bridge's landing
  // and the lane.
  const angles = new Map<string, number[]>();
  const need = (key: string, angle: number) => {
    const list = angles.get(key) ?? [];
    list.push(norm(angle));
    angles.set(key, list);
  };
  for (const [key, beach] of beaches) need(key, beach.gate);
  if (home && laneAngle !== null) need(home.key, laneAngle);
  const roads = islesRoads(layout, bridges, () => true).flatMap((road) => {
    const inner = byKey.get(road.bridge.from);
    const outer = byKey.get(road.bridge.island);
    if (!inner || !outer) return [];
    const a = Math.atan2(road.start.z - inner.z, road.start.x - inner.x);
    const b = Math.atan2(road.end.z - outer.z, road.end.x - outer.x);
    need(inner.key, a);
    need(outer.key, b);
    return [{ inner, outer, a, b, start: road.start, end: road.end }];
  });

  const nodes: { x: number; y: number }[] = [];
  const next: number[][] = [];
  const index = new Map<string, number>();
  const node = (point: Point) => {
    const at = toBus(point);
    const key = `${at.x},${at.y}`;
    let n = index.get(key);
    if (n === undefined) {
      n = nodes.length;
      nodes.push(at);
      next.push([]);
      index.set(key, n);
    }
    return n;
  };
  /** A road from `a` to `b`, one way. */
  const to = (a: number, b: number) => {
    if (a !== b && !next[a]!.includes(b)) next[a]!.push(b);
  };
  const join = (a: number, b: number) => {
    to(a, b);
    to(b, a);
  };
  /** Each ring's node at each angle it was given. */
  const ringNode = new Map<string, Map<number, number>>();
  const onRing = (island: IslandLayout, angle: number) => {
    const ring = ringNode.get(island.key)!;
    const wanted = norm(angle);
    for (const [at, n] of ring) if (Math.abs(at - wanted) < SAME) return n;
    throw new Error("isles bus: no ring node at a needed angle");
  };
  for (const island of layout.islands) {
    const list = [...(angles.get(island.key) ?? [])];
    for (let k = 0; k * RING_STEP < 2 * Math.PI - SAME; k++)
      list.push(k * RING_STEP);
    list.sort((a, b) => a - b);
    const unique = list.filter(
      (angle, n) => n === 0 || angle - list[n - 1]! >= SAME,
    );
    if (unique.length > 1 && 2 * Math.PI - unique.at(-1)! + unique[0]! < SAME)
      unique.pop();
    const ring = new Map<number, number>();
    const ids = unique.map((angle) => {
      const n = node(islesRingPoint(island, angle));
      ring.set(angle, n);
      return n;
    });
    ringNode.set(island.key, ring);
    // The home island's ring is one way, so a trip drives it once round
    // from the terminus, by every stop it halts at, and home: Town's bus
    // drives its streets, and a stop by the terminus is no hop (port-61).
    const link = island === home ? to : join;
    ids.forEach((n, k) => link(n, ids[(k + 1) % ids.length]!));
  }
  // Each bridge: from its landing on one ring, across, to the other ring.
  for (const road of roads) {
    const start = node(road.start);
    const end = node(road.end);
    join(onRing(road.inner, road.a), start);
    join(start, end);
    join(end, onRing(road.outer, road.b));
  }
  // Off the ring along the avenue, down the depot's side and into its bay.
  let terminus: Point | null = null;
  if (home && laneAngle !== null) {
    const at = (p: { x: number; z: number }) => ({
      x: home.x + p.x,
      z: home.z + p.z,
    });
    const corner = node(at({ x: DEPOT_SIDE_X, z: AVENUE_Z }));
    const side = node(at({ x: DEPOT_SIDE_X, z: DEPOT_BAY.z }));
    const bay = node(at(DEPOT_BAY));
    join(onRing(home, laneAngle), corner);
    join(corner, side);
    join(side, bay);
    terminus = fromBus(nodes[bay]!);
  }
  const stops = new Map<string, IslesBusStop>();
  for (const island of layout.islands) {
    const beach = beaches.get(island.key);
    if (!beach) continue;
    stops.set(island.key, {
      key: island.key,
      island,
      // The ring node itself, so the timeline finds it exactly.
      halt: fromBus(nodes[onRing(island, beach.gate)]!),
      angle: beach.gate,
      // The far side of the gate from the reception.
      side: beach.side === 1 ? -1 : 1,
    });
  }
  return {
    graph: { nodes, next },
    terminus,
    stops,
  };
}

/**
 * The angle at which `island`'s ring crosses the line z = `z`
 * (island-relative) on the west when `side` is negative, else on the east.
 */
function ringMeets(island: IslandLayout, z: number, side: number) {
  const zAt = (angle: number) => Math.sin(angle) * ringRadius(island, angle);
  // From the ring's top (+z) round that side to its bottom, z falls.
  let low = Math.PI / 2;
  let high = side < 0 ? (3 * Math.PI) / 2 : -Math.PI / 2;
  for (let k = 0; k < 50; k++) {
    const mid = (low + high) / 2;
    if (zAt(mid) > z) low = mid;
    else high = mid;
  }
  return norm((low + high) / 2);
}

/** Where the `slot`th of those waiting at `stop` stands, in world metres. */
export function islesStopSpot(stop: IslesBusStop, slot: number) {
  const { island } = stop;
  const along =
    stop.side * (WAIT_FIRST + Math.min(slot, ISLES_STOP_SHOWN - 1) * WAIT_STEP);
  const angle = stop.angle + along / ringRadius(island, stop.angle);
  // Beside the ring at its widest between the gate and the spot, so the
  // line clears a squarish coast's ring as it clears a round one,
  // and a step past it.
  const reach =
    angle - stop.angle + (stop.side * WAIT_OUT) / ringRadius(island, angle);
  let ring = 0;
  for (let k = 0; k <= 12; k++)
    ring = Math.max(ring, ringRadius(island, stop.angle + (reach * k) / 12));
  const r = ring + WAIT_OUT;
  return {
    x: island.x + Math.cos(angle) * r,
    z: island.z + Math.sin(angle) * r,
    // Facing along the line, towards the gate.
    face: angle - (stop.side * Math.PI) / 2,
  };
}

/** Where a stop's sign stands: at the head of its line, by the gate. */
export const islesStopSign = (stop: IslesBusStop) => islesStopSpot(stop, -1);

/** An agent in the bin, at its island's stop or riding. */
export type IslesBinRider<A extends PanedAgent> = {
  entry: BinEntry;
  agent: A;
  stop: IslesBusStop;
  /** Its place in its stop's line; ISLES_STOP_SHOWN and past: in its "+N". */
  slot: number;
};

type PanedAgent = {
  key: string;
  roomKey: string;
  currentPaneRef: {
    connectionId: string;
    generation: number;
    nativeId: string;
  };
};

/**
 * Those in the bin (not yet closing), each at the stop of the island its
 * room is on, in the bin's order: the agents the shared matcher
 * (bin/binAgents.ts) finds, as Town's riders are. Only those on islands
 * the Hosts filter shows (`shown`): Town's riders come from the presented
 * World, so neither view waits for, or sends the bus to, a hidden host.
 */
export function islesBinRiders<A extends PanedAgent>(
  entries: readonly BinEntry[],
  agents: readonly A[],
  layout: ArchipelagoLayout,
  stops: ReadonlyMap<string, IslesBusStop>,
  shown: ReadonlySet<string>,
): IslesBinRider<A>[] {
  const held = binAgentKeys(entries, agents);
  const byKey = new Map(agents.map((agent) => [agent.key, agent]));
  const islandOf = new Map<string, string>();
  for (const island of layout.islands)
    for (const plot of island.plots) islandOf.set(plot.key, island.key);
  const lines = new Map<string, number>();
  const riders: IslesBinRider<A>[] = [];
  for (const entry of entries) {
    const agent = byKey.get(held.get(entry.id) ?? "");
    const stop = agent && stops.get(islandOf.get(agent.roomKey) ?? "");
    if (!agent || !stop || !shown.has(stop.key)) continue;
    const slot = lines.get(stop.key) ?? 0;
    lines.set(stop.key, slot + 1);
    riders.push({ entry, agent, stop, slot });
  }
  return riders;
}

/**
 * Those of `riders` aboard `elapsed` ms into the trip (null: none under
 * way): one riding boards as the bus halts at its stop, the timeline's
 * halt the stage draws it at, and until then still waits there (port-62);
 * once the trip's time is out, every one riding is aboard.
 */
export function islesAboard(
  riders: readonly {
    entry: { id: string; riding: boolean };
    stop: { key: string };
  }[],
  halts: ReadonlyMap<string, { at: number }> | null,
  elapsed: number | null,
): Set<string> {
  const aboard = new Set<string>();
  for (const { entry, stop } of riders) {
    if (!entry.riding) continue;
    const halt = halts?.get(stop.key);
    if (elapsed === null || !halt || elapsed / 1000 >= halt.at)
      aboard.add(entry.id);
  }
  return aboard;
}

/** How many still wait at each stop: one aboard has left it (port-62). */
export function islesStopWaiting(
  riders: readonly { aboard: boolean; stop: { key: string } }[],
): Map<string, number> {
  const waiting = new Map<string, number>();
  for (const { aboard, stop } of riders)
    if (!aboard) waiting.set(stop.key, (waiting.get(stop.key) ?? 0) + 1);
  return waiting;
}
