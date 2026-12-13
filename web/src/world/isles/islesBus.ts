/**
 * The bin bus in the World view (world-view design D9, task 5.3): its
 * roads, its stops and where those waiting stand. Pure: a function of the
 * published layout and the bridge tree, so two browsers at one revision
 * draw the same route. The drive itself is the shared timeline
 * (spatial/busDrive.ts) fitted into World's published trip, as Town's is.
 *
 * - **Roads.** The bus drives the roads the view draws (islesStreets.ts):
 *   the home island's ring and streets, every island's streets and its
 *   gate's and landings' paths, and the bridges; not the walks from the
 *   doors (owner try 6, item 13).
 * - **Stops.** Each island's stop by its gate, where its road home leaves
 *   the ring, and one at every street corner and street end
 *   (islesCornerStops.ts). One put in the bin walks to its island's
 *   nearest stop by the roads (`islesNearestStop`) and waits there; the
 *   bus halts at each stop where someone waits.
 * - **The terminus** is Apartments' door on the home island, on the
 *   street before it, beside the Bus depot (owner try 6, items 7 and 13):
 *   the bus parks there, and its riders step off into Apartments
 *   (useIslesBus.ts). There is one bus, so another island's riders ride
 *   it home to the same door.
 *
 * The timeline counts in Town's world pixels (its corner radius and speeds
 * are in them), so the route is handed to it scaled by ISLES_BUS_SCALE.
 */

import type { BinEntry } from "../../../../shared/bin";
import { binAgentKeys } from "../bin/binAgents";
import type { TownRoadGraph } from "../spatial/busDrive";
import type {
  ArchipelagoLayout,
  IslandBridge,
  IslandLayout,
} from "../spatial/islands";
import { islesStreetStops } from "./islesCornerStops";
import { ISLES_GARDEN, islesLoungeCentre } from "./islesLounge";
import type { IslesBeach } from "./islesPlaces";
import {
  type IslesRoad,
  islesDoor,
  islesFootprint,
  islesIslandRoads,
  islesRingPoint,
  islesRingRadius,
} from "./islesStreets";
import {
  type IslesWalkGraph,
  islesRoadGraph,
  islesRoadSegments,
  islesWalkDistances,
} from "./islesWalk";

type Point = { x: number; z: number };

/** The timeline's units (Town's world pixels) to a metre. */
const ISLES_BUS_SCALE = 16;
/** Those waiting stand this far outside the ring, this far apart. */
const WAIT_OUT = 0.6;
const WAIT_FIRST = 0.65;
const WAIT_STEP = 0.45;
/** At a street's stop, the first this far from its sign, this far apart. */
const LINE_FIRST = 0.5;
const LINE_STEP = 0.45;
/** At most this many stand at a stop; the rest are in its "+N". */
export const ISLES_STOP_SHOWN = 4;
/**
 * The bus's half width (islesBusMeshes.ts), and how far its side may brush
 * a wall: another island's streets run 0.35 m from its houses' walls.
 */
const BUS_HALF = 0.375;
const WALL_BRUSH = 0.04;
/** Parked, the bus faces along the street before Apartments. */
export const ISLES_BUS_PARKED_HEADING = Math.atan2(1, 0);

export type IslesBusStop = {
  /** Its key: its island's for the stop by the gate, else `island#n`. */
  key: string;
  island: IslandLayout;
  /** Where the bus halts, on the road, in world metres. */
  halt: Point;
  /** Its sign, in world metres. */
  sign: Point;
  /** The way the line of those waiting runs from its sign, off the gate. */
  line: Point;
  /** The gate's: its angle, and the side the line runs along the ring. */
  gate?: { angle: number; side: 1 | -1 };
};

export type IslesBusRoute = {
  /** The roads, in the timeline's units (metres × ISLES_BUS_SCALE). */
  graph: TownRoadGraph;
  /** Where the bus parks, in world metres; null without a home island. */
  terminus: Point | null;
  stops: ReadonlyMap<string, IslesBusStop>;
};

