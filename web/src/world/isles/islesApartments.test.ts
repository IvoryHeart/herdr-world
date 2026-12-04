import { expect, test } from "bun:test";
import type { ApartmentBlock } from "../../../../shared/apartmentBlocks";
import type {
  ApartmentsControl,
  ApartmentsInPlace,
  ApartmentsSpot,
} from "../places/apartments/useApartmentsInPlace";
import { fixtureBlockResidents } from "../testing/apartmentsFixture";
import {
  islesApartmentsFlatsAsked,
  islesApartmentsPlace,
} from "./islesApartments";

/*
 * Apartments drawn open in the World view (task 6.2): every control of the
 * shared place stands on the building's front, inside the level it belongs
 * to; flats share their floor without overlapping; the second level stands
 * above the building; each resident shown has a bed.
 */

const NOW = Date.UTC(2026, 11, 3, 12);
const residents = fixtureBlockResidents(NOW);
const building = { w: 2.8, h: 2.2, d: 2.8 };
const at = { x: 10, y: 1, z: -4 };
const asked = islesApartmentsFlatsAsked(building);

const block = (
  harness: string,
  floors: number,
  perFloor: number,
): ApartmentBlock => ({
  harness,
  count: floors * perFloor,
  floors: Array.from({ length: floors }, (_, floor) => ({
    day: `2026-12-0${3 - floor}`,
    count: perFloor,
    residents: residents.slice(floor * perFloor, (floor + 1) * perFloor),
  })),
});

function shared(
  blocks: ApartmentBlock[],
  older: ApartmentBlock | null,
): ApartmentsInPlace {
  const flats = asked.lobby(blocks.length);
  const control = (id: string, spot: ApartmentsSpot): ApartmentsControl => ({
    id,
    label: id,
    spot,
  });
  const first: ApartmentsControl[] = [
    control("concierge", { at: "concierge" }),
    control("board", { at: "board" }),
    ...blocks.flatMap((one, index) => [
      control(`plate:${index}`, { at: "plate", block: index }),
      ...one.floors.flatMap((floor, at) => [
        control(`day:${index}:${at}`, {
          at: "day",
          level: 1,
          block: index,
          floor: at,
        }),
        ...floor.residents.slice(0, flats).map((_r, flat) =>
          control(`flat:${index}:${at}:${flat}`, {
            at: "flat",
            level: 1,
            block: index,
            floor: at,
            flat,
          }),
        ),
      ]),
    ]),
  ];
  const second: ApartmentsControl[] = older
    ? [
        control("directory", { at: "directory" }),
        ...older.floors.flatMap((floor, at) => [
          control(`day:2:${at}`, { at: "day", level: 2, block: 0, floor: at }),
          ...floor.residents.slice(0, asked.upper).map((_r, flat) =>
            control(`flat:2:${at}:${flat}`, {
              at: "flat",
              level: 2,
              block: 0,
              floor: at,
              flat,
            }),
          ),
        ]),
      ]
    : [];
  return {
    name: "Apartments",
    lobby: {
      blocks,
      start: 0,
      floors: blocks.map((one) => one.floors.map((floor) => floor.residents)),
    },
    older: {
      block: older,
      index: 0,
      floors: older?.floors.map((floor) => floor.residents) ?? [],
    },
    grown: null,
    controls: (level) => (level === 2 ? second : first),
    steps: () => [],
    slot: null,
  };
}

const EPS = 1e-9;

for (const count of [1, 2, 4]) {
  test(`with ${count} block(s), every control stands on the building's front, inside its level`, () => {
    const blocks = Array.from({ length: count }, (_, n) =>
      block(`h${n}`, 2, 3),
    );
    const older = block("h0", 5, 4);
    const place = islesApartmentsPlace(shared(blocks, older), at, building);
    const rise = place.drawing.rise;
    for (const level of [1, 2] as const) {
      const controls = place.controls(level, null);
      expect(controls.length).toBe(
        shared(blocks, older).controls(level).length,
      );
      for (const { id, rect } of controls) {
        expect(rect.z).toBeCloseTo(at.z + building.d / 2 - 0.02, 9);
        expect(Math.abs(rect.x - at.x) + rect.w / 2).toBeLessThanOrEqual(
          building.w / 2 + EPS,
        );
        const bottom = rect.y - rect.h / 2;
        const top = rect.y + rect.h / 2;
        if (level === 1 || id.startsWith("plate:")) {
          expect(bottom).toBeGreaterThanOrEqual(at.y - EPS);
          expect(top).toBeLessThanOrEqual(at.y + building.h + EPS);
        } else {
          expect(bottom).toBeGreaterThanOrEqual(at.y + building.h - EPS);
          expect(top).toBeLessThanOrEqual(at.y + building.h + rise + EPS);
        }
      }
      // Flats on one floor sit side by side, never overlapping.
      const floors = new Map<string, { x: number; w: number }[]>();
      for (const { id, rect } of controls)
        if (id.startsWith("flat:")) {
          const floor = id.split(":").slice(0, 3).join(":");
          floors.set(floor, [...(floors.get(floor) ?? []), rect]);
        }
      expect(floors.size).toBeGreaterThan(0);
      for (const flats of floors.values()) {
        const sorted = [...flats].sort((a, b) => a.x - b.x);
        for (let n = 1; n < sorted.length; n++)
          expect(sorted[n - 1]!.x + sorted[n - 1]!.w / 2).toBeLessThanOrEqual(
            sorted[n]!.x - sorted[n]!.w / 2 + EPS,
          );
      }
    }
    // The camera frames the second level above the first.
    expect(place.frame(2, null).y).toBeGreaterThan(place.frame(1, null).y);
  });
}

test("every flat has a window and a bed: a resident sleeps under a blanket, an empty flat's bed is made", () => {
  const blocks = [block("h0", 2, 2)];
  const empty = islesApartmentsPlace(
    shared([block("h0", 2, 0)], null),
    at,
    building,
  );
  const full = islesApartmentsPlace(shared(blocks, null), at, building);
  const count = (
    pieces: readonly { color: number | string }[],
    color: number,
  ) => pieces.filter((piece) => piece.color === color).length;
  // One window a flat, on both floors (islesApartments.ts GLASS).
  const flats = count(empty.drawing.inside, 0x9fc3d8);
  expect(flats).toBeGreaterThanOrEqual(2);
  expect(count(full.drawing.inside, 0x9fc3d8)).toBe(flats);
  // With nobody in, every bed is made: its blanket folded (MADE).
  expect(count(empty.drawing.inside, 0xe7e1d4)).toBe(flats);
  // Each of the four residents takes a made bed and sleeps in it: its
  // blanket, head and hair in place of the folded blanket.
  expect(count(full.drawing.inside, 0xe7e1d4)).toBe(flats - 4);
  expect(full.drawing.inside.length - empty.drawing.inside.length).toBe(4 * 2);
});
