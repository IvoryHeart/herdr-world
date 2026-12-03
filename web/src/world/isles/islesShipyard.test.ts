import { expect, test } from "bun:test";
import type {
  ShipyardControl,
  ShipyardInPlace,
  ShipyardLabel,
  ShipyardPierArt,
  ShipyardSpot,
  ShipyardStation,
} from "../places/shipyard/useShipyardInPlace";
import type { TownInPlaceLevel } from "../spatial/inPlace";
import { layoutIslands } from "../spatial/islands";
import { islesHarbour } from "./islesHarbour";
import { shipyardLane } from "./islesHarbour.fixture";
import type { IslesRect } from "./islesPlaceController";
import { islesShipyardPlace } from "./islesShipyard";

/*
 * The harbour opened in place in the World view (task 6.2): its first
 * level is a notice wall on the beach at the quay's root, every board,
 * the hut and "Another repository…" on it, square to the camera and never
 * overlapping; walking a pier places every station on that pier, square to
 * a camera beside it, grows its pieces from the deck and hides the wall.
 */

const layout = layoutIslands([
  {
    key: "local",
    label: "Local",
    local: true,
    rooms: [{ key: "a", desks: 2 }],
  },
]);
/** Eight projects: six piers and the "+2" board. */
const LANES = Array.from({ length: 8 }, (_, n) => shipyardLane(n + 1));
const harbour = islesHarbour(layout, LANES)!;
const drawn = harbour.piers.length;
const STATIONS: ShipyardStation[] = [
  "board",
  "checks",
  "lighthouse",
  "mast",
  "slipway",
  "crates",
  "worlds",
];
const art: ShipyardPierArt = {
  colour: "#4f7cc9",
  planks: 3,
  crates: 4,
  lamps: ["pass", "fail"],
  worlds: { fresh: 1, stale: 1 },
  stale: false,
};

function shared(): ShipyardInPlace {
  const control = (id: string, spot: ShipyardSpot): ShipyardControl => ({
    id,
    label: id,
    spot,
  });
  const label = (id: string, spot: ShipyardSpot): ShipyardLabel => ({
    id,
    content: id,
    spot,
  });
  const first = [
    ...Array.from({ length: drawn }, (_, index) =>
      control(`board:${index}`, { at: "lane", index }),
    ),
    control("more", { at: "more" }),
    control("hut", { at: "hut" }),
    control("another", { at: "another" }),
  ];
  const second = [
    ...STATIONS.map((name) => control(name, { at: "station", name })),
    ...Array.from({ length: 3 }, (_, index) =>
      control(`ship:${index}`, { at: "ship", index }),
    ),
  ];
  return {
    name: "Shipyard",
    controls: (level: TownInPlaceLevel) => (level === 2 ? second : first),
    labels: (level: TownInPlaceLevel) =>
      level === 2
        ? [
            label("lamp", { at: "lamp" }),
            ...(["slipway", "crates", "worlds", "head"] as const).map((name) =>
              label(`note:${name}`, { at: "note", name }),
            ),
          ]
        : [label("intro", { at: "intro" })],
    steps: () => [],
  };
}

/** A rectangle's span along its own width, in metres from `origin`. */
function across(rect: IslesRect, origin: { x: number; z: number }) {
  const turn = rect.turn ?? 0;
  const along =
    (rect.x - origin.x) * Math.cos(turn) - (rect.z - origin.z) * Math.sin(turn);
  return { x0: along - rect.w / 2, x1: along + rect.w / 2 };
}

const overlaps = (
  a: IslesRect,
  b: IslesRect,
  origin: { x: number; z: number },
) => {
  const ax = across(a, origin);
  const bx = across(b, origin);
  return (
    ax.x0 < bx.x1 - 1e-9 &&
    bx.x0 < ax.x1 - 1e-9 &&
    a.y - a.h / 2 < b.y + b.h / 2 - 1e-9 &&
    b.y - b.h / 2 < a.y + a.h / 2 - 1e-9
  );
};

