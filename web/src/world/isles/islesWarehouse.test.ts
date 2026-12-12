import { expect, test } from "bun:test";
import type {
  WarehouseControl,
  WarehouseInPlace,
  WarehouseLabel,
  WarehouseSpot,
} from "../places/warehouse/useWarehouseInPlace";
import type { IslesRect } from "./islesPlaceController";
import { islesWarehouseFit, islesWarehousePlace } from "./islesWarehouse";

/*
 * The Warehouse drawn open in the World view (task 6.2): the fit it gives
 * the shared model matches where it places the crates; every crate stands
 * in its storey, its lane's crates never overlap and a lane says "+N more"
 * exactly when it holds more than it shows; every control and label stands
 * on the building's front, the first level's in and over the building and
 * the second's in what grows above it. A desktop draws the prototype's
 * loading floor instead (islesWarehouseFloor.tsx): two rows a bay a storey,
 * each bay's rows one column under its head, never overlapping.
 */

const building = { w: 2.8, h: 2.2, d: 1.5 };
const at = { x: -6, y: 0.5, z: 3 };
const EPS = 1e-9;

/** Lane counts per storey: one crowded, one sparse, one empty but a lane. */
const WIDE = [
  [12, 1, 0, 4, 0, 2],
  [1, 0, 0, 0, 0, 0],
];
/** A phone shows one storey: here every lane holds crates. */
const PHONE = [[12, 1, 3, 4, 2, 2]];
let COUNTS = WIDE;

function shared(phone: boolean): WarehouseInPlace {
  COUNTS = phone ? PHONE : WIDE;
  const fit = islesWarehouseFit(building, phone);
  const storeys = fit.storeys(COUNTS);
  const control = (id: string, spot: WarehouseSpot): WarehouseControl => ({
    id,
    label: id,
    spot,
  });
  const label = (id: string, spot: WarehouseSpot): WarehouseLabel => ({
    id,
    look: "sign",
    content: id,
    spot,
  });
  const crates = storeys.flatMap((storey, s) =>
    storey.lanes.flatMap((lane, l) => {
      const count =
        COUNTS[s]![
          [
            "ready",
            "your_review",
            "failing",
            "waiting",
            "changes",
            "draft",
          ].indexOf(lane.bay)
        ]!;
      const rows = Array.from(
        { length: Math.min(count, storey.room) },
        (_, row) =>
          control(`row:${s}:${l}:${row}`, {
            at: "row",
            storey: s,
            lane: l,
            row,
          }),
      );
      return lane.more
        ? [
            ...rows,
            control(`more:${s}:${l}`, { at: "more", storey: s, lane: l }),
          ]
        : rows;
    }),
  );
  const first = [
    ...(phone ? [control("filter", { at: "filter" })] : []),
    ...crates,
    control("floors", { at: "floors" }),
    control("up", { at: "up" }),
    control("dock", { at: "dock", level: 1 }),
  ];
  const second = [
    ...Array.from({ length: 7 }, (_, index) =>
      control(`day:${index}`, { at: "day", index }),
    ),
    ...Array.from({ length: fit.dayRows }, (_, index) =>
      control(`merged:${index}`, { at: "dayRow", index }),
    ),
    control("more:day", { at: "dayMore" }),
    control("down", { at: "down" }),
    control("dock", { at: "dock", level: 2 }),
  ];
  const signs = storeys.flatMap((storey, s) => [
    label(`storey:${s}`, { at: "sign", storey: s }),
    ...storey.lanes.flatMap((lane, l) =>
      lane.head
        ? [label(`lane:${s}:${l}`, { at: "laneHead", storey: s, lane: l })]
        : [],
    ),
  ]);
  const heads = fit.heads
    ? Array.from({ length: 6 }, (_, bay) =>
        label(`head:${bay}`, { at: "head", bay }),
      )
    : [];
  return {
    name: "Warehouse",
    counts: COUNTS,
    art: {
      storeys: storeys.map((_storey, s) => ({
        repo: `example-org/r${s}`,
        stripe: "#3d7fd0",
        crates: crates
          .filter((entry) => entry.spot.at === "row" && entry.spot.storey === s)
          .map((entry) => {
            const spot = entry.spot as { lane: number; row: number };
            return { lane: spot.lane, row: spot.row, look: "ready" as const };
          }),
      })),
      dayCounts: [2, 1, 3],
    },
    controls: (level) => (level === 1 ? first : second),
    labels: (level) => [
      ...(level === 1 && !phone ? [label("board", { at: "board" })] : []),
      ...heads,
      ...signs,
      ...(level === 2 ? [label("title", { at: "upperTitle" })] : []),
    ],
    steps: () => [],
  };
}