/** Metres to the timeline's units, and back. */
export const toBus = (point: Point) => ({
  x: point.x * ISLES_BUS_SCALE,
  y: point.z * ISLES_BUS_SCALE,
});
export const fromBus = (point: { x: number; y: number }): Point => ({
  x: point.x / ISLES_BUS_SCALE,
  z: point.y / ISLES_BUS_SCALE,
});

/** At least a node every sixteenth of a turn, so a ring follows the coast. */
const RING_STEP = Math.PI / 16;

/**
 * Another island's ring road, which the view does not draw (its yard keeps
 * its trees), relative to it: the bus's way round between its gate and
 * landings where its streets pass too near a tower's wall.
 */
function hiddenRing(island: IslandLayout, beach: IslesBeach): IslesRoad[] {
  if (island.home) return [];
  const turn = 2 * Math.PI;
  const all = [
    ...[beach.gate, ...beach.landings].map(
      (angle) => ((angle % turn) + turn) % turn,
    ),
    ...Array.from(
      { length: Math.round(turn / RING_STEP) },
      (_, k) => k * RING_STEP,
    ),
  ].sort((a, b) => a - b);
  const points = all
    .filter((angle, n) => n === 0 || angle - all[n - 1]! > 1e-6)
    .map((angle) => {
      const at = islesRingPoint(island, angle);
      return { x: at.x - island.x, z: at.z - island.z };
    });
  return points.map((p, n) => {
    const q = points[(n + 1) % points.length]!;
    return { ax: p.x, az: p.z, bx: q.x, bz: q.z, width: 0.7, kind: "ring" };
  });
}

/** Apartments' door on the street before it, relative to the island; null without one. */
function apartmentsHalt(island: IslandLayout, roads: readonly IslesRoad[]) {
  const plot = island.plots.find((one) => one.key === "apartments");
  if (!plot) return null;
  const door = islesDoor(plot);
  const street = roads
    .filter(
      (road) =>
        road.kind === "street" &&
        road.az === road.bz &&
        road.az > door.z &&
        Math.min(road.ax, road.bx) <= door.x &&
        Math.max(road.ax, road.bx) >= door.x,
    )
    .sort((a, b) => a.az - b.az)[0];
  return street ? { x: door.x, z: street.az } : null;
}

