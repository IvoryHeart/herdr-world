import { expect, test } from "bun:test";
import {
  ISLES_HOME_TOWN,
  type IslandInput,
  layoutIslands,
  plotRect,
} from "../spatial/islands";
import {
  ISLES_GARDEN,
  islesLoungeCentre,
  islesLoungeSeat,
} from "./islesLounge";

/*
 * The lounge in each island's centre (owner try 6, item 1): the home
 * island's on its Town centre's square, every other island's in a garden
 * in its middle cell, no longer on the beach.
 */

/** `count` groups, the first local, with 0–24 rooms each. */
const groups = (count: number): IslandInput[] =>
  Array.from({ length: count }, (_, g) => ({
    key: `group-${g}`,
    label: `host ${g}`,
    local: g === 0,
    rooms: Array.from({ length: [3, 4, 1, 9, 2, 24, 6][g % 7]! }, (_, r) => ({
      key: `group-${g}-room-${r}`,
      desks: 2 + ((g + r * 3) % 8),
    })),
  }));

test("every island's lounge stands in its centre: the home island's on the Town centre's square, another's in the garden in its middle, clear of every plot, its seats apart and taken first", () => {
  const layout = layoutIslands(groups(9));
  for (const island of layout.islands) {
    const rooms = island.plots.filter((plot) => plot.kind !== "civic").length;
    const spots = Math.max(30, rooms * 3);
    const seats = Array.from({ length: spots }, (_, n) =>
      islesLoungeSeat(island, n),
    );
    const centre = islesLoungeCentre(island);
    if (island.home) {
      const square = ISLES_HOME_TOWN["town-centre"];
      expect(centre).toEqual({ x: square.x, z: square.z });
    } else expect(centre).toEqual({ x: 0, z: 0 });
    // Within the square (2.7 m round) or the garden and its edge.
    const reach = island.home ? 2.7 : ISLES_GARDEN.radius + 0.4;
    for (const { spot } of seats)
      expect(
        Math.hypot(spot.x - centre.x, spot.z - centre.z),
      ).toBeLessThanOrEqual(reach + 1e-9);
    // No room's plot stands in it; on the home island it is the square.
    for (const plot of island.plots) {
      if (plot.kind === "civic") continue;
      const rect = plotRect(plot);
      for (const { spot } of seats)
        expect(
          spot.x < rect.x0 ||
            spot.x > rect.x1 ||
            spot.z < rect.z0 ||
            spot.z > rect.z1,
        ).toBe(true);
    }
    // The seats are taken first, then places to stand, each its own place;
    // a crowd past them all starts round again.
    const distinct = seats.slice(
      0,
      new Set(seats.map(({ spot }) => `${spot.x},${spot.z}`)).size,
    );
    const firstStand = distinct.findIndex((one) => !one.seated);
    expect(firstStand).toBeGreaterThan(island.home ? 15 : 6);
    expect(distinct.slice(firstStand).every((one) => !one.seated)).toBe(true);
    for (let a = 0; a < distinct.length; a++)
      for (let b = a + 1; b < distinct.length; b++)
        expect(
          Math.hypot(
            distinct[a]!.spot.x - distinct[b]!.spot.x,
            distinct[a]!.spot.z - distinct[b]!.spot.z,
          ),
        ).toBeGreaterThan(0.3);
  }
});

test("another island's rooms stand round its garden: its middle cell holds no plot", () => {
  const layout = layoutIslands(groups(2));
  const other = layout.islands.find((island) => !island.home)!;
  expect(other.plots.length).toBeGreaterThan(0);
  for (const plot of other.plots) {
    const rect = plotRect(plot);
    expect(rect.x0 > 0 || rect.x1 < 0 || rect.z0 > 0 || rect.z1 < 0).toBe(true);
  }
});

test("the lounge's benches and café stools face its middle, the fountain or the garden's tree, and so do those sitting there; the fountain's rim seats face out over the square (owner try 6, item 11)", () => {
  const layout = layoutIslands(groups(3));
  for (const island of layout.islands) {
    const centre = islesLoungeCentre(island);
    let seated = 0;
    for (let n = 0; n < 40; n++) {
      const { spot, seated: sits } = islesLoungeSeat(island, n);
      if (!sits) continue;
      const to = { x: centre.x - spot.x, z: centre.z - spot.z };
      const far = Math.hypot(to.x, to.z);
      const facing = { x: Math.cos(spot.face), z: Math.sin(spot.face) };
      const inward = (facing.x * to.x + facing.z * to.z) / far;
      // On the fountain's rim: out over the square, its feet off the water.
      if (island.home && far < 1.2) expect(inward).toBeLessThan(-0.9);
      else {
        expect({ n, inward: inward > 0.5 }).toEqual({ n, inward: true });
        seated++;
      }
    }
    expect(seated).toBeGreaterThanOrEqual(island.home ? 12 : 8);
  }
});
