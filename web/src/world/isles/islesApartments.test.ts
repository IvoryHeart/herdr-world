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
  lobbyBoard,
} from "./islesApartments";

/*
 * Apartments drawn open in the World view (task 6.2) as the prototype's
 * building: every control of the shared place stands on the building's
 * front, within its plinth, inside the level it belongs to; flats share
 * their floor without overlapping; the second level stands above the
 * building; a resident moving in redraws it.
 */

const NOW = Date.UTC(2026, 11, 3, 12);
const residents = fixtureBlockResidents(NOW);
// The prototype's block: 21.8 by 4.9 units at half scale, 2.7 m to its roof.
const building = { w: 10.9, h: 2.7, d: 2.45 };
const at = { x: 10, y: 1, z: -4 };
const dz = 0;
const asked = islesApartmentsFlatsAsked();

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
  const flats = asked.lobby();
  const control = (id: string, spot: ApartmentsSpot): ApartmentsControl => ({
    id,
    label: id,
    spot,
  });
  const first: ApartmentsControl[] = [
    {
      ...control("concierge", { at: "concierge" }),
      card: { title: "Search everyone", body: null },
    },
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
    const place = islesApartmentsPlace(
      shared(blocks, older),
      at,
      building,
      dz,
      false,
    );
    const rise = place.drawing.rise;
    for (const level of [1, 2] as const) {
      const controls = place.controls(level, null);
      // The shared place's controls, and on the second level the
      // prototype's Search everyone and Back to the complex either side of
      // the Directory.
      expect(controls.map((control) => control.id)).toEqual([
        ...shared(blocks, older)
          .controls(level)
          .map((control) => control.id),
        ...(level === 2 ? ["search", "complex"] : []),
      ]);
      for (const { id, rect } of controls) {
        // On the front, within the plinth.
        expect(rect.z).toBeCloseTo(at.z + 2.3 / 2, 9);
        expect(Math.abs(rect.x - at.x) + rect.w / 2).toBeLessThanOrEqual(
          building.w / 2 + EPS,
        );
        const bottom = rect.y - rect.h / 2;
        const top = rect.y + rect.h / 2;
        expect(bottom).toBeGreaterThanOrEqual(at.y - EPS);
        if (id.startsWith("plate:")) continue;
        // The second level's days all stand above the building, grown as
        // Town grows its block (owner try 6, item 9).
        if (level === 1)
          expect(top).toBeLessThanOrEqual(at.y + building.h + EPS);
        else {
          expect(bottom).toBeGreaterThanOrEqual(at.y + building.h - EPS);
          expect(top).toBeLessThanOrEqual(at.y + building.h + rise + EPS);
        }
      }
      // The newest day is the top floor, each older day below it (owner
      // try 6, item 9: the top floor shows the latest).
      const days = controls.filter((c) =>
        c.id.startsWith(level === 1 ? "day:0:" : "day:2:"),
      );
      expect(days.length).toBe(level === 1 ? 2 : 5);
      for (const [n, day] of days.entries())
        if (n > 0) expect(day.rect.y).toBeLessThan(days[n - 1]!.rect.y);
      // Flats on one floor sit side by side, never overlapping.
      const floors = new Map<string, { x: number; w: number }[]>();
      for (const { id, rect } of controls)
        if (id.startsWith("flat:")) {
          const floor = id.split(":").slice(0, 3).join(":");
          floors.set(floor, [...(floors.get(floor) ?? []), rect]);
        }
      expect(floors.size).toBeGreaterThan(0);
      // A resident's tag is a third of a storey's height (the rise between
      // two floors' tags), as the prototype's, so its name reads in the
      // prototype's type.
      const ys = [
        ...new Set(
          controls
            .filter(({ id }) => id.startsWith("flat:"))
            .map(({ rect }) => Math.round(rect.y * 1000) / 1000),
        ),
      ].sort((a, b) => a - b);
      const storey = Math.min(...ys.slice(1).map((y, n) => y - ys[n]!));
      expect(Number.isFinite(storey)).toBe(true);
      for (const { id, rect } of controls)
        if (id.startsWith("flat:"))
          expect(rect.h * 3).toBeGreaterThanOrEqual(storey - EPS);
      for (const flats of floors.values()) {
        const sorted = [...flats].sort((a, b) => a.x - b.x);
        for (let n = 1; n < sorted.length; n++)
          expect(sorted[n - 1]!.x + sorted[n - 1]!.w / 2).toBeLessThanOrEqual(
            sorted[n]!.x - sorted[n]!.w / 2 + EPS,
          );
      }
    }
    // Back to the complex steps down, standing just right of the Directory.
    const second = place.controls(2, null);
    const directory = second.find((one) => one.id === "directory")!.rect;
    const complex = second.find((one) => one.id === "complex")!;
    expect(complex.text).toBe("▾ Back to the complex");
    expect(complex.down).toBe(true);
    expect(complex.rect.y).toBe(directory.y);
    expect(complex.rect.x).toBeGreaterThan(directory.x);
    expect(complex.rect.x - directory.x).toBeLessThan(directory.w);
    // Search everyone opens the concierge's search, just left of it.
    const search = second.find((one) => one.id === "search")!;
    expect(search.card).toBe(
      place.controls(1, null).find((one) => one.id === "concierge")!.card,
    );
    expect(search.rect.y).toBe(directory.y);
    expect(search.rect.x).toBeLessThan(directory.x);
    expect(directory.x - search.rect.x).toBeLessThan(directory.w);
    // The camera frames the second level above the first.
    expect(place.frame(2, null).y).toBeGreaterThan(place.frame(1, null).y);
  });
}

