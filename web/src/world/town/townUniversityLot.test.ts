import { expect, test } from "bun:test";
import { townCivicRoom } from "./townCivicRow";
import { townApartmentsLot } from "./townApartmentsLot";
import { townLandscape } from "./townLandscape";
import {
  layoutTown,
  TOWN_SHAPES,
  TownGround,
  type TownInput,
  type TownShape,
} from "./townLayout";
import { townLibraryLot, townLibraryReserve } from "./townLibraryLot";
import { townObservatoryLot } from "./townObservatoryLot";
import { townPlaceBoxes } from "./townPlaces";
import { townPostLotBeside, townPostReserve } from "./townPostLot";
import {
  TOWN_UNIVERSITY_HOUSE_ROWS,
  TOWN_UNIVERSITY_TOWER_ROWS,
  TOWN_UNIVERSITY_WIDTH,
  TOWN_UNIVERSITY_YARD_ROWS,
  townUniversityLot,
  townUniversityReserve,
} from "./townUniversityLot";

const town = (spec: Record<string, number[]>): TownInput => ({
  hosts: Object.keys(spec).map((key, displayOrder) => ({ key, displayOrder })),
  rooms: Object.entries(spec).flatMap(([hostKey, rooms]) =>
    rooms.map((desks, order) => ({
      key: `${hostKey}/${order}`,
      hostKey,
      order,
      deskKeys: Array.from(
        { length: desks },
        (_, d) => `${hostKey}/${order}/${d}`,
      ),
    })),
  ),
});

const towns: [string, TownInput, TownShape][] = [
  ["empty", town({}), TOWN_SHAPES.wide],
  ["one building", town({ a: [1] }), TOWN_SHAPES.wide],
  ["one tall building", town({ a: [3, 3, 2, 2, 1, 1] }), TOWN_SHAPES.medium],
  [
    "two streets",
    town({ a: [2], b: [1], c: [1], d: [1], e: [1] }),
    TOWN_SHAPES.wide,
  ],
  ["phone, one building", town({ a: [1] }), TOWN_SHAPES.phone],
  [
    "phone, three buildings",
    town({ a: [2], b: [1], c: [4] }),
    TOWN_SHAPES.phone,
  ],
  ["portrait, two buildings", town({ a: [6], b: [1] }), TOWN_SHAPES.portrait],
];

test.each(towns)(
  "the University stands two tiles of lawn right of the town center, its gate on the first street (%s)",
  (_, input, shape) => {
    const { layout } = layoutTown(input, shape);
    const { center } = layout;
    const lot = townUniversityLot(layout);
    const area = townUniversityReserve(lot);
    expect(lot.x).toBe(center.x + center.w + 2);
    expect(lot.w).toBe(TOWN_UNIVERSITY_WIDTH);
    // Seven building rows over four forecourt rows, its front edge on the
    // first street's pavement; a clock tower five rows tall on top.
    expect(lot.yardY - lot.y).toBe(TOWN_UNIVERSITY_HOUSE_ROWS);
    expect(lot.yardY + TOWN_UNIVERSITY_YARD_ROWS).toBe(center.street);
    expect(lot.y - lot.towerY).toBe(TOWN_UNIVERSITY_TOWER_ROWS);
    expect(lot.towerY).toBeGreaterThanOrEqual(0);
    expect(area.x1).toBeLessThanOrEqual(layout.width);
    // Clear of the post office, the library and the houses.
    expect(townPostReserve(townPostLotBeside(center)).x1).toBeLessThanOrEqual(
      area.x0,
    );
    expect(area.x1).toBeLessThanOrEqual(
      townLibraryReserve(townLibraryLot(layout)).x0,
    );
    for (const b of layout.buildings) expect(b.y).toBeGreaterThan(area.y1);
    // The house and forecourt stand on grass, with no tree or pond on them.
    for (let y = lot.y; y < lot.yardY + TOWN_UNIVERSITY_YARD_ROWS; y += 1)
      for (let x = lot.x; x < lot.x + lot.w; x += 1)
        expect(layout.ground[y * layout.width + x]).toBe(TownGround.grass);
    const land = townLandscape(layout);
    for (let y = area.y0; y < area.y1; y += 1)
      for (let x = area.x0; x < area.x1; x += 1) {
        expect(land.reserved(x, y)).toBe(0);
        expect(land.objectAt(x, y)).toBeNull();
      }
    // No street lamp stands in front of the gate.
    for (const lamp of layout.lamps)
      if (lamp.y === center.street)
        expect(lamp.x < area.x0 || lamp.x >= area.x1).toBe(true);
    // Its house is a place target.
    expect(townPlaceBoxes(layout).some(([key]) => key === "university")).toBe(
      true,
    );
  },
);

test.each(towns)(
  "the library and the observatory move right by the University's room, and nothing else moves (%s)",
  (_, input, shape) => {
    const { layout } = layoutTown(input, shape);
    const { center } = layout;
    expect(townLibraryLot(layout).x).toBe(
      center.x + center.w + townCivicRoom(["university"]) + 2,
    );
    expect(townCivicRoom(["university"])).toBe(18);
    const observatory = townObservatoryLot(layout);
    expect(observatory.x).toBeGreaterThanOrEqual(
      townLibraryReserve(townLibraryLot(layout)).x1 - 1,
    );
    // The post office still stands left of the center.
    expect(townPostLotBeside(center).x).toBeLessThan(center.x);
  },
);

test("a town keeps its first building where it stood as more join", () => {
  // The lawn for the University comes from widening the town, not from
  // shifting the houses.
  const one = layoutTown(town({ a: [1] }), TOWN_SHAPES.wide).layout;
  const two = layoutTown(town({ a: [1], b: [1] }), TOWN_SHAPES.wide).layout;
  expect(two.buildings[0]!.x).toBe(one.buildings[0]!.x);
});

test.each([
  // Where they stood before the University (main's town, measured).
  ["empty, wide", town({}), TOWN_SHAPES.wide, 53, 36],
  ["empty, phone", town({}), TOWN_SHAPES.phone, 41, 24],
  [
    "one tall building",
    town({ a: [3, 3, 2, 2, 1, 1] }),
    TOWN_SHAPES.medium,
    54,
    37,
  ],
  [
    "phone, three buildings",
    town({ a: [2], b: [1], c: [4] }),
    TOWN_SHAPES.phone,
    41,
    24,
  ],
] as const)(
  "the plaza and Apartments stand where they stood before the University (%s)",
  (_, input, shape, plazaX, apartmentsX) => {
    const { layout } = layoutTown(input, shape);
    expect(layout.plaza.x).toBe(plazaX);
    expect(townApartmentsLot(layout)?.x).toBe(apartmentsX);
  },
);
