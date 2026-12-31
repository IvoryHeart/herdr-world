import { expect, test } from "bun:test";
import type { Campus } from "./campus";
import {
  APARTMENT_FLATS,
  APARTMENT_OLDER,
  APARTMENT_ROWS,
  apartmentsCampus,
  LIBRARY_SHELVES,
  libraryCampus,
  observatoryCampus,
  POST_COUNTERS,
  postCampus,
  warehouseCampus,
  zoneOf,
} from "./civicCampus";

/*
 * The civic buildings' ground plans (world-view design D7): a zone per real
 * thing, none over another, all inside the garden, the gate in front.
 */

const EPS = 1e-9;

/** No zone overlaps another or leaves the campus's garden. */
function apart({ w, d, zones }: Campus) {
  for (const [i, a] of zones.entries()) {
    expect(Math.abs(a.x) + a.w / 2).toBeLessThanOrEqual(w / 2 - 1.6 + EPS);
    expect(Math.abs(a.z) + a.d / 2).toBeLessThanOrEqual(d / 2 - 1.6 + EPS);
    for (const b of zones.slice(i + 1))
      expect({
        pair: [a.key, b.key],
        apart:
          Math.abs(a.x - b.x) >= (a.w + b.w) / 2 - EPS ||
          Math.abs(a.z - b.z) >= (a.d + b.d) / 2 - EPS,
      }).toEqual({ pair: [a.key, b.key], apart: true });
  }
}

test("the Post office stands its counters side by side, on a phone behind one another with yours at the gate", () => {
  const desk = postCampus(9, false);
  const phone = postCampus(9, true);
  for (const plan of [desk, phone]) {
    apart(plan);
    expect(plan.zones.map(({ key }) => key).sort()).toEqual(
      [...POST_COUNTERS].sort(),
    );
    // The first six wait at the Agents counter, each in its own place.
    const agents = zoneOf(plan, "agents");
    expect(plan.queue.length).toBe(6);
    expect(new Set(plan.queue.map(({ x, z }) => `${x}:${z}`)).size).toBe(6);
    for (const at of plan.queue) {
      expect(Math.abs(at.x - agents.x)).toBeLessThan(agents.w / 2);
      expect(Math.abs(at.z - agents.z)).toBeLessThan(agents.d / 2);
    }
  }
  expect(new Set(desk.zones.map(({ z }) => z)).size).toBe(1);
  expect(new Set(phone.zones.map(({ x }) => x)).size).toBe(1);
  expect(zoneOf(phone, "agents").z).toBe(
    Math.max(...phone.zones.map(({ z }) => z)),
  );
  expect(postCampus(0, false).queue).toEqual([]);
});

test("the Observatory has its sky chart at the back and a gauge per harness at the gate", () => {
  for (const phone of [false, true])
    for (const gauges of [[], ["a"], ["a", "b"], ["a", "b", "c"]]) {
      const plan = observatoryCampus(gauges, phone);
      apart(plan);
      const sky = zoneOf(plan, "sky");
      expect(plan.zones.length).toBe(gauges.length + 1);
      for (const key of gauges)
        expect(zoneOf(plan, key).z).toBeGreaterThan(sky.z + sky.d / 2);
      // Its horizon lies on the plaza.
      expect(Math.abs(plan.horizon - sky.z)).toBeLessThan(sky.d / 2);
      // A phone's plaza is as wide as its screen reads.
      if (phone) expect(plan.w - 3.2).toBeLessThan(6);
    }
});

test("the Warehouse has its bays side by side, on a phone behind one another, then a truck a day and the yard at the gate", () => {
  for (const phone of [false, true]) {
    const rows = phone ? [3, 1, 2] : [7, 0, 2, 1, 0, 3];
    const plan = warehouseCampus(rows, phone);
    apart(plan);
    expect(plan.zones.length).toBe(rows.length + 1);
    // Every crate lies in its bay, clear of the next.
    rows.forEach((count, bay) => {
      const zone = plan.zones[bay]!;
      for (let n = 0; n < count; n++) {
        const at = plan.crate(bay, n);
        expect(at.x).toBe(zone.x);
        expect(at.z).toBeGreaterThan(zone.z - zone.d / 2);
        expect(at.z).toBeLessThan(zone.z + zone.d / 2);
        if (n)
          expect(at.z - plan.crate(bay, n - 1).z).toBeGreaterThanOrEqual(
            0.72 - EPS,
          );
      }
    });
    // A phone arrives at its first bay.
    if (phone)
      expect(plan.zones[0]!.z).toBe(
        Math.max(...rows.map((_n, bay) => plan.zones[bay]!.z)),
      );
    const front = plan.floor.z + plan.floor.d / 2;
    for (let day = 0; day < 7; day++) {
      const at = plan.truck(day);
      expect(at.z).toBeGreaterThan(front + plan.lane.d - EPS);
      expect(at.z).toBeLessThan(plan.yard.z - plan.yard.d / 2);
      expect(Math.abs(at.x)).toBeLessThan(plan.w / 2 - 1.6);
    }
  }
  // Turning a page keeps the ground still within a step.
  expect(warehouseCampus([4, 0, 0, 0, 0, 0], false).d).toBe(
    warehouseCampus([6, 1, 0, 0, 0, 0], false).d,
  );
  // An empty floor still has its bays, or on a phone its ground.
  expect(warehouseCampus([], true).floor.d).toBeGreaterThan(1);
});

