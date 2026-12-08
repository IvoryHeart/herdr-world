import { expect, test } from "bun:test";
import {
  type IslandInput,
  islandBridges,
  layoutIslands,
} from "../spatial/islands";
import { islesHousePose } from "./islesCamera";
import { islesDressing } from "./islesDressing";
import {
  ISLES_GROUND,
  islesBeaches,
  TOWER_WIDTH,
  towerHeight,
} from "./islesPlaces";

/*
 * An island's yard dressing (islesDressing.ts, world-view design D8): its
 * trees stand clear of each room tower's view, so the tower's close-up
 * (islesHousePose, square on and low from in front) sees every floor.
 */

/** A tree's crown: an icosahedron (60 corners unindexed) held up on its trunk. */
function crowns(
  parts: {
    getAttribute(name: "position"): {
      count: number;
      getY(i: number): number;
      getX(i: number): number;
      getZ(i: number): number;
    };
  }[],
) {
  return parts.flatMap((part) => {
    const at = part.getAttribute("position");
    if (at.count !== 60) return [];
    let x = 0;
    let z = 0;
    let low = Number.POSITIVE_INFINITY;
    for (let i = 0; i < at.count; i++) {
      x += at.getX(i) / at.count;
      z += at.getZ(i) / at.count;
      low = Math.min(low, at.getY(i));
    }
    return low > ISLES_GROUND + 0.3 ? [{ x, z }] : [];
  });
}

test("no tree stands between a room tower and its close-up camera", () => {
  const input: IslandInput[] = [
    { key: "home", label: "home", local: true, rooms: [] },
    ...Array.from({ length: 24 }, (_, g) => ({
      key: `yard-${g}`,
      label: `host ${g}`,
      local: false,
      rooms: Array.from({ length: 1 + (g % 4) }, (_, r) => ({
        key: `yard-${g}-room-${r}`,
        desks: r === 0 ? 7 + (g % 6) : 2 + ((g + r) % 4),
      })),
    })),
  ];
  const layout = layoutIslands(input);
  const beaches = islesBeaches(layout, islandBridges(layout));
  let towers = 0;
  let trees = 0;
  for (const island of layout.islands.filter((one) => !one.home)) {
    const { lit } = islesDressing(
      island,
      island.plots,
      beaches.get(island.key)!,
      false,
    );
    const yard = crowns(lit);
    trees += yard.length;
    for (const plot of island.plots.filter((one) => one.kind === "tower")) {
      towers++;
      const pose = islesHousePose(plot.x, plot.z, towerHeight(plot));
      const camera = pose.z + pose.distance * Math.cos(pose.elevation);
      for (const tree of yard)
        expect(
          Math.abs(tree.x - plot.x) > TOWER_WIDTH / 2 + 0.6 ||
            tree.z < plot.z ||
            tree.z > camera,
        ).toBe(true);
    }
    for (const part of lit) part.dispose();
  }
  expect(towers).toBeGreaterThan(10);
  expect(trees).toBeGreaterThan(40);
});
