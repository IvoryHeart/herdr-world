import { describe, expect, test } from "bun:test";
import {
  townHarbourLot,
  townHarbourPlaced,
  townLanePierAt,
} from "./townHarbour";
import {
  TOWN_IN_PLACE_DENSITY,
  townInPlaceFrame,
  townInPlaceUpper,
  type TownBox,
} from "./townInPlace";
import { layoutTown, TOWN_SHAPES, TOWN_TILE as T } from "./townLayout";
import { TOWN_LANE_PITCH, TOWN_LANE_TOP } from "./townHarbourLot";
import { TownCamera } from "./townCamera";
import { townViewport } from "./scene/townSceneCamera";
import {
  PHONE_CELL,
  TOWN_PIER_PHONE_WIDTH,
  TOWN_PIER_GROWTH,
  TOWN_PIER_SHIPS,
  townPierBerth,
  townPierHits,
  townPierStations,
  townShipyardHarbour,
} from "./townShipyardPierArt";

const town = (shape: keyof typeof TOWN_SHAPES) =>
  layoutTown(
    {
      hosts: [{ key: "a", displayOrder: 0 }],
      rooms: [{ key: "a/0", hostKey: "a", order: 0, deskKeys: ["a/0/0"] }],
    },
    TOWN_SHAPES[shape],
  ).layout;

const inside = (box: TownBox, within: TownBox) =>
  box.x0 >= within.x0 &&
  box.x1 <= within.x1 &&
  box.y0 >= within.y0 &&
  box.y1 <= within.y1;
const overlap = (a: TownBox, b: TownBox) =>
  a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

for (const shape of ["wide", "phone"] as const)
  describe(`the harbour as a place (${shape})`, () => {
    const repos = ["example-org/a", "example-org/b", "example-org/c"];
    const lot = townHarbourPlaced(townHarbourLot(town(shape)), repos.length);
    const walk = repos.map((repo) => [repo]);
    const harbour = townShipyardHarbour(lot, walk);
    const { shape: place } = harbour;

    test("no building: no wall, the sea kept undimmed, close-up art at four art pixels per Town pixel", () => {
      expect(place.wall).toBeNull();
      expect(place.keep!.x0).toBe(lot.coast * T);
      expect(place.keep!.y0).toBe(-Infinity);
      expect(place.keep!.y1).toBe(Infinity);
      expect(place.artPixel).toBe(1 / TOWN_IN_PLACE_DENSITY);
      // The first level frames the harbour from its promenade to the map's edge.
      expect(place.box.x0).toBe(lot.streetEnd * T);
      expect(place.box.x1).toBe(lot.right * T);
      expect(harbour.lanes.length).toBe(repos.length);
    });

    test("a walked pier grows up from its lowest row over the sea only, by at most the first lane's rows", () => {
      expect(TOWN_PIER_GROWTH).toBe(TOWN_LANE_TOP);
      for (const [index, repo] of repos.entries()) {
        const pier = townLanePierAt(lot, index);
        const upper = townInPlaceUpper(place, repo)!;
        // Its own lane, where it lies, and the growth above it.
        expect(upper.x0).toBe(pier.x);
        expect(upper.x1).toBe(pier.x + pier.w);
        expect(upper.y1).toBe(harbour.lanes[index]!.y1);
        expect(upper.y1 - upper.y0).toBe((TOWN_LANE_PITCH + TOWN_LANE_TOP) * T);
        // Over the sea and within the map: never Town's lots or streets.
        expect(upper.x0).toBeGreaterThanOrEqual(lot.coast * T);
        expect(upper.x1).toBeLessThanOrEqual(lot.right * T);
        expect(upper.y0).toBeGreaterThanOrEqual(0);
        // The camera frames that pier and its boards' room, not the harbour.
        const frame = townInPlaceFrame(place, 2, repo);
        expect(frame.x0).toBe(upper.x0);
        expect(frame.y0).toBe(upper.y0);
      }
    });

    test("a repository of the +N lane walks that lane; an unknown one the first", () => {
      const more = townShipyardHarbour(lot, [["x/a"], ["x/b", "x/c"]]);
      expect(townInPlaceUpper(more.shape, "x/c")).toEqual(
        townInPlaceUpper(more.shape, "x/b"),
      );
      expect(townInPlaceUpper(more.shape, "x/unknown")).toEqual(
        townInPlaceUpper(more.shape, "x/a"),
      );
    });

    test("the stations and berths stand on the walked pier, no berth over the lighthouse", () => {
      const upper = townInPlaceUpper(place, repos[0])!;
      const stations = townPierStations(upper);
      for (const [name, box] of Object.entries(stations))
        expect({ name, inside: inside(box, upper) }).toEqual({
          name,
          inside: true,
        });
      expect(inside(stations.lamp, stations.lighthouse)).toBe(true);
      const berths = Array.from({ length: TOWN_PIER_SHIPS }, (_, index) =>
        townPierBerth(upper, index),
      );
      for (const [index, berth] of berths.entries()) {
        expect(inside(berth, upper)).toBe(true);
        for (const station of [
          stations.lighthouse,
          stations.mast,
          stations.slipway,
          stations.crates,
          stations.board,
        ])
          expect(overlap(berth, station)).toBe(false);
        for (const other of berths.slice(index + 1))
          expect(overlap(berth, other)).toBe(false);
      }
    });

    test("the harbour master's hut stands on the promenade, Another repository… after the last lane", () => {
      expect(harbour.hut.x0).toBe(lot.streetEnd * T);
      expect(harbour.hut.x1).toBe(lot.coast * T);
      expect(harbour.another.y0).toBeGreaterThan(harbour.lanes.at(-1)!.y1);
      expect(inside(harbour.another, place.box)).toBe(true);
    });
  });

