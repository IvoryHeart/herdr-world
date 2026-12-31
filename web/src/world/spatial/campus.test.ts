import { expect, test } from "bun:test";
import { CAMPUS_MARGIN, officePlan, universityCampus } from "./campus";
import { roomOverlap } from "../testing/roomOverlap";

const schools = (n: number) => Array.from({ length: n }, (_, k) => `h${k}`);

test("the University has its hall at the gate and a school per harness behind it, none overlapping, inside its garden", () => {
  for (const phone of [false, true])
    for (const n of [0, 1, 2, 4, 5, 8]) {
      const campus = universityCampus(schools(n), 5, phone);
      expect(campus.zones.map((zone) => zone.key)).toEqual([
        ...schools(n),
        "hall",
      ]);
      const hall = campus.zones.at(-1)!;
      for (const [k, zone] of campus.zones.entries()) {
        if (zone !== hall) expect(zone.z).toBeLessThan(hall.z);
        for (const other of campus.zones.slice(k + 1))
          expect(roomOverlap(zone, other)).toBe(0);
        expect(Math.abs(zone.x) + zone.w / 2).toBeLessThanOrEqual(
          campus.w / 2 - CAMPUS_MARGIN + 1e-9,
        );
        expect(Math.abs(zone.z) + zone.d / 2).toBeLessThanOrEqual(
          campus.d / 2 - CAMPUS_MARGIN + 1e-9,
        );
      }
    }
});

test("the first schools stand nearest the hall, a row of them at a time", () => {
  for (const phone of [false, true]) {
    const { zones } = universityCampus(schools(21), 5, phone);
    const rows = zones.slice(0, -1).map((zone) => zone.z);
    expect(rows).toEqual([...rows].sort((a, b) => b - a));
    expect(rows[0]).toBeGreaterThan(rows.at(-1)!);
  }
});

test("every agent in the hiring hall has its own place, wrapped to the hall's width", () => {
  for (const phone of [false, true])
    for (const places of [1, 4, 9, 20]) {
      const campus = universityCampus(schools(3), places, phone);
      const hall = campus.zones.at(-1)!;
      expect(campus.places.length).toBe(places);
      campus.places.forEach((at, n) => {
        expect(Math.abs(at.x - hall.x)).toBeLessThan(hall.w / 2 - 0.5);
        expect(Math.abs(at.z - hall.z)).toBeLessThan(hall.d / 2 - 0.4);
        for (const other of campus.places.slice(n + 1))
          expect(
            Math.abs(at.x - other.x) > 1.8 || Math.abs(at.z - other.z) > 2,
          ).toBe(true);
      });
    }
});

test("the schools wrap to the screen: three across, two for up to four, one on a phone", () => {
  const across = (n: number, phone: boolean) =>
    new Set(
      universityCampus(schools(n), 5, phone)
        .zones.slice(0, n)
        .map((z) => z.x),
    ).size;
  expect(across(8, false)).toBeGreaterThanOrEqual(3);
  expect(across(4, false)).toBe(2);
  expect(across(8, true)).toBe(1);
});

test("an office lays Town's rows on its floor, the first at the back, left to right, every desk inside its walls and apart", () => {
  // Rows of five, five and three; the second desk's tab holds two panes.
  const cells = [5, 5, 3].flatMap((across, floor) =>
    Array.from({ length: across }, (_, slot) => slot).flatMap((slot) =>
      Array.from({ length: floor === 0 && slot === 1 ? 2 : 1 }, (_, share) => ({
        floor,
        slot,
        across,
        share,
        of: floor === 0 && slot === 1 ? 2 : 1,
      })),
    ),
  );
  const office = officePlan(cells);
  expect(office.rows).toBe(3);
  const desks = office.seats.filter((seat) => seat.first);
  expect(desks.length).toBe(13);
  desks.forEach((seat, n) => {
    const next = desks[n + 1];
    if (next && next.z === seat.z)
      expect(next.desk.x - next.desk.width / 2).toBeGreaterThan(
        seat.desk.x + seat.desk.width / 2 + 0.3,
      );
    else if (next) expect(next.z).toBeGreaterThan(seat.z + 1.5);
    expect(Math.abs(seat.desk.x) + seat.desk.width / 2).toBeLessThan(
      office.floor.w / 2,
    );
    expect(Math.abs(seat.z) + 0.6).toBeLessThan(office.floor.d / 2);
  });
  // A shorter row stands in the middle.
  expect(desks[10]!.x + desks[12]!.x).toBeCloseTo(0, 9);
  // Two panes sit side by side at their one desk.
  const [a, b] = office.seats.slice(1, 3);
  expect(a!.desk).toEqual(b!.desk);
  expect(b!.x - a!.x).toBeCloseTo(0.64, 9);
  expect([a!.first, b!.first]).toEqual([true, false]);
});

test("a tab of many panes keeps to a desk three monitors wide", () => {
  const office = officePlan(
    Array.from({ length: 9 }, (_, share) => ({
      floor: 0,
      slot: 0,
      across: 1,
      share,
      of: 9,
    })),
  );
  expect(office.seats[0]!.desk.width).toBeCloseTo(1.92, 9);
  expect(office.floor.w).toBeLessThan(4);
});
