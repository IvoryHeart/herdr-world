import { expect, test } from "bun:test";
import { CAMPUS_MARGIN, officeCampus, universityCampus } from "./campus";
import { roomOverlap } from "./makeRoom";

const schools = (n: number) => Array.from({ length: n }, (_, k) => `h${k}`);

test("the University has its hall at the gate and a school per harness behind it, none overlapping, inside its garden", () => {
  for (const phone of [false, true])
    for (const n of [0, 1, 2, 4, 5, 8]) {
      const campus = universityCampus(schools(n), phone);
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

test("the schools wrap to the screen: three across, two for up to four, one on a phone", () => {
  const across = (n: number, phone: boolean) =>
    new Set(
      universityCampus(schools(n), phone)
        .zones.slice(0, n)
        .map((z) => z.x),
    ).size;
  expect(across(8, false)).toBeGreaterThanOrEqual(3);
  expect(across(4, false)).toBe(2);
  expect(across(8, true)).toBe(1);
});

test("an office lays Town's rows on its floor, the first row at the back, left to right", () => {
  const office = officeCampus([5, 5, 4]);
  expect(office.desk(0, 0).z).toBeLessThan(office.desk(1, 0).z);
  expect(office.desk(0, 0).x).toBeLessThan(office.desk(0, 1).x);
  // A shorter row stands in the middle.
  expect(office.desk(2, 0).x + office.desk(2, 3).x).toBeCloseTo(0, 9);
  for (const [row, count] of [5, 5, 4].entries())
    for (let slot = 0; slot < count; slot++) {
      const at = office.desk(row, slot);
      expect(Math.abs(at.x)).toBeLessThan(office.floor.w / 2);
      expect(Math.abs(at.z)).toBeLessThan(office.floor.d / 2);
    }
});