describe("the harbour on a phone", () => {
  const repos = ["example-org/a", "example-org/b", "example-org/c"];
  const lot = townHarbourPlaced(townHarbourLot(town("phone")), repos.length);
  const walk = repos.map((repo) => [repo]);
  const harbour = townShipyardHarbour(lot, walk, true);

  test("the walked pier keeps no room beside it, so it fills the screen's width", () => {
    expect(harbour.shape.room).toBeUndefined();
    const frame = townInPlaceFrame(harbour.shape, 2, repos[0]);
    const upper = townInPlaceUpper(harbour.shape, repos[0])!;
    expect(frame.x0).toBe(upper.x0);
    expect(frame.x1).toBe(upper.x1);
  });

  test("the first level frames the harbour's top at its whole width, the rest panned to", () => {
    const many = townShipyardHarbour(
      townHarbourPlaced(townHarbourLot(town("phone")), 17),
      Array.from({ length: 17 }, (_, index) => [`example-org/${index}`]),
      true,
    );
    const { box } = many.shape;
    const frame = townInPlaceFrame(many.shape, 1);
    expect(frame).toEqual({ ...box, y1: box.y0 + 2 * (box.x1 - box.x0) });
    expect(frame.y1).toBeLessThan(box.y1);
    // A short harbour is framed whole.
    expect(townInPlaceFrame(harbour.shape, 1)).toEqual(harbour.shape.box);
  });

  test("each full board lies over its own lane, apart from the others and the hut", () => {
    for (const [index, board] of harbour.boards.entries()) {
      expect(inside(board, harbour.lanes[index]!)).toBe(true);
      expect(overlap(board, harbour.hutHit)).toBe(false);
      for (const other of harbour.boards.slice(index + 1))
        expect(overlap(board, other)).toBe(false);
    }
    expect(inside(harbour.hut, harbour.hutHit)).toBe(true);
    expect(overlap(harbour.another, harbour.hutHit)).toBe(false);
    expect(harbour.another.y1 - harbour.another.y0).toBeGreaterThanOrEqual(
      PHONE_CELL,
    );
  });

  test("every station and ship takes presses over its own cell of at least PHONE_CELL, centred on its art (the lighthouse on its lamp)", () => {
    const upper = townInPlaceUpper(harbour.shape, repos[0])!;
    const stations = townPierStations(upper, true);
    const hits = townPierHits(upper);
    const cells: [string, TownBox, TownBox][] = [
      ["board", hits.board, stations.board],
      ["slipway", hits.slipway, stations.slipway],
      ["crates", hits.crates, stations.crates],
      ["lighthouse", hits.lighthouse, stations.lamp],
      ["mast", hits.mast, stations.mast],
      ["worlds", hits.worlds, stations.worlds],
      ...Array.from(
        { length: TOWN_PIER_SHIPS },
        (_, index) =>
          [`ship ${index}`, hits.ship(index), townPierBerth(upper, index)] as [
            string,
            TownBox,
            TownBox,
          ],
      ),
    ];
    for (const [index, [name, cell, art]] of cells.entries()) {
      expect({
        name,
        wide: cell.x1 - cell.x0 >= PHONE_CELL,
        tall: cell.y1 - cell.y0 >= PHONE_CELL,
        within: inside(cell, upper),
        holds: holds(cell, art),
      }).toEqual({ name, wide: true, tall: true, within: true, holds: true });
      for (const [other, box] of cells
        .slice(index + 1)
        .map((c) => [c[0], c[1]] as const))
        expect({ name, other, overlap: overlap(cell, box) }).toEqual({
          name,
          other,
          overlap: false,
        });
    }
  });
});

