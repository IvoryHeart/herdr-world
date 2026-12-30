import { expect, test } from "bun:test";
import { TOWN_PLAN } from "../../../../shared/townPlan";
import { townHarbourLot } from "./townHarbour";
import { layoutTown, TOWN_SHAPES, TOWN_TILE as T } from "./townLayout";
import { townPlaceBoxes } from "./townPlaces";

/** Where each place of a town of `count` hosts stands, in tiles. */
function places(count: number) {
  const hosts = Array.from({ length: count }, (_, i) => ({
    key: `host-${i}`,
    displayOrder: i,
  }));
  const { layout } = layoutTown(
    {
      hosts,
      rooms: hosts.map((host) => ({
        key: `${host.key}/0`,
        hostKey: host.key,
        order: 0,
        deskKeys: [`${host.key}/0/0`],
      })),
    },
    TOWN_SHAPES.wide,
  );
  const { center, buildings } = layout;
  const harbour = townHarbourLot(layout);
  const box = new Map<string, { x0: number; x1: number; y1: number }>(
    townPlaceBoxes(layout).map(([key, one]) => [
      key,
      { x0: one.x0 / T, x1: one.x1 / T, y1: one.y1 / T },
    ]),
  );
  box.set("center", {
    x0: center.x,
    x1: center.x + center.w,
    y1: center.street,
  });
  box.set("shipyard", {
    x0: harbour.coast,
    x1: harbour.right,
    y1: harbour.bottom,
  });
  return { box, buildings, center };
}

test.each([1, 2, 3, 4, 5, 9])(
  "a wide Town of %i hosts stands its places in the plan's order",
  (count) => {
    const { box, buildings, center } = places(count);
    const [civic, hosts, park] = TOWN_PLAN.rows;
    expect(hosts.places).toEqual(["hosts"]);
    // Left to right: the civic row, its right end, then the town's edge.
    const across = [...civic.places, ...civic.right, ...TOWN_PLAN.edge].map(
      (place) => box.get(place)!,
    );
    for (let k = 1; k < across.length; k += 1)
      expect(across[k]!.x0).toBeGreaterThanOrEqual(across[k - 1]!.x1);
    // Down: the civic row over the first street, the hosts, then the park.
    for (const place of [...civic.places, ...civic.right])
      expect(box.get(place)!.y1).toBeLessThanOrEqual(center.street);
    const top = Math.min(...buildings.map((one) => one.y));
    const bottom = Math.max(...buildings.map((one) => one.y + one.h));
    expect(top).toBeGreaterThan(center.street);
    for (const place of park.places)
      expect(box.get(place)!.y1).toBeGreaterThan(bottom);
    // The edge runs past every row.
    for (const place of TOWN_PLAN.edge)
      expect(box.get(place)!.y1).toBeGreaterThanOrEqual(bottom);
    // Nothing the plan names is missing from Town, nor the other way round.
    expect(
      [
        ...TOWN_PLAN.rows.flatMap((row) => [...row.places, ...row.right]),
        ...TOWN_PLAN.edge,
      ].sort(),
    ).toEqual([...box.keys(), "hosts"].sort() as never);
  },
);