/** The bus's roads and stops over `layout`, every island's (D3: the filter never moves them). */
export function islesBusRoute(
  layout: ArchipelagoLayout,
  bridges: readonly IslandBridge[],
  beaches: ReadonlyMap<string, IslesBeach>,
): IslesBusRoute {
  const stops = new Map<string, IslesBusStop>();
  const rings: (readonly [Point, Point])[] = [];
  let terminus: Point | null = null;
  for (const island of layout.islands) {
    const beach = beaches.get(island.key);
    if (!beach) continue;
    const at = (p: Point) => ({ x: island.x + p.x, z: island.z + p.z });
    const halt = islesRingPoint(island, beach.gate);
    const gate: IslesBusStop = {
      key: island.key,
      island,
      halt,
      sign: halt,
      line: { x: 0, z: 0 },
      // The far side of the gate from the reception.
      gate: { angle: beach.gate, side: beach.side === 1 ? -1 : 1 },
    };
    const sign = islesStopSpot(gate, -1);
    stops.set(island.key, { ...gate, sign: { x: sign.x, z: sign.z } });
    const ring = hiddenRing(island, beach);
    rings.push(
      ...ring.map(
        (road) =>
          [
            { x: island.x + road.ax, z: island.z + road.az },
            { x: island.x + road.bx, z: island.z + road.bz },
          ] as const,
      ),
    );
    const roads = [...islesIslandRoads(island, island.plots, beach), ...ring];
    const door = island.home ? apartmentsHalt(island, roads) : null;
    if (door) terminus = at(door);
    const local = { x: halt.x - island.x, z: halt.z - island.z };
    for (const one of islesStreetStops(island, roads, local, door))
      stops.set(one.key, {
        key: one.key,
        island,
        halt: at(one.halt),
        sign: at(one.sign),
        line: one.line,
      });
  }
  const home = layout.islands.find((island) => island.home);
  if (!terminus && home) terminus = stops.get(home.key)?.halt ?? null;
  // The walls the bus keeps clear of.
  const walls = layout.islands.flatMap((island) =>
    island.plots
      .filter((plot) => plot.key !== "town-centre")
      .map((plot) => {
        const w = islesFootprint(plot);
        return {
          x0: island.x + w.x0,
          x1: island.x + w.x1,
          z0: island.z + w.z0,
          z1: island.z + w.z1,
        };
      }),
  );
  // And another island's garden, its lounge: a streetless island's path
  // to its gate crosses it, where the bus goes round by the ring.
  const gardens = layout.islands
    .filter((island) => !island.home)
    .map((island) => {
      const centre = islesLoungeCentre(island);
      return { x: island.x + centre.x, z: island.z + centre.z };
    });
  const fits = (a: Point, b: Point) => {
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.25));
    for (let k = 0; k <= n; k++) {
      const x = a.x + ((b.x - a.x) * k) / n;
      const z = a.z + ((b.z - a.z) * k) / n;
      for (const w of walls)
        if (
          Math.max(w.x0 - x, x - w.x1, w.z0 - z, z - w.z1) <
          BUS_HALF - WALL_BRUSH
        )
          return false;
      for (const g of gardens)
        if (Math.hypot(g.x - x, g.z - z) < ISLES_GARDEN.radius + BUS_HALF)
          return false;
    }
    return true;
  };
  // The roads, cut at every corner and stop so each halt is a node; each
  // stretch between them the bus does not fit (along a tower's wall) left
  // out.
  const roads = islesRoadGraph(
    [...islesRoadSegments(layout, bridges, false, beaches), ...rings],
    [...stops.values()].map((stop) => stop.halt),
  );
  const nodes = roads.nodes.map(toBus);
  const next = roads.next.map((to, a) =>
    [...to.keys()].filter((b) => fits(roads.nodes[a]!, roads.nodes[b]!)),
  );
  // Each halt the node it cut, so the timeline finds it exactly.
  const snap = (p: Point) => {
    let best = 0;
    let least = Number.POSITIVE_INFINITY;
    roads.nodes.forEach((node, n) => {
      const d = Math.hypot(node.x - p.x, node.z - p.z);
      if (d < least) {
        least = d;
        best = n;
      }
    });
    return nodes.length ? fromBus(nodes[best]!) : p;
  };
  for (const stop of [...stops.values()]) {
    const halt = snap(stop.halt);
    // A street's stop on a road the bus does not fit has none.
    if (
      !stop.gate &&
      Math.hypot(halt.x - stop.halt.x, halt.z - stop.halt.z) > 0.05
    )
      stops.delete(stop.key);
    else stop.halt = halt;
  }
  const parked = terminus && snap(terminus);
  // A street's stop only where the bus reaches it from the terminus.
  if (parked) {
    const key = (p: { x: number; y: number }) => `${p.x},${p.y}`;
    const index = new Map(nodes.map((node, n) => [key(node), n]));
    const start = index.get(key(toBus(parked)));
    const reached = new Set<number>(start === undefined ? [] : [start]);
    const queue = [...reached];
    while (queue.length)
      for (const to of next[queue.pop()!]!)
        if (!reached.has(to)) {
          reached.add(to);
          queue.push(to);
        }
    for (const stop of [...stops.values()])
      if (!stop.gate && !reached.has(index.get(key(toBus(stop.halt))) ?? -1))
        stops.delete(stop.key);
  }
  return { graph: { nodes, next }, terminus: parked, stops };
}

