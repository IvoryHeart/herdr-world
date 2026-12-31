import { islesLoungeSeat } from "./islesLounge";
import { describe, expect, test } from "bun:test";
import {
  type IslandInput,
  islandBridges,
  layoutIslands,
} from "../spatial/islands";
import {
  ISLES_PIER_LENGTH,
  ISLES_PIERS,
  islesHarbour,
  islesTruckRoute,
} from "./islesHarbour";
import { shipyardLane as lane } from "./islesHarbour.fixture";
import {
  islesBeaches,
  islesRoads,
  queueSpot,
  receptionSpot,
} from "./islesPlaces";

/*
 * The harbour (world-view design D7): a pier per Shipyard project off a
 * quay from the home beach, clear of every other island, every bridge and
 * everything on the beach, at every archipelago size.
 */

/** `count` groups, the first local, with 0–24 rooms each. */
const groups = (count: number): IslandInput[] =>
  Array.from({ length: count }, (_, g) => ({
    key: `group-${g}`,
    label: `host ${g}`,
    local: g === 0,
    rooms: Array.from({ length: [6, 4, 0, 9, 2, 24, 3][g % 7]! }, (_, r) => ({
      key: `group-${g}-room-${r}`,
      desks: 2 + ((g + r * 3) % 8),
    })),
  }));

/** Distance from point p to the segment a–b, in the plane. */
function toSegment(
  p: { x: number; z: number },
  a: { x: number; z: number },
  b: { x: number; z: number },
) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const t = Math.max(
    0,
    Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz)),
  );
  return Math.hypot(p.x - (a.x + t * dx), p.z - (a.z + t * dz));
}

/** Points every half metre along a segment. */
function along(a: { x: number; z: number }, b: { x: number; z: number }) {
  const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.5);
  return Array.from({ length: n + 1 }, (_, k) => ({
    x: a.x + ((b.x - a.x) * k) / n,
    z: a.z + ((b.z - a.z) * k) / n,
  }));
}

describe("the harbour", () => {
  test("a pier per project, side by side off one side of the quay, the rest in +N", () => {
    const layout = layoutIslands(groups(1));
    const harbour = islesHarbour(
      layout,
      Array.from({ length: ISLES_PIERS + 2 }, (_, n) => lane(n)),
    )!;
    expect(harbour.piers).toHaveLength(ISLES_PIERS);
    expect(harbour.more).toBe(2);
    const [a, b] = harbour.piers;
    // Parallel, one after another along the quay, as the prototype's.
    expect(Math.cos(a!.angle - b!.angle)).toBeCloseTo(1);
    expect(
      Math.hypot(b!.root.x - a!.root.x, b!.root.z - a!.root.z),
    ).toBeGreaterThan(1);
    expect(
      Math.hypot(a!.head.x - a!.root.x, a!.head.z - a!.root.z),
    ).toBeCloseTo(ISLES_PIER_LENGTH);
  });

  test("a pier's label names main's failing runs, and its planks are the merged waiting changes", () => {
    const layout = layoutIslands(groups(1));
    const [pier] = islesHarbour(layout, [lane(1, "fail", 3)])!.piers;
    expect(pier!.beacon).toBe("fail");
    expect(pier!.detail).toContain("main failing: Build");
    expect(pier!.planks).toBe(3);
    expect(pier!.waiting).toEqual([
      "example-org/project-1#100",
      "example-org/project-1#101",
      "example-org/project-1#102",
    ]);
  });

  for (const count of [1, 2, 3, 9, 30, 31])
    test(`${count} groups: the quay and its piers stand clear of every other island, bridge and beach spot`, () => {
      const layout = layoutIslands(groups(count));
      const bridges = islandBridges(layout);
      const roads = islesRoads(layout, bridges, () => true);
      const harbour = islesHarbour(
        layout,
        Array.from({ length: ISLES_PIERS }, (_, n) => lane(n)),
      )!;
      const home = layout.islands.find((island) => island.home)!;
      const points = [
        ...along(harbour.root, harbour.end),
        ...harbour.piers.flatMap((pier) => along(pier.root, pier.head)),
      ];
      for (const island of layout.islands) {
        if (island.home) continue;
        for (const point of points)
          expect(
            Math.hypot(point.x - island.x, point.z - island.z),
          ).toBeGreaterThan(island.radius + 1.5);
      }
      // A bridge deck is 1.4 m either side; a pier 0.4.
      for (const road of roads)
        for (const point of points)
          expect(toSegment(point, road.start, road.end)).toBeGreaterThan(
            1.4 + 0.4,
          );
      // The beach keeps the quay's landing clear of the reception, its
      // queue and the lounge.
      const beach = islesBeaches(layout, bridges).get(home.key)!;
      const spots = [
        receptionSpot(beach),
        queueSpot(beach, 0),
        // The lounge, in the island's centre (owner try 6, item 1).
        ...Array.from({ length: 60 }, (_, n) => islesLoungeSeat(home, n).spot),
      ];
      for (const spot of spots)
        expect(
          toSegment(
            { x: spot.x + home.x, z: spot.z + home.z },
            harbour.root,
            harbour.end,
          ),
        ).toBeGreaterThan(0.8);
    });

  test("a merged truck drives out of the yard by the alleys, clear of every building, to its pier", () => {
    const layout = layoutIslands(groups(1));
    const harbour = islesHarbour(layout, [lane(1), lane(2)])!;
    const home = layout.islands.find((island) => island.home)!;
    const warehouse = home.plots.find((plot) => plot.key === "warehouse")!;
    const from = { x: warehouse.x - 1, z: warehouse.z + 0.7 };
    const route = islesTruckRoute(layout, harbour, from, harbour.piers[1]!);
    expect(route.at(-2)).toEqual(harbour.piers[1]!.root);
    // After leaving its own pad, it never crosses another plot's pad.
    for (let k = 2; k < route.length; k++)
      for (const point of along(route[k - 1]!, route[k]!))
        for (const plot of home.plots.filter((one) => one.key !== "warehouse"))
          expect(
            Math.max(
              Math.abs(point.x - home.x - plot.x) - (plot.w ?? 3) / 2,
              Math.abs(point.z - home.z - plot.z) - (plot.d ?? 3) / 2,
            ),
          ).toBeGreaterThan(0.1);
  });
});
