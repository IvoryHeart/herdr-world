import { expect, test } from "bun:test";
import type { ApartmentBlock } from "../../../../shared/apartmentBlocks";
import type {
  ApartmentsControl,
  ApartmentsInPlace,
  ApartmentsSpot,
} from "../places/apartments/useApartmentsInPlace";
import { fixtureBlockResidents } from "../testing/apartmentsFixture";
import { apartmentsCampus, zoneOf } from "../spatial/civicCampus";
import {
  islesApartmentsFlatsAsked,
  islesApartmentsPlace,
} from "./islesApartments";
import { ISLES_GROUND } from "./islesPlaces";
import { campusBuilding, onCampus, overlapping } from "./islesCampus.fixture";

/*
 * Apartments opened on one floor in the World view (task 6.2, world-view
 * design D7): every control of the shared place stands on its campus, in the
 * lane, day or lobby it belongs to; no words lie over others; the newest day
 * is nearest the gate; a resident moving in redraws it.
 */

const NOW = Date.UTC(2026, 11, 3, 12);
const residents = fixtureBlockResidents(NOW);
const building = campusBuilding("apartments");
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

for (const phone of [false, true])
  for (const count of phone ? [1] : [1, 2, 4]) {
    const width = phone ? "phone" : "desktop";
    test(`with ${count} harness(es) on a ${width}, every control stands in its own lane, day or lobby`, () => {
      const blocks = Array.from({ length: count }, (_, n) =>
        block(`h${n}`, 2, 3),
      );
      const older = block("h0", 6, 3);
      const read = shared(blocks, older);
      const place = islesApartmentsPlace(read, building, phone);
      const plan = apartmentsCampus(count, phone);
      for (const level of [1, 2] as const) {
        const controls = place.controls(level, null);
        // The shared place's controls, and beside a desktop's older days the
        // concierge's search and the way back.
        expect(controls.map((control) => control.id)).toEqual([
          ...read.controls(level).map((control) => control.id),
          ...(level === 2 && !phone ? ["search", "complex"] : []),
        ]);
        for (const { id, rect } of controls) {
          const at = onCampus(place, rect);
          const [kind, first, second] = id.split(":");
          const zone =
            kind === "concierge" || kind === "board"
              ? "lobby"
              : kind === "plate" || (level === 1 && first !== undefined)
                ? `lane:${first}`
                : kind === "day" || kind === "flat"
                  ? `older:${second}`
                  : null;
          const room = zone ? zoneOf(plan, zone) : { x: 0, z: 0, ...plan };
          expect(Math.abs(at.x - room.x) + rect.w / 2).toBeLessThanOrEqual(
            room.w / 2 + EPS,
          );
          expect(Math.abs(at.z - room.z)).toBeLessThanOrEqual(room.d / 2 + EPS);
          expect(rect.y).toBeGreaterThan(ISLES_GROUND);
        }
        // No tag, plate or button lies over another on the screen, whatever
        // floor or lane it belongs to.
        expect({
          level,
          over: overlapping(
            place,
            [...controls, ...place.labels!(level, null)],
            phone,
          ),
        }).toEqual({ level, over: [] });
        // The newest day is nearest the gate, each older one no nearer.
        const days = controls
          .filter((one) => one.id.startsWith(level === 1 ? "day:0:" : "day:2:"))
          .map((one) => onCampus(place, one.rect).z);
        expect(days.length).toBe(level === 1 ? 2 : 6);
        for (const [n, z] of days.entries())
          if (n > 0) expect(z).toBeLessThanOrEqual(days[n - 1]! + EPS);
        expect(days.at(-1)!).toBeLessThan(days[0]!);
        // A resident's tag holds its name and time.
        for (const { id, rect } of controls)
          if (id.startsWith("flat:")) {
            expect(rect.w).toBeGreaterThan(1.2);
            expect(rect.h).toBeGreaterThan(0.4);
          }
      }
      const second = place.controls(2, null);
      const search = second.find((one) => one.id === "search");
      const complex = second.find((one) => one.id === "complex");
      if (phone) expect([search, complex]).toEqual([undefined, undefined]);
      else {
        // Search everyone opens the concierge's search, left of the way back.
        expect(search!.card).toBe(
          place.controls(1, null).find((one) => one.id === "concierge")!.card,
        );
        expect(complex!.text).toBe("Back to the lobby");
        expect(complex!.down).toBe(true);
        expect(complex!.rect.z).toBe(search!.rect.z);
        expect(complex!.rect.x).toBeGreaterThan(search!.rect.x);
      }
      // The second level is the same campus, framed on the older days behind.
      expect(place.ground(2, null).z).toBeLessThan(place.ground(1, null).z);
      expect(place.labels!(2, null).map((label) => label.id)).toEqual([
        "grown",
      ]);
    });
  }

test("a resident moving in, or an older day, redraws the campus on the same ground", () => {
  const draw = (perFloor: number, older: number) =>
    islesApartmentsPlace(
      shared([block("h0", 2, perFloor)], block("h0", older, 3)),
      building,
      false,
    ).campus;
  const empty = draw(0, 4);
  expect(draw(0, 4).facts).toBe(empty.facts);
  expect(draw(2, 4).facts).not.toBe(empty.facts);
  expect(draw(0, 6).facts).not.toBe(empty.facts);
  // Nothing beside it moves when a directory's page holds more days.
  expect(draw(0, 6).opening).toEqual(empty.opening);
});

test("with no harness yet, the lobby stands and no lane does", () => {
  for (const phone of [false, true]) {
    const place = islesApartmentsPlace(shared([], null), building, phone);
    expect(place.controls(1, null).map((one) => one.id)).toEqual([
      "concierge",
      "board",
    ]);
    expect(place.controls(2, null)).toEqual([]);
    const parts = (blocks: ApartmentBlock[]) =>
      islesApartmentsPlace(shared(blocks, null), building, phone).campus.draw()
        .lit.length;
    // On the same ground; a harness's lane, even with every bed made, adds.
    expect(parts([])).toBeGreaterThan(0);
    expect(parts([block("h0", 2, 0)])).toBeGreaterThan(parts([]) + 20);
  }
});

test("the residents board is as tall as its rows, up to four", () => {
  const board = (rows: number) =>
    islesApartmentsPlace(
      shared(
        Array.from({ length: rows }, (_, n) => block(`h${n}`, 2, 3)),
        null,
      ),
      building,
      false,
    )
      .controls(1, null)
      .find((one) => one.id === "board")!.rect;
  const tall = [1, 2, 4].map((rows) => board(rows).h);
  expect(tall[1]!).toBeGreaterThan(tall[0]!);
  expect(tall[2]!).toBeGreaterThan(tall[1]!);
  for (const rows of [1, 2, 4]) {
    // It stands on the lobby's floor, whatever its height.
    const { y, h } = board(rows);
    const one = board(1);
    expect(y - h / 2).toBeCloseTo(one.y - one.h / 2, 9);
  }
});