test("the Library's garden is at the gate, its wings of shelves behind, a seat for each reader", () => {
  const all = ["yours", "a", "b", "c", "d", "e", "f", "agents"];
  for (const phone of [false, true])
    for (const wings of [0, 1, 3, 4, 8])
      for (const readers of [0, 1, 7, 12]) {
        const plan = libraryCampus(all.slice(0, wings), readers, phone);
        apart(plan);
        const garden = zoneOf(plan, "garden");
        const front = garden.z + garden.d / 2;
        for (const zone of plan.zones)
          expect(zone.z + zone.d / 2).toBeLessThanOrEqual(front + EPS);
        // Every wing stands in the court that All shelves frames.
        for (const key of all.slice(0, wings)) {
          const wing = zoneOf(plan, key);
          expect(
            Math.abs(wing.x - plan.court.x) + wing.w / 2,
          ).toBeLessThanOrEqual(plan.court.w / 2 + EPS);
          expect(
            Math.abs(wing.z - plan.court.z) + wing.d / 2,
          ).toBeLessThanOrEqual(plan.court.d / 2 + EPS);
          for (let n = 0; n < LIBRARY_SHELVES; n++) {
            const shelf = plan.shelf(n);
            expect(Math.abs(shelf.x) + shelf.w / 2).toBeLessThan(wing.w / 2);
            expect(Math.abs(shelf.z)).toBeLessThan(wing.d / 2);
          }
        }
        expect(plan.seats.length).toBe(readers);
        for (const [n, at] of plan.seats.entries()) {
          expect(Math.abs(at.x - garden.x)).toBeLessThan(garden.w / 2 - 0.4);
          expect(Math.abs(at.z - garden.z)).toBeLessThan(garden.d / 2 - 0.4);
          for (const other of plan.seats.slice(n + 1))
            expect(Math.hypot(at.x - other.x, at.z - other.z)).toBeGreaterThan(
              1.5,
            );
        }
      }
});

test("Apartments stand a lane per harness behind the lobby, their older days behind them", () => {
  for (const phone of [false, true])
    for (const lanes of phone ? [0, 1] : [0, 1, 2, 3, 4]) {
      const plan = apartmentsCampus(lanes, phone);
      apart(plan);
      const lobby = zoneOf(plan, "lobby");
      const inside = (
        zone: { x: number; z: number; w: number; d: number },
        flats: { x: number; z: number }[],
      ) => {
        for (const at of flats) {
          expect(Math.abs(at.x - zone.x) + plan.size.w / 2).toBeLessThan(
            zone.w / 2,
          );
          expect(Math.abs(at.z - zone.z) + plan.size.d / 2).toBeLessThanOrEqual(
            zone.d / 2 + EPS,
          );
        }
      };
      const flats = Array.from({ length: APARTMENT_FLATS }, (_, n) => n);
      for (let i = 0; i < Math.max(1, lanes); i++) {
        const lane = zoneOf(plan, `lane:${i}`);
        expect(lane.z + lane.d / 2).toBeLessThan(lobby.z - lobby.d / 2);
        for (let row = 0; row < APARTMENT_ROWS; row++)
          inside(
            lane,
            flats.map((n) => plan.flat(i, row, n)),
          );
        // The newest day's row is the nearest the gate.
        expect(plan.flat(i, 0, 0).z).toBeGreaterThan(plan.flat(i, 1, 0).z);
      }
      for (let day = 0; day < APARTMENT_OLDER; day++) {
        const room = zoneOf(plan, `older:${day}`);
        expect(room.z + room.d / 2).toBeLessThan(
          zoneOf(plan, "lane:0").z - zoneOf(plan, "lane:0").d / 2,
        );
        inside(
          room,
          flats.map((n) => plan.older(day, n)),
        );
        if (day) {
          const newer = zoneOf(plan, `older:${day - 1}`);
          expect(room.z).toBeLessThanOrEqual(newer.z + EPS);
        }
      }
    }
});
