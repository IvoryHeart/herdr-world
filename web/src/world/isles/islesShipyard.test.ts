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
import { ISLES_PIER_LENGTH, islesHarbour } from "./islesHarbour";
import { shipyardLane } from "./islesHarbour.fixture";
import type { IslesRect } from "./islesPlaceController";
import { islesShipyardPlace } from "./islesShipyard";

/*
 * The harbour opened in place in the World view (task 6.2): its first
 * level is a notice wall on the beach at the quay's root with the hut and
 * "Another repository…", square to the camera; a phone's boards stand on
 * the wall, a desktop's beside each pier's lighthouse under a camera that
 * looks down over the piers, none overlapping as the camera sees them; walking a pier places every station on that pier, square to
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

/**
 * A rectangle's span up the screen, from `origin` (the frame), as a camera
 * pitched `pitch` down from inland, looking out to sea, sees it: higher is
 * up, farther out to sea is up too.
 */
function upward(
  rect: IslesRect,
  origin: { x: number; y: number; z: number },
  pitch: number,
) {
  const out =
    (rect.x - origin.x) * Math.cos(harbour.angle) +
    (rect.z - origin.z) * Math.sin(harbour.angle);
  const v = (rect.y - origin.y) * Math.cos(pitch) + out * Math.sin(pitch);
  const half = (rect.h / 2) * Math.cos(pitch);
  return { y0: v - half, y1: v + half };
}
const overlaps = (
  a: IslesRect,
  b: IslesRect,
  origin: { x: number; y: number; z: number },
  pitch: number,
) => {
  const ax = across(a, origin);
  const bx = across(b, origin);
  const ay = upward(a, origin, pitch);
  const by = upward(b, origin, pitch);
  return (
    ax.x0 < bx.x1 - 1e-9 &&
    bx.x0 < ax.x1 - 1e-9 &&
    ay.y0 < by.y1 - 1e-9 &&
    by.y0 < ay.y1 - 1e-9
  );
};

for (const phone of [false, true]) {
  const name = phone ? "a phone" : "a desktop";

  test(`${name}: the first level looks out to sea along the quay, ${phone ? "every board on its wall" : "each pier's board beside its lighthouse"}, none overlapping as the camera sees them`, () => {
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
    // As the prototype's harbour: the camera stands inland and looks out
    // to sea along the quay; the wall on the beach faces it.
    expect(Math.sin(turn)).toBeCloseTo(-Math.cos(harbour.angle), 9);
    expect(Math.cos(turn)).toBeCloseTo(-Math.sin(harbour.angle), 9);
    const wall = place.frame(1, null);
    // A phone looks at the wall square on; a desktop down over the piers.
    const pitch = wall.pitch ?? 0;
    expect(pitch > 0.5).toBe(!phone);
    const span = across(wall, wall);
    for (const { id, rect } of controls) {
      expect(rect.turn).toBe(turn);
      // Within the frame the camera settles on.
      const at = across(rect, wall);
      expect(at.x0).toBeGreaterThanOrEqual(span.x0 - 1e-9);
      expect(at.x1).toBeLessThanOrEqual(span.x1 + 1e-9);
      const up = upward(rect, wall, pitch);
      expect(up.y0).toBeGreaterThanOrEqual(-wall.h / 2 - 1e-9);
      expect(up.y1).toBeLessThanOrEqual(wall.h / 2 + 1e-9);
      for (const other of controls)
        if (other.id !== id)
          expect(overlaps(rect, other.rect, wall, pitch)).toBe(false);
    }
    const lanes = controls.filter((control) => control.id.startsWith("board:"));
    for (const [index, { rect }] of lanes.entries()) {
      const pier = harbour.piers[index]!;
      const fromHead = Math.hypot(rect.x - pier.head.x, rect.z - pier.head.z);
      if (phone) {
        // On the beach, on the wall.
        expect(rect.y - rect.h / 2).toBeGreaterThanOrEqual(0.5 - 1e-9);
        expect(fromHead).toBeGreaterThan(1.5);
      } else {
        // Beside its pier's head, beyond it from the quay.
        expect(fromHead).toBeLessThan(rect.w / 2 + 0.4);
        expect(
          Math.hypot(rect.x - pier.root.x, rect.z - pier.root.z),
        ).toBeGreaterThan(
          Math.hypot(pier.head.x - pier.root.x, pier.head.z - pier.root.z),
        );
      }
    }
    // A phone's boards stand in one column; a desktop's beside its piers,
    // a pair to a quay's place, the "+N" board alone on the wall.
    const heights = new Set(
      controls
        .filter((control) => control.id !== "hut" && control.id !== "another")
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
    // The pier's own controls and words; a desktop's Back to the harbour
    // stands apart on the beach, below.
    const back = place.controls(2, null).filter(({ id }) => id === "harbour");
    const all = [
      ...place.controls(2, null).filter(({ id }) => id !== "harbour"),
      ...place.labels!(2, null),
    ];
    expect(all.length).toBe(STATIONS.length + 3 + 5);
    if (phone) expect(back).toEqual([]);
    else {
      expect(back).toHaveLength(1);
      const [harbourBack] = back;
      expect(harbourBack!.text).toBe("▾ Back to the harbour");
      expect(harbourBack!.down).toBe(true);
      const { rect } = harbourBack!;
      const along =
        (rect.x - pier.root.x) * dir.x + (rect.z - pier.root.z) * dir.z;
      const side =
        -(rect.x - pier.root.x) * dir.z + (rect.z - pier.root.z) * dir.x;
      // By the pier's root, on the side its ships lie, past the berths.
      expect(Math.abs(along)).toBeLessThan(1);
      const ship = place
        .controls(2, null)
        .find(({ id }) => id.startsWith("ship:"))!.rect;
      const shipSide =
        -(ship.x - pier.root.x) * dir.z + (ship.z - pier.root.z) * dir.x;
      expect(Math.sign(side)).toBe(Math.sign(shipSide));
      expect(Math.abs(side)).toBeGreaterThan(Math.abs(shipSide));
    }
    for (const { rect } of all) {
      // Its width runs along the pier.
      expect(Math.cos(rect.turn!)).toBeCloseTo(dir.x, 9);
      expect(-Math.sin(rect.turn!)).toBeCloseTo(dir.z, 9);
      // Between the quay and the pier's head, within a metre of it.
      const along =
        (rect.x - pier.root.x) * dir.x + (rect.z - pier.root.z) * dir.z;
      expect(along).toBeGreaterThan(-1);
      expect(along).toBeLessThan(ISLES_PIER_LENGTH + 0.4);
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
    // The harbour draws the walked pier alone; the harbour itself, none.
    expect(place.drawing.pier).toBe(pier.repo);
    expect(
      islesShipyardPlace(shared(), harbour, null, art, drawn, phone).drawing
        .pier,
    ).toBeUndefined();
    // Words never overlap one another.
    const origin = { x: pier.root.x, y: 0, z: pier.root.z };
    const words = place.labels!(2, null).filter(
      (label) => label.id !== "note:head" && label.id !== "lamp",
    );
    for (const one of words)
      for (const other of words)
        if (one.id !== other.id)
          expect(overlaps(one.rect, other.rect, origin, 0)).toBe(false);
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
