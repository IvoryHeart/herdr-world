import { expect, test } from "bun:test";
import type {
  WarehouseControl,
  WarehouseInPlace,
  WarehouseLabel,
  WarehouseSpot,
} from "../places/warehouse/useWarehouseInPlace";
import {
  campusBuilding,
  onCampus,
  overlapping,
  underMap,
} from "./islesCampus.fixture";
import { islesWarehouseFit, islesWarehousePlace } from "./islesWarehouse";

/*
 * The Warehouse opened on one floor in the World view (task 6.2, 7c.36):
 * the fit it gives the shared model matches where it places the crates;
 * every crate lies in its own bay, no two over each other, and a bay says
 * "+N more" exactly when it holds more than it shows; the merged days stand
 * at the gate, before the bays, and nothing stands off the campus.
 */

const BUILDING = campusBuilding("warehouse");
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
  const fit = islesWarehouseFit(phone);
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

for (const phone of [false, true]) {
  const on = phone ? "a phone" : "a desktop";
  test(`${on}: the fit matches the drawing, every crate in its own bay under its name, none over another`, () => {
    COUNTS = phone ? PHONE : WIDE;
    const fit = islesWarehouseFit(phone);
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
    const place = islesWarehousePlace(shared(phone), BUILDING, phone);
    const controls = place.controls(1, null);
    const rows = controls.filter(({ id }) => id.startsWith("row:"));
    expect(rows.length).toBeGreaterThan(5);
    expect(overlapping(place, 1, phone)).toEqual([]);
    // A bay's crates in one column under its name, nearer the gate than it.
    const heads = place.labels!(1, null).filter(({ id }) =>
      id.startsWith(phone ? "lane:" : "head:"),
    );
    expect(heads.length).toBe(6);
    const bays = place.campus.opening.grown;
    for (const { id, rect } of rows) {
      const lane = Number(id.split(":")[2]);
      const at = onCampus(place, rect);
      const head = onCampus(place, heads[lane]!.rect);
      if (!phone) expect(at.x).toBeCloseTo(head.x, 9);
      expect(at.z).toBeGreaterThan(head.z);
      const next = phone ? heads[lane - 1] : undefined;
      if (next) expect(at.z).toBeLessThan(onCampus(place, next.rect).z);
      expect(Math.abs(at.x) + rect.w / 2).toBeLessThanOrEqual(bays.w / 2);
    }
  });

  test(`${on}: everything stands on the campus, the merged days and their list at the gate before the bays`, () => {
    const place = islesWarehousePlace(shared(phone), BUILDING, phone);
    const { grown } = place.campus.opening;
    for (const level of [1, 2] as const) {
      const all = [
        ...place.controls(level, null),
        ...place.labels!(level, null),
      ];
      for (const { id, rect } of all) {
        const at = onCampus(place, rect);
        expect({
          id,
          on:
            Math.abs(at.x) + rect.w / 2 <= grown.w / 2 + EPS &&
            Math.abs(at.z) <= grown.d / 2 + EPS,
        }).toEqual({ id, on: true });
      }
      expect(overlapping(place, level, phone)).toEqual([]);
      // The filter board docks under the path, off the bays; nothing else
      // docks.
      expect(
        place.labels!(level, null)
          .filter((label) => label.dock)
          .map((label) => [label.id, label.dock]),
      ).toEqual(level === 1 && !phone ? [["board", "top-left"]] : []);
    }
    const z = (level: 1 | 2, prefix: string) =>
      place
        .controls(level, null)
        .filter(({ id }) => id.startsWith(prefix))
        .map(({ rect }) => onCampus(place, rect).z);
    expect(Math.min(...z(2, "day:"))).toBeGreaterThan(
      Math.max(...z(1, "row:")),
    );
    expect(Math.min(...z(2, "merged:"))).toBeGreaterThan(
      Math.max(...z(2, "day:")),
    );
    // Each level frames its own part of that ground, controls and all.
    for (const [level, prefix] of [
      [1, "row:"],
      [2, "day:"],
      [2, "merged:"],
    ] as const) {
      const ground = place.ground(level, null);
      for (const at of z(level, prefix)) {
        expect(at).toBeGreaterThan(ground.z - ground.d / 2);
        expect(at).toBeLessThan(ground.z + ground.d / 2);
      }
    }
  });
}

test("a desktop's map card covers no repository's name, a pull request's card open or not", () => {
  COUNTS = WIDE;
  const place = islesWarehousePlace(shared(false), BUILDING, false);
  expect(underMap(place, "storey:")).toEqual([]);
  expect(underMap(place, "head:")).toEqual([]);
});

test("each crate shown is drawn, and redrawn when the crates change", () => {
  for (const phone of [false, true]) {
    const full = shared(phone);
    const none = {
      ...full,
      art: {
        ...full.art,
        storeys: full.art.storeys.map((storey) => ({ ...storey, crates: [] })),
      },
    };
    const crates = full.art.storeys.reduce(
      (sum, storey) => sum + storey.crates.length,
      0,
    );
    expect(crates).toBeGreaterThan(0);
    const drawn = islesWarehousePlace(full, BUILDING, phone).campus;
    const empty = islesWarehousePlace(none, BUILDING, phone).campus;
    expect(drawn.facts).not.toBe(empty.facts);
    const points = (campus: typeof drawn) => {
      const { lit, glow } = campus.draw();
      let sum = 0;
      for (const geometry of [...lit, ...glow]) {
        sum += geometry.getAttribute("position").count;
        geometry.dispose();
      }
      return sum;
    };
    const one = (points(drawn) - points(empty)) / crates;
    // As many boxes a crate, whichever bay it lies in.
    expect(one).toBeGreaterThan(0);
    expect(Number.isInteger(one)).toBe(true);
  }
});