test("a resident moving in, or a block growing, redraws the building", () => {
  const draw = (perFloor: number, older: number) =>
    islesApartmentsPlace(
      shared([block("h0", 2, perFloor)], block("h0", older, 3)),
      at,
      building,
      dz,
      false,
    ).drawing;
  const empty = draw(0, 4);
  expect(empty.art?.inside).toBeDefined();
  expect(empty.art?.upper).toBeDefined();
  expect(draw(0, 4).facts).toBe(empty.facts);
  expect(draw(2, 4).facts).not.toBe(empty.facts);
  // More older days than its own two floors and the four grown above
  // grow the building upward.
  expect(draw(0, 8).rise).toBeGreaterThan(empty.rise);
});

test("a phone's older floors keep the path's Back, without Back to the complex or Search everyone", () => {
  const older = block("h0", 5, 4);
  const place = islesApartmentsPlace(
    shared([block("h0", 2, 3)], older),
    at,
    building,
    dz,
    true,
  );
  expect(
    place
      .controls(2, null)
      .some((control) => control.id === "complex" || control.id === "search"),
  ).toBe(false);
});

test("the residents board is as tall as its rows, hung from under the ceiling, its foot above the concierge's head", () => {
  const foot = ([, y, , h]: [number, number, number, number]) => y - h / 2;
  const top = ([, y, , h]: [number, number, number, number]) => y + h / 2;
  for (const phone of [true, false]) {
    const one = lobbyBoard(1, phone);
    const four = lobbyBoard(4, phone);
    // One harness, a short board; more, a taller one, from the same top.
    expect(four[3]).toBeGreaterThan(one[3]);
    expect(top(four)).toBeCloseTo(top(one), 9);
    // Never down over the concierge: a phone's camera stands closer.
    for (const rows of [1, 2, 4, 8])
      expect(foot(lobbyBoard(rows, phone))).toBeGreaterThanOrEqual(
        (phone ? 1.95 : 1.75) - 1e-9,
      );
  }
  // A phone's one-harness board leaves his face clear by a hand's width.
  expect(foot(lobbyBoard(1, true))).toBeGreaterThan(2.3);
});
