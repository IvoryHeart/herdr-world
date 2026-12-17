import { expect, test } from "bun:test";
import { islandBridges } from "../spatial/islands";
import { islesNearestStop, islesStopSpot } from "./islesBus";
import { islesDoor } from "./islesStreets";
import { islesWalkGraph, islesWalkLength, islesWalkPath } from "./islesWalk";
import { FIGURE, along, outsidePad, world } from "./islesBus.fixture";

/*
 * The bin's walks in the World view (owner try 6, items 5, 7 and 13): one
 * put in the bin walks the roads to its nearest stop past every other
 * house, and riders walk from the bus into Apartments.
 */

for (const count of [1, 9, 31])
  test(`${count} groups: one put in the bin walks the roads from its room's door to its nearest stop, past every other house; riders walk from the bus into Apartments (owner try 6, items 5, 7 and 13)`, () => {
    const { layout, route } = world(count);
    const graph = islesWalkGraph(layout, islandBridges(layout));
    const houses = layout.islands.flatMap((island) =>
      island.plots
        .filter((plot) => plot.kind !== "civic")
        .map((plot) => ({
          key: plot.key,
          x: island.x + plot.x,
          z: island.z + plot.z,
        })),
    );
    // The walk's nearest approach to another house, one expect per walk.
    const clear = (path: { x: number; z: number }[], own: string) => {
      let near = { by: Number.POSITIVE_INFINITY, house: "" };
      for (let k = 1; k < path.length; k++)
        for (const point of along(path[k - 1]!, path[k]!))
          for (const house of houses) {
            if (house.key === own) continue;
            const by = outsidePad(point, house);
            if (by < near.by) near = { by, house: house.key };
          }
      expect({ own, near: near.by > FIGURE ? "clear" : near }).toEqual({
        own,
        near: "clear",
      });
    };
    for (const island of layout.islands)
      for (const plot of island.plots) {
        if (plot.kind === "civic") continue;
        const door = islesDoor(plot);
        const from = { x: island.x + door.x, z: island.z + door.z };
        const to = islesStopSpot(
          islesNearestStop(layout, graph, route.stops.values(), plot.key)!,
          0,
        );
        const path = islesWalkPath(graph, from, to)!;
        expect(path[0]).toEqual(from);
        expect(path.at(-1)).toEqual(to);
        clear(path, plot.key);
      }
    const home = layout.islands.find((island) => island.home)!;
    const door = islesDoor(
      home.plots.find((plot) => plot.key === "apartments")!,
    );
    const into = { x: home.x + door.x, z: home.z + door.z };
    const path = islesWalkPath(graph, route.terminus!, into)!;
    expect(path.at(-1)).toEqual(into);
    clear(path, "");
    // Through the town, not half round the island.
    expect(islesWalkLength(path)).toBeLessThan(Math.PI * home.radius);
  });