const inside = (inner: IslesRect, outer: { y0: number; y1: number }) => {
  expect(Math.abs(inner.x - at.x) + inner.w / 2).toBeLessThanOrEqual(
    building.w / 2 + 0.2 + EPS,
  );
  expect(inner.y - inner.h / 2).toBeGreaterThanOrEqual(outer.y0 - EPS);
  expect(inner.y + inner.h / 2).toBeLessThanOrEqual(outer.y1 + EPS);
};

for (const phone of [false, true]) {
  test(`${phone ? "a phone" : "a desktop"}: the fit matches the drawing, crates stay in their lanes`, () => {
    COUNTS = phone ? PHONE : WIDE;
    const fit = islesWarehouseFit(building, phone);
    expect(COUNTS.length).toBeLessThanOrEqual(fit.atOnce);
    const storeys = fit.storeys(COUNTS);
    expect(storeys.length).toBe(COUNTS.length);
    storeys.forEach((storey, s) => {
      expect(storey.room).toBeGreaterThanOrEqual(1);
      // A desktop stands all six lanes; a phone only those with crates.
      const lanes = COUNTS[s]!.filter((count) => (phone ? count > 0 : true));
      expect(storey.lanes.length).toBe(lanes.length);
      storey.lanes.forEach((lane, l) => {
        expect(lane.more).toBe(lanes[l]! > storey.room);
        expect(lane.head).toBe(phone);
      });
    });
    const place = islesWarehousePlace(shared(phone), at, building, phone);
    const rows = place
      .controls(1, null)
      .filter((control) => control.id.startsWith("row:"));
    const byLane = new Map<string, IslesRect[]>();
    for (const { id, rect } of rows) {
      const lane = id.split(":").slice(0, 3).join(":");
      byLane.set(lane, [...(byLane.get(lane) ?? []), rect]);
    }
    expect(byLane.size).toBeGreaterThan(0);
    for (const crates of byLane.values()) {
      const sorted = [...crates].sort((a, b) => b.y - a.y);
      for (let n = 1; n < sorted.length; n++)
        expect(sorted[n]!.y + sorted[n]!.h / 2).toBeLessThanOrEqual(
          sorted[n - 1]!.y - sorted[n - 1]!.h / 2 + EPS,
        );
    }
    if (!phone) {
      // A desktop's bay cards: every row of a bay in one column under its
      // head, across the storeys, never overlapping.
      const heads = place.labels!(1, null).filter((label) =>
        label.id.startsWith("head:"),
      );
      const byBay = new Map<number, IslesRect[]>();
      for (const { id, rect } of rows) {
        const bay = Number(id.split(":")[2]);
        expect(rect.x).toBeCloseTo(heads[bay]!.rect.x, 9);
        expect(rect.y + rect.h / 2).toBeLessThanOrEqual(
          heads[bay]!.rect.y - heads[bay]!.rect.h / 2 + EPS,
        );
        byBay.set(bay, [...(byBay.get(bay) ?? []), rect]);
      }
      for (const column of byBay.values()) {
        const sorted = [...column].sort((a, b) => b.y - a.y);
        for (let n = 1; n < sorted.length; n++)
          expect(sorted[n]!.y + sorted[n]!.h / 2).toBeLessThanOrEqual(
            sorted[n - 1]!.y - sorted[n - 1]!.h / 2 + EPS,
          );
      }
      return;
    }
    // Crates of one storey never reach into another's.
    const signs = place.labels!(1, null)
      .filter((label) => label.id.startsWith("storey:"))
      .map((label) => label.rect);
    for (const { id, rect } of rows) {
      const storey = Number(id.split(":")[1]);
      expect(rect.y + rect.h / 2).toBeLessThanOrEqual(
        signs[storey]!.y - signs[storey]!.h / 2 + EPS,
      );
      const below = signs[storey + 1];
      if (below)
        expect(rect.y - rect.h / 2).toBeGreaterThanOrEqual(
          below.y + below.h / 2 - EPS,
        );
    }
  });

  test(`${phone ? "a phone" : "a desktop"}: every control and label stands on the front, in its level`, () => {
    const place = islesWarehousePlace(shared(phone), at, building, phone);
    // The camera frames the second level above the first.
    expect(place.frame(2, null).y).toBeGreaterThan(place.frame(1, null).y);
    if (!phone) {
      // A desktop's second level stands over its first: the shelf's days
      // over the loading floor's cards.
      const top = (level: 1 | 2, prefix: string) =>
        place
          .controls(level, null)
          .filter((control) => control.id.startsWith(prefix))
          .map((control) => control.rect.y);
      expect(Math.min(...top(2, "day:"))).toBeGreaterThan(
        Math.max(...top(1, "row:")),
      );
      // The filter board docks under the path, off the back wall; nothing
      // else docks.
      for (const level of [1, 2] as const)
        expect(
          place.labels!(level, null)
            .filter((label) => label.dock)
            .map((label) => [label.id, label.dock]),
        ).toEqual(level === 1 ? [["board", "top-left"]] : []);
      return;
    }
    const rise = place.drawing.rise;
    const front = at.z + building.d / 2 - 0.02;
    for (const level of [1, 2] as const) {
      const all = [
        ...place.controls(level, null),
        ...place.labels!(level, null),
      ];
      for (const { id, rect } of all) {
        expect(rect.z).toBeCloseTo(front, 9);
        if (
          level === 2 &&
          !id.startsWith("storey:") &&
          !id.startsWith("head:") &&
          !id.startsWith("lane:")
        )
          inside(rect, { y0: at.y + building.h, y1: at.y + building.h + rise });
        else if (id === "board")
          // A desktop's filter board stands over the roof.
          expect(rect.y - rect.h / 2).toBeGreaterThanOrEqual(
            at.y + building.h - EPS,
          );
        else inside(rect, { y0: at.y, y1: at.y + building.h });
      }
    }
    // The camera frames the second level above the first.
    expect(place.frame(2, null).y).toBeGreaterThan(place.frame(1, null).y);
  });
}

