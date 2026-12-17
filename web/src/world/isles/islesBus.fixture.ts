import { islesLoungeSeat } from "./islesLounge";
import {
  type IslandInput,
  islandBridges,
  layoutIslands,
} from "../spatial/islands";
import { fromBus, islesBusRoute } from "./islesBus";
import { islesBeaches, queueSpot, receptionSpot } from "./islesPlaces";
import { islesFootprint } from "./islesStreets";

/*
 * The bin bus's test towns (islesBus*.test.ts): one to many groups of
 * rooms, their roads sampled and every spot, pad and wall in world metres.
 */

export const groups = (count: number): IslandInput[] =>
  Array.from({ length: count }, (_, g) => ({
    key: `group-${g}`,
    label: `host ${g}`,
    local: g === 0,
    rooms: Array.from({ length: [6, 4, 0, 9, 2, 24, 3][g % 7]! }, (_, r) => ({
      key: `group-${g}-room-${r}`,
      desks: 2 + ((g + r * 3) % 8),
    })),
  }));

/** A plot's pad: half its side, in metres (spatial/islands.ts). */
export const PAD = 1.6;
/** Half the bus's width, and a figure's. */
export const BUS = 0.3;
export const FIGURE = 0.25;

export function along(
  a: { x: number; z: number },
  b: { x: number; z: number },
) {
  const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.25));
  return Array.from({ length: n + 1 }, (_, k) => ({
    x: a.x + ((b.x - a.x) * k) / n,
    z: a.z + ((b.z - a.z) * k) / n,
  }));
}

export function world(count: number) {
  const layout = layoutIslands(groups(count));
  const bridges = islandBridges(layout);
  const beaches = islesBeaches(layout, bridges);
  const route = islesBusRoute(layout, bridges, beaches);
  // Every road, in metres, sampled.
  const road: { x: number; z: number }[] = [];
  route.graph.next.forEach((list, a) => {
    // Each road once, a one-way road too.
    for (const b of list)
      if (b > a || !route.graph.next[b]!.includes(a))
        road.push(
          ...along(
            fromBus(route.graph.nodes[a]!),
            fromBus(route.graph.nodes[b]!),
          ),
        );
  });
  // Every beach spot and the lounge's, in world metres, with its half size.
  const spots = layout.islands.flatMap((island) => {
    const beach = beaches.get(island.key)!;
    const at = (spot: { x: number; z: number }, half: number) => ({
      x: island.x + spot.x,
      z: island.z + spot.z,
      half,
    });
    return [
      at(receptionSpot(beach), 0.85),
      ...beach.queue.map((_, n) => at(queueSpot(beach, n), FIGURE)),
      // The lounge, in the island's centre (owner try 6, item 1).
      ...Array.from({ length: 60 }, (_, n) =>
        at(islesLoungeSeat(island, n).spot, FIGURE),
      ),
    ];
  });
  const pads = layout.islands.flatMap((island) =>
    island.plots.map((plot) => ({
      x: island.x + plot.x,
      z: island.z + plot.z,
    })),
  );
  // Every building's walls, in world metres (the square is open paving).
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
  return { layout, route, road, spots, pads, walls };
}

export const outsidePad = (
  point: { x: number; z: number },
  pad: { x: number; z: number },
) => Math.max(Math.abs(point.x - pad.x), Math.abs(point.z - pad.z)) - PAD;
