import { expect, test } from "bun:test";
import { townCivicSigns } from "./townCivicSigns";
import {
  layoutTown,
  TOWN_SHAPES,
  TOWN_TILE as T,
  type TownInput,
  type TownLayout,
} from "./townLayout";
import { type TownPlaceKey, townPlaceBoxes } from "./townPlaces";

/*
 * Hosts in buildings (towns-per-host 2.6): sections live only inside the
 * University, Library, Observatory and Apartments. With 1 or 10 hosts the
 * four buildings' art, plaques and signs are the same: each house keeps its
 * size, and the civic quarter keeps its arrangement, wherever the hosts'
 * own office buildings put the quarter's first lot.
 */

const PER_HOST: TownPlaceKey[] = [
  "university",
  "library",
  "observatory",
  "apartments",
];

/** A town of `hosts` hosts, each with one room of one desk. */
const town = (hosts: number): TownInput => ({
  hosts: Array.from({ length: hosts }, (_, i) => ({
    key: `host-${i}`,
    displayOrder: i,
  })),
  rooms: Array.from({ length: hosts }, (_, i) => ({
    key: `host-${i}/0`,
    hostKey: `host-${i}`,
    order: 0,
    deskKeys: [`host-${i}/0/0`],
  })),
});

/** The four buildings' boxes and the civic signs, from the library's corner. */
function outside(layout: TownLayout) {
  const boxes = new Map(townPlaceBoxes(layout));
  const origin = boxes.get("library")!;
  const civic = (box: { x0: number; y0: number; x1: number; y1: number }) => ({
    x0: box.x0 - origin.x0,
    y0: box.y0 - origin.y0,
    x1: box.x1 - origin.x0,
    y1: box.y1 - origin.y0,
  });
  const signs = townCivicSigns(layout, T);
  return {
    sizes: PER_HOST.map((key) => {
      const box = boxes.get(key)!;
      return [key, box.x1 - box.x0, box.y1 - box.y0];
    }),
    quarter: (["university", "library", "observatory"] as const).map((key) =>
      civic(boxes.get(key)!),
    ),
    signs: Object.entries(signs).map(([key, sign]) => [
      key,
      { ...sign, x: sign.x - origin.x0, y: sign.y - origin.y0 },
    ]),
  };
}

test.each([
  ["wide", TOWN_SHAPES.wide],
  ["portrait", TOWN_SHAPES.portrait],
  ["phone", TOWN_SHAPES.phone],
] as const)(
  "the per-host buildings' art, plaques and signs are the same with 1 and 10 hosts (%s)",
  (_, shape) => {
    const one = layoutTown(town(1), shape).layout;
    const ten = layoutTown(town(10), shape).layout;
    expect(ten.buildings).toHaveLength(10);
    const keys = townPlaceBoxes(one).map(([key]) => key);
    for (const key of PER_HOST) expect(keys).toContain(key);
    expect(outside(ten)).toEqual(outside(one));
  },
);