test("each crate shown is drawn: a phone's box and stripe, a desktop's redraw", () => {
  const empty = shared(true);
  const without = {
    ...empty,
    art: {
      ...empty.art,
      storeys: empty.art.storeys.map((storey) => ({ ...storey, crates: [] })),
    },
  };
  const crates = empty.art.storeys.reduce(
    (sum, storey) => sum + storey.crates.length,
    0,
  );
  expect(crates).toBeGreaterThan(0);
  const phoneNone = islesWarehousePlace(without, at, building, true);
  const phoneFull = islesWarehousePlace(empty, at, building, true);
  expect(
    phoneFull.drawing.inside.length - phoneNone.drawing.inside.length,
  ).toBe(crates * 2);
  // A desktop paints its crates with the prototype's art: a change of
  // crates changes what it draws.
  const wide = shared(false);
  const wideNone = islesWarehousePlace(
    {
      ...wide,
      art: {
        ...wide.art,
        storeys: wide.art.storeys.map((storey) => ({ ...storey, crates: [] })),
      },
    },
    at,
    building,
    false,
  );
  const wideFull = islesWarehousePlace(wide, at, building, false);
  expect(wideFull.drawing.art?.inside).toBeDefined();
  expect(wideFull.drawing.facts).not.toBe(wideNone.drawing.facts);
});