describe("a phone's targets through Town's own camera", () => {
  const repos = ["example-org/a", "example-org/b", "example-org/c"];
  const layout = town("phone");
  const lot = townHarbourPlaced(townHarbourLot(layout), repos.length);
  const harbour = townShipyardHarbour(
    lot,
    repos.map((repo) => [repo]),
    true,
  );
  const least = (box: TownBox, z: number) =>
    Math.min(box.x1 - box.x0, box.y1 - box.y0) * z;

  // From the narrowest supported phone up, with Town's phone insets and the
  // settle margin, at the zoom the camera settles on for each screen
  // density (the crisp-zoom step can lower it).
  for (const width of [TOWN_PIER_PHONE_WIDTH, 375, 390, 430])
    for (const density of [1, 2, 3])
      test(`every pier and harbour control is a 44 px target on a ${width} px phone at ${density}x`, () => {
        const camera = new TownCamera();
        camera.reducedMotion = true;
        camera.configure(
          layout,
          townViewport(width, 844, { left: 0, right: 0 }),
        );
        const { shape } = harbour;
        const pier = camera.settleOn(
          townInPlaceFrame(shape, 2, repos[0]),
          shape.artPixel,
          density,
        );
        const hits = townPierHits(townInPlaceUpper(shape, repos[0])!);
        const cells = {
          board: hits.board,
          slipway: hits.slipway,
          crates: hits.crates,
          lighthouse: hits.lighthouse,
          mast: hits.mast,
          worlds: hits.worlds,
          ...Object.fromEntries(
            Array.from({ length: TOWN_PIER_SHIPS }, (_, index) => [
              `ship ${index}`,
              hits.ship(index),
            ]),
          ),
        };
        for (const [name, cell] of Object.entries(cells))
          expect({ name, target: least(cell, pier) >= 44 }).toEqual({
            name,
            target: true,
          });
        const top = camera.settleOn(
          townInPlaceFrame(shape, 1),
          shape.artPixel,
          density,
        );
        for (const [name, cell] of Object.entries({
          hut: harbour.hutHit,
          another: harbour.another,
          ...Object.fromEntries(
            harbour.boards.map((board, index) => [`board ${index}`, board]),
          ),
        }))
          expect({ name, target: least(cell, top) >= 44 }).toEqual({
            name,
            target: true,
          });
      });
});

/** Whether `cell` holds the middle of `art`. */
function holds(cell: TownBox, art: TownBox) {
  const x = (art.x0 + art.x1) / 2;
  const y = (art.y0 + art.y1) / 2;
  return x >= cell.x0 && x <= cell.x1 && y >= cell.y0 && y <= cell.y1;
}
