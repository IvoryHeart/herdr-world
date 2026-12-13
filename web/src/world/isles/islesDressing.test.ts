import { expect, test } from "bun:test";
import { type Box3, Color, Vector3 } from "three";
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
  shoreWobble,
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

/** A part's colour, as the hex it was given. */
function colourOf(part: {
  getAttribute(name: "color"): {
    getX(i: number): number;
    getY(i: number): number;
    getZ(i: number): number;
  };
}) {
  const at = part.getAttribute("color");
  return `#${new Color().setRGB(at.getX(0), at.getY(0), at.getZ(0)).getHexString()}`;
}

/** A part's extent along each axis. */
function extent(part: {
  computeBoundingBox(): void;
  boundingBox: Box3 | null;
}) {
  part.computeBoundingBox();
  return part.boundingBox!.getSize(new Vector3());
}

test("the dressing is the prototype's: globe lamps, flower-dotted lawns, boulders on the rim and boats at sea", () => {
  const input: IslandInput[] = [
    {
      key: "home",
      label: "home",
      local: true,
      rooms: Array.from({ length: 4 }, (_, r) => ({
        key: `home-room-${r}`,
        desks: 3,
      })),
    },
    ...Array.from({ length: 3 }, (_, g) => ({
      key: `yard-${g}`,
      label: `host ${g}`,
      local: false,
      rooms: [{ key: `yard-${g}-room`, desks: 3 }],
    })),
  ];
  const layout = layoutIslands(input);
  const beaches = islesBeaches(layout, islandBridges(layout));
  const blooms = new Set([
    "#f2c14e",
    "#f6f1e8",
    "#e07a8a",
    "#c9a0dc",
    "#ef9a5a",
  ]);
  const bushes = new Set(["#6f9a55", "#7fae5f", "#5e8a4a"]);
  const stones = new Set(["#9c9a94", "#8b8d89", "#b3b0a8"]);
  for (const island of layout.islands) {
    const { lit, glow, halos } = islesDressing(
      island,
      island.plots,
      beaches.get(island.key)!,
      false,
    );
    // Every lamp head is a round globe, as wide as it is tall, not a box.
    expect(glow.length).toBeGreaterThan(0);
    // Each casts the prototype's warm pool of light around its globe; a
    // grey island's lamps are out.
    expect(halos.length).toBe(glow.length);
    for (const [n, halo] of halos.entries()) {
      const centre = new Vector3();
      glow[n]!.computeBoundingBox();
      glow[n]!.boundingBox!.getCenter(centre);
      expect(
        centre.distanceTo(new Vector3(halo.x, halo.y, halo.z)),
      ).toBeLessThan(1e-6);
      expect(halo.size).toBe(1.3);
    }
    expect(
      islesDressing(island, island.plots, beaches.get(island.key)!, true).halos,
    ).toEqual([]);
    for (const head of glow) {
      expect(head.getAttribute("position").count).not.toBe(36);
      const size = extent(head);
      expect(Math.abs(size.x - size.y)).toBeLessThan(0.02);
    }
    // More flowers than bushes on the lawns.
    const heads = lit.filter((part) => blooms.has(colourOf(part)));
    const flowers = heads.length;
    const shrubs = lit.filter((part) => bushes.has(colourOf(part))).length;
    expect(flowers).toBeGreaterThan(shrubs * 4);
    // Each a single tiny head, as the prototype's dots, not a gem clump.
    for (const head of heads) expect(extent(head).x).toBeLessThan(0.12);
    // Grey boulders along the rim, below the lawn.
    const rim = lit.filter((part) => {
      if (!stones.has(colourOf(part))) return false;
      const centre = new Vector3();
      part.computeBoundingBox();
      part.boundingBox!.getCenter(centre);
      return centre.y < ISLES_GROUND;
    }).length;
    expect(rim).toBeGreaterThanOrEqual(Math.round(island.radius * 1.2));
    // Sailboats out at sea, past the shore: two off the home town.
    const sails = lit.filter((part) => {
      if (colourOf(part) !== "#f2ebdc") return false;
      const centre = new Vector3();
      part.computeBoundingBox();
      part.boundingBox!.getCenter(centre);
      // Past the shore at its angle: an island round its garden and rooms
      // is not round (owner try 6, item 1).
      const shore =
        island.radius + shoreWobble(island)(Math.atan2(centre.z, centre.x));
      return Math.hypot(centre.x, centre.z) > shore + 3;
    }).length;
    expect(sails).toBe(island.home ? 2 : 1);
    // The home town's avenue is lit along its length, lamps either side.
    if (island.home) {
      const avenue = glow.filter((head) => {
        const centre = new Vector3();
        head.computeBoundingBox();
        head.boundingBox!.getCenter(centre);
        return Math.abs(Math.abs(centre.z - 5.25) - 0.95) < 0.05;
      }).length;
      expect(avenue).toBeGreaterThanOrEqual(4);
    }
    for (const part of [...lit, ...glow]) part.dispose();
  }
});
