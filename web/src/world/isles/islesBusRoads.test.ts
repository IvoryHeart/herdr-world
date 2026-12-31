import { describe, expect, test } from "bun:test";
import { townBusWay } from "../spatial/busDrive";
import { ISLES_STOP_SHOWN, islesStopSpot, toBus } from "./islesBus";
import { BUS, FIGURE, outsidePad, world } from "./islesBus.fixture";

/*
 * The bin bus's roads in the World view (world-view design D9): every
 * island's stop is reached from the terminus, the bus never drives over a
 * plot or through the reception, its queue or the lounge, and those waiting
 * stand clear of all of them and of the road.
 */

describe("the bin bus's roads", () => {
  for (const count of [1, 2, 3, 9, 30, 31])
    test(`${count} groups: every stop is reached, and the road keeps clear of the buildings and the beach (owner try 6, item 13: it drives the streets between the plots)`, () => {
      const { route, road, spots, walls, layout } = world(count);
      // Each island's stop by its gate, and its streets' (owner try 6,
      // item 13).
      for (const island of layout.islands)
        expect(route.stops.get(island.key)?.gate).toBeDefined();
      const way = townBusWay(
        route.graph,
        toBus(route.terminus!),
        [...route.stops.values()].map((stop) => ({
          key: stop.key,
          at: toBus(stop.halt),
        })),
      );
      expect(new Set(way.order)).toEqual(new Set(route.stops.keys()));
      // The road's nearest approach to any wall, and to any spot past its
      // half size, over every sampled point (one expect each: there are
      // thousands of points).
      let wall = Number.POSITIVE_INFINITY;
      let spot = Number.POSITIVE_INFINITY;
      for (const point of road) {
        for (const w of walls)
          wall = Math.min(
            wall,
            Math.max(
              w.x0 - point.x,
              point.x - w.x1,
              w.z0 - point.z,
              point.z - w.z1,
            ),
          );
        for (const one of spots) {
          // Already further off one way alone: it can't be the nearest.
          if (Math.abs(point.x - one.x) - one.half >= spot) continue;
          spot = Math.min(
            spot,
            Math.hypot(point.x - one.x, point.z - one.z) - one.half,
          );
        }
      }
      expect(wall).toBeGreaterThan(BUS);
      expect(spot).toBeGreaterThan(BUS);
    });

  for (const count of [1, 9, 31])
    test(`${count} groups: those waiting stand clear of the road, the plots and the beach`, () => {
      const { route, road, spots, pads } = world(count);
      for (const stop of route.stops.values())
        for (let slot = 0; slot < ISLES_STOP_SHOWN; slot++) {
          const at = islesStopSpot(stop, slot);
          // The road's nearest sampled point, one expect per spot.
          let near = Number.POSITIVE_INFINITY;
          for (const point of road)
            if (Math.abs(point.x - at.x) < near)
              near = Math.min(near, Math.hypot(point.x - at.x, point.z - at.z));
          expect({
            stop: stop.key,
            slot,
            near: near > BUS + FIGURE - 0.05 ? "clear" : near,
          }).toEqual({ stop: stop.key, slot, near: "clear" });
          for (const pad of pads)
            expect(outsidePad(at, pad)).toBeGreaterThan(FIGURE);
          for (const spot of spots)
            expect(Math.hypot(at.x - spot.x, at.z - spot.z)).toBeGreaterThan(
              spot.half + FIGURE,
            );
        }
    });
});