for (const phone of [false, true]) {
  const name = phone ? "a phone" : "a desktop";

  test(`${name}: the first level is a notice wall at the quay's root, every board on it, none overlapping`, () => {
    const place = islesShipyardPlace(
      shared(),
      harbour,
      null,
      null,
      drawn,
      phone,
    );
    const controls = place.controls(1, null);
    expect(controls.map((control) => control.id)).toEqual([
      ...Array.from({ length: drawn }, (_, index) => `board:${index}`),
      "more",
      "hut",
      "another",
    ]);
    const turn = controls[0]!.rect.turn!;
    // The wall faces the sea: the camera looks back inland along the quay.
    expect(Math.sin(turn)).toBeCloseTo(Math.cos(harbour.angle), 9);
    expect(Math.cos(turn)).toBeCloseTo(Math.sin(harbour.angle), 9);
    const wall = place.frame(1, null);
    const origin = { x: wall.x, z: wall.z };
    const span = across(wall, origin);
    for (const { id, rect } of controls) {
      expect(rect.turn).toBe(turn);
      // On the beach and within the frame the camera settles on.
      expect(rect.y - rect.h / 2).toBeGreaterThanOrEqual(0.5 - 1e-9);
      expect(rect.y + rect.h / 2).toBeLessThanOrEqual(wall.y + wall.h / 2);
      const at = across(rect, origin);
      expect(at.x0).toBeGreaterThanOrEqual(span.x0 - 1e-9);
      expect(at.x1).toBeLessThanOrEqual(span.x1 + 1e-9);
      for (const other of controls)
        if (other.id !== id)
          expect(overlaps(rect, other.rect, origin)).toBe(false);
    }
    // A desktop's boards stand in rows of four; a phone's, in one column.
    const boards = controls.filter((control) => control.id !== "hut");
    const heights = new Set(
      boards
        .filter((control) => control.id !== "another")
        .map((control) => control.rect.y.toFixed(6)),
    );
    expect(heights.size).toBe(phone ? drawn + 1 : 2);
    // The wall is drawn, with nothing grown.
    expect(place.drawing.bare).toBe(true);
    expect(place.drawing.inside.length).toBeGreaterThan(0);
    expect(place.drawing.upper).toEqual([]);
    expect(place.drawing.rise).toBe(0);
  });

  test(`${name}: a walked pier's stations stand on it, square to a camera beside it`, () => {
    const pier = harbour.piers[2]!;
    const place = islesShipyardPlace(
      shared(),
      harbour,
      pier.repo,
      art,
      drawn,
      phone,
    );
    const dir = { x: Math.cos(pier.angle), z: Math.sin(pier.angle) };
    const all = [...place.controls(2, null), ...place.labels!(2, null)];
    expect(all.length).toBe(STATIONS.length + 3 + 5);
    for (const { rect } of all) {
      // Its width runs along the pier.
      expect(Math.cos(rect.turn!)).toBeCloseTo(dir.x, 9);
      expect(-Math.sin(rect.turn!)).toBeCloseTo(dir.z, 9);
      // Between the quay and the pier's head, within a metre of it.
      const along =
        (rect.x - pier.root.x) * dir.x + (rect.z - pier.root.z) * dir.z;
      expect(along).toBeGreaterThan(-1);
      expect(along).toBeLessThan(2.6);
      const side =
        -(rect.x - pier.root.x) * dir.z + (rect.z - pier.root.z) * dir.x;
      expect(Math.abs(side)).toBeLessThan(1);
    }
    // The ships lie at their berths in order, newest out at the head.
    const ships = place
      .controls(2, null)
      .filter((control) => control.id.startsWith("ship:"))
      .map(
        ({ rect }) =>
          (rect.x - pier.root.x) * dir.x + (rect.z - pier.root.z) * dir.z,
      );
    expect(ships).toEqual([...ships].sort((a, b) => b - a));
    // The stations' pieces grow from the deck, turned along the pier, one
    // lamp per workflow on the mast; the wall hides while they stand.
    expect(place.drawing.rise).toBeGreaterThan(0);
    expect(place.drawing.upper.length).toBeGreaterThan(art.lamps.length);
    for (const piece of place.drawing.upper)
      expect(place.drawing.turn! + piece.turn!).toBeCloseTo(
        all[0]!.rect.turn!,
        9,
      );
    expect(place.frame(2, null).turn).toBeCloseTo(all[0]!.rect.turn!, 9);
    // Words never overlap one another.
    const origin = { x: pier.root.x, z: pier.root.z };
    const words = place.labels!(2, null).filter(
      (label) => label.id !== "note:head" && label.id !== "lamp",
    );
    for (const one of words)
      for (const other of words)
        if (one.id !== other.id)
          expect(overlaps(one.rect, other.rect, origin)).toBe(false);
  });
}

test("a pier that is not drawn places nothing on the second level", () => {
  const place = islesShipyardPlace(
    shared(),
    harbour,
    "example-org/elsewhere",
    art,
    drawn,
  );
  expect(place.controls(2, null)).toEqual([]);
  expect(place.drawing.upper).toEqual([]);
});