/**
 * The stop on `room`'s island nearest its door by the roads (owner try 6,
 * item 13), where one put in the bin from it waits; null off any island.
 */
export function islesNearestStop(
  layout: ArchipelagoLayout,
  walks: IslesWalkGraph,
  stops: Iterable<IslesBusStop>,
  room: string,
): IslesBusStop | null {
  const island = layout.islands.find((one) =>
    one.plots.some((plot) => plot.key === room),
  );
  const plot = island?.plots.find((one) => one.key === room);
  if (!island || !plot) return null;
  const mine = [...stops].filter((stop) => stop.island.key === island.key);
  if (!mine.length) return null;
  const door = islesDoor(plot);
  const far = islesWalkDistances(
    walks,
    { x: island.x + door.x, z: island.z + door.z },
    mine.map((stop) => stop.halt),
  );
  let best = 0;
  far.forEach((d, n) => {
    if (d < far[best]! - 1e-6) best = n;
  });
  return mine[best]!;
}

/** Where the `slot`th of those waiting at `stop` stands, in world metres. */
export function islesStopSpot(
  stop: Pick<IslesBusStop, "island" | "sign" | "line" | "gate">,
  slot: number,
) {
  const shown = Math.min(slot, ISLES_STOP_SHOWN - 1);
  if (!stop.gate) {
    const out = LINE_FIRST + shown * LINE_STEP;
    return {
      x: stop.sign.x + stop.line.x * out,
      z: stop.sign.z + stop.line.z * out,
      // Facing along the line, towards the sign.
      face: Math.atan2(-stop.line.z, -stop.line.x),
    };
  }
  const { island } = stop;
  const { angle: gateAngle, side } = stop.gate;
  const ringRadius = islesRingRadius;
  const along = side * (WAIT_FIRST + shown * WAIT_STEP);
  const angle = gateAngle + along / ringRadius(island, gateAngle);
  // Beside the ring at its widest between the gate and the spot, so the
  // line clears a squarish coast's ring as it clears a round one,
  // and a step past it.
  const reach =
    angle - gateAngle + (side * WAIT_OUT) / ringRadius(island, angle);
  let ring = 0;
  for (let k = 0; k <= 12; k++)
    ring = Math.max(ring, ringRadius(island, gateAngle + (reach * k) / 12));
  const r = ring + WAIT_OUT;
  return {
    x: island.x + Math.cos(angle) * r,
    z: island.z + Math.sin(angle) * r,
    // Facing along the line, towards the gate.
    face: angle - (side * Math.PI) / 2,
  };
}

/** Where a stop's sign stands: at the head of its line. */
export const islesStopSign = (stop: IslesBusStop) => stop.sign;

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
 * Those in the bin (not yet closing), each at its stop (`stopOf`: the one
 * nearest its room's door, islesNearestStop), in the bin's order: the agents the shared matcher
 * (bin/binAgents.ts) finds, as Town's riders are. Only those on islands
 * the Hosts filter shows (`shown`): Town's riders come from the presented
 * World, so neither view waits for, or sends the bus to, a hidden host.
 */
export function islesBinRiders<A extends PanedAgent>(
  entries: readonly BinEntry[],
  agents: readonly A[],
  stopOf: (agent: A) => IslesBusStop | null,
  shown: ReadonlySet<string>,
): IslesBinRider<A>[] {
  const held = binAgentKeys(entries, agents);
  const byKey = new Map(agents.map((agent) => [agent.key, agent]));
  const lines = new Map<string, number>();
  const riders: IslesBinRider<A>[] = [];
  for (const entry of entries) {
    const agent = byKey.get(held.get(entry.id) ?? "");
    const stop = agent && stopOf(agent);
    if (!agent || !stop || !shown.has(stop.island.key)) continue;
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
