import type { CSSProperties, ReactNode } from "react";
import { PULL_REQUEST_BAYS } from "../../../../shared/worldSources";
import { WAREHOUSE_BAY_COLORS } from "../places/warehouse/model";
import type {
  WarehouseControl,
  WarehouseFit,
  WarehouseInPlace,
  WarehouseSpot,
} from "../places/warehouse/useWarehouseInPlace";
import { warehouseCampus } from "../spatial/civicCampus";
import type { RoomOpening } from "../spatial/makeRoom";
import {
  ISLES_CAMPUS_FLOOR,
  ISLES_CAMPUS_WALL,
  IslesCampusBuilder,
  type IslesCampusParts,
  islesCampusPlates,
} from "./islesCampus";
import { type IslesKit, lit } from "./islesKit";
import type {
  IslesCampusPlace,
  IslesInPlaceControl,
  IslesInPlaceLabel,
} from "./islesPlaceController";
import "./islesCivicInside.css";

/**
 * The Warehouse opened in place in the World view (world-view design D6,
 * D7), on one floor (spatial/civicCampus.ts `warehouseCampus`): the six bays
 * side by side, each with its rails and back wall in its colour and a crate
 * per pull request on its floor, striped in its repository's colour; the
 * repositories' signs on the lane before them; and at the gate a truck per
 * merged day, loaded with what was merged, the open day's list in the yard
 * before it. A phone stands the bays that hold something of the one
 * repository on show behind one another. The shared model
 * (places/warehouse/useWarehouseInPlace.tsx) owns every word and page; this
 * view only places them.
 */

/** Rows a bay shows of each repository on show, on a desktop. */
const ROOM = 2;
/** Crates a phone's bays show together, and a bay at most. */
const PHONE_ROWS = 10;
const UNKNOWN = "#6b7a8f";
/** The repositories' names over the bays', from middle to middle, in metres. */
const NAMES_APART = 0.7;

const wood = lit("#b9834f");
const woodD = lit("#8a5f38");
const iron = lit("#3a3f46");

/**
 * How much the floor holds: on a desktop four repositories a page, two
 * crates a bay each; on a phone one repository, as many a bay as keep the
 * whole of it in reach.
 */
export function islesWarehouseFit(phone: boolean): WarehouseFit {
  return {
    atOnce: phone ? 1 : 4,
    dayRows: 4,
    heads: !phone,
    oneFloor: true,
    storeys: (counts) =>
      counts.map((lanes) => {
        const held = PULL_REQUEST_BAYS.map((bay, b) => ({
          bay,
          count: lanes[b] ?? 0,
        })).filter(({ count }) => !phone || count > 0);
        const need = (room: number) =>
          held.reduce((sum, { count }) => sum + Math.min(count, room), 0);
        let room = phone ? PHONE_ROWS : ROOM;
        while (phone && room > 1 && need(room) > PHONE_ROWS) room -= 1;
        return {
          room,
          lanes: held.map(({ bay, count }) => ({
            bay,
            more: count > room,
            head: phone,
          })),
        };
      }),
  };
}

const stateColour = (look: string) =>
  WAREHOUSE_BAY_COLORS[look as keyof typeof WAREHOUSE_BAY_COLORS] ?? UNKNOWN;

/** A crate `w` wide: planks, its repository's stripe, its state's mark. */
function crate(
  k: IslesKit,
  w: number,
  d: number,
  stripe: string,
  mark: string,
) {
  const h = 0.62;
  k.box(w + 0.1, 0.1, d + 0.06, woodD, 0, 0.05, 0);
  k.box(w, h, d, wood, 0, 0.1 + h / 2, 0);
  for (const z of [-0.32, 0.32])
    k.box(w + 0.02, 0.03, 0.07, woodD, 0, 0.11 + h, d * z);
  for (const [x, colour] of [
    [-w / 2 + 0.16, stripe],
    [w / 2 - 0.16, mark],
  ] as const) {
    k.box(0.2, 0.04, d + 0.03, lit(colour), x, 0.12 + h, 0);
    k.box(0.2, h, 0.04, lit(colour), x, 0.1 + h / 2, d / 2);
  }
}

/** A day's truck, its cab to the gate, loaded with a crate per merge. */
function truck(k: IslesKit, count: number, scale: number) {
  const t = k.grp();
  t.scale.setScalar(scale);
  for (const x of [-0.95, 0.95])
    for (const z of [-1.3, -0.6, 1.35])
      k.cyl(0.26, 0.26, 0.22, 10, iron, x, 0.26, z, t).rotation.z = Math.PI / 2;
  k.box(2.1, 0.16, 3.1, iron, 0, 0.5, -0.55, t);
  for (const x of [-1, 1])
    k.box(0.08, 0.34, 3.1, lit("#3d6fa0"), x, 0.72, -0.55, t);
  k.box(2.1, 0.34, 0.08, lit("#3d6fa0"), 0, 0.72, -2.08, t);
  k.box(1.96, 1.25, 1.05, lit("#e8e2d2"), 0, 1.0, 1.55, t);
  k.box(1.98, 0.16, 1.07, lit("#3d6fa0"), 0, 0.62, 1.55, t);
  k.box(1.6, 0.5, 0.05, lit("#7fa9c4"), 0, 1.2, 2.09, t);
  for (const x of [-0.75, 0.75])
    k.box(0.26, 0.16, 0.05, lit("#ffe9a8"), x, 0.72, 2.1, t);
  for (let n = 0; n < Math.min(count, 6); n++)
    k.box(
      0.82,
      0.7,
      0.8,
      n % 2 ? wood : lit("#c8945c"),
      n % 2 ? 0.46 : -0.46,
      0.94,
      -1.62 + Math.floor(n / 2) * 0.92,
      t,
    );
}

/** Draws the bays, their crates, the lane, the trucks and the yard. */
function drawWarehouse(
  plan: ReturnType<typeof warehouseCampus>,
  bays: readonly (typeof PULL_REQUEST_BAYS)[number][],
  crates: readonly { x: number; z: number; stripe: string; mark: string }[],
  days: readonly number[],
  phone: boolean,
): IslesCampusParts {
  const build = new IslesCampusBuilder();
  const y = ISLES_CAMPUS_FLOOR;
  build.garden(plan.w, plan.d);
  build.hedge(plan.w, plan.d);
  bays.forEach((bay, i) => {
    const at = plan.zones[i]!;
    const colour = WAREHOUSE_BAY_COLORS[bay];
    const back = at.z - at.d / 2;
    build.box(at.w, y, at.d, 0xd9c3a0, at.x, 0, at.z);
    build.box(at.w + 0.06, ISLES_CAMPUS_WALL + y, 0.1, 0xb8674e, at.x, 0, back);
    build.box(at.w + 0.1, 0.32, 0.16, colour, at.x, ISLES_CAMPUS_WALL, back);
    for (const side of [-1, 1])
      build.box(
        0.07,
        y + 0.16,
        at.d,
        colour,
        at.x + (side * at.w) / 2,
        0,
        at.z,
      );
  });
  // The lane and the yard, paved, with dashes where the trucks leave.
  const { lane, yard } = plan;
  build.box(plan.floor.w, 0.06, lane.d, 0xd6cdbb, 0, 0, lane.z);
  const trucks = plan.truck(0).z;
  const from = lane.z + lane.d / 2;
  const to = yard.z + yard.d / 2;
  build.box(yard.w, 0.05, to - from, 0x8d9095, 0, 0, (from + to) / 2);
  build.path(0, to, 0, plan.d / 2);
  for (let i = 0; i <= 7; i++)
    build.box(
      0.05,
      0.055,
      yard.z - yard.d / 2 - from - 0.2,
      0xe2b93b,
      ((i - 3.5) * plan.floor.w) / 7,
      0.005,
      trucks,
    );
  for (const { x, z, stripe, mark } of crates)
    build.kit(x, y, z, (k) =>
      crate(k, phone ? 11 : 4.7, phone ? 1.3 : 1, stripe, mark),
    );
  days.slice(0, 7).forEach((count, i) => {
    const at = plan.truck(i);
    build.kit(at.x, 0.05, at.z, (k) => truck(k, count, phone ? 0.78 : 1));
  });
  return build.parts;
}

/** Each bay's lines, in order: the repositories' rows, then their "+N more". */
function bayLines(controls: readonly WarehouseControl[], phone: boolean) {
  const lines = new Map<string, number>();
  const next = new Map<number, number>();
  const line = ({ spot }: WarehouseControl) =>
    spot.at === "row"
      ? { ...spot, key: `row:${spot.storey}:${spot.lane}:${spot.row}` }
      : // A phone pages a bay from the right end of its name.
        spot.at === "more" && !phone
        ? { ...spot, row: 99, key: `more:${spot.storey}:${spot.lane}` }
        : null;
  for (const spot of controls
    .flatMap((control) => line(control) ?? [])
    .sort((a, b) => a.storey - b.storey || a.row - b.row)) {
    const n = next.get(spot.lane) ?? 0;
    next.set(spot.lane, n + 1);
    lines.set(spot.key, n);
  }
  return { lines, rows: (lane: number) => next.get(lane) ?? 0 };
}

/** The Warehouse opened in place from `building` (islesCampusBase). */
export function islesWarehousePlace(
  shared: WarehouseInPlace,
  building: Pick<RoomOpening, "key" | "island" | "base">,
  phone: boolean,
): IslesCampusPlace {
  const { lines, rows } = bayLines(shared.controls(1), phone);
  const lanes = phone
    ? (islesWarehouseFit(true).storeys(shared.counts)[0]?.lanes ?? [])
    : PULL_REQUEST_BAYS.map((bay) => ({ bay }));
  const plan = warehouseCampus(
    lanes.map((_lane, i) => rows(i)),
    phone,
  );
  const { opening, plate } = islesCampusPlates(building, plan);
  const { floor, lane, yard } = plan;
  const left = -floor.w / 2;
  const tall = phone ? 0.92 : 0.53;
  /** A phone's rows of controls on the lane, a finger apart. */
  const laneRow = (n: number) => lane.z - lane.d / 2 + 0.72 + n * 1.1;
  const crateAt = (bay: number, key: string) =>
    plan.crate(bay, lines.get(key) ?? 0);
  const spotOf = (spot: WarehouseSpot) => {
    const bay = (n: number) => plan.zones[n]!;
    const name = (n: number, x: number, w: number) =>
      plate(
        bay(n).x + x,
        ISLES_CAMPUS_WALL + 0.12,
        bay(n).z - bay(n).d / 2,
        w,
        phone ? 0.7 : 0.44,
      );
    switch (spot.at) {
      case "head":
        return name(spot.bay, 0, bay(spot.bay).w - 0.3);
      case "laneHead":
        return name(spot.lane, -0.95, 3.7);
      case "more": {
        if (phone) return name(spot.lane, 1.9, 1.8);
        const at = crateAt(spot.lane, `more:${spot.storey}:${spot.lane}`);
        return plate(at.x, 0.36, at.z, 1.7, tall);
      }
      case "row": {
        const at = crateAt(
          spot.lane,
          `row:${spot.storey}:${spot.lane}:${spot.row}`,
        );
        return plate(
          at.x,
          0.36,
          at.z,
          bay(spot.lane).w - (phone ? 0.4 : 0.3),
          tall,
        );
      }
      case "sign":
        // A desktop's over the bays' own names: the map's card stands over
        // the ground before them.
        return phone
          ? plate(0, 0.1, laneRow(0), 5.6, 0.8)
          : plate(
              left + 1.6 + spot.storey * 3.2,
              ISLES_CAMPUS_WALL + 0.12 + NAMES_APART,
              floor.z - floor.d / 2,
              3.05,
              0.44,
            );
      case "floors":
        return phone
          ? plate(0, 0.1, laneRow(1), 5.6, 0.9)
          : plate(-left - 1.15, 0.1, lane.z, 2.3, 0.44);
      case "filter":
        return plate(-1.45, 0.1, laneRow(2), 2.7, 0.9);
      case "up":
        return phone
          ? plate(1.45, 0.1, laneRow(2), 2.7, 0.9)
          : plate(-left - 3.68, 0.1, lane.z, 2.6, 0.44);
      case "floorNote":
        return plate(0, 0.3, floor.z, phone ? 5.5 : 6.5, 0.6);
      case "board":
        return plate(0, 0.5, floor.z, 6, 1);
      case "dock":
        return plate(
          -left + 0.3,
          0.4,
          spot.level === 2 ? yard.z : floor.z,
          0.2,
          0.8,
        );
      case "day": {
        const at = plan.truck(spot.index);
        return plate(
          at.x,
          phone ? 0.5 : 0.62,
          at.z - (phone ? 0.6 : 0.45),
          floor.w / 7 - (phone ? 0.06 : 0.3),
          phone ? 0.9 : 0.62,
        );
      }
      case "upperTitle":
        return phone
          ? plate(0, 0.1, plan.line(0), 5.6, 0.7)
          : plate(left + 1.6, 0.1, plan.line(0.4), 2.7, 0.5);
      case "dayRow":
        return plate(
          0,
          0.1,
          plan.line(spot.index + (phone ? 1 : 0)),
          phone ? 5.4 : 8,
          tall,
        );
      case "dayMore":
        return plate(
          phone ? -1.45 : 0,
          0.1,
          plan.line(phone ? 5 : 4),
          phone ? 2.7 : 2.4,
          tall,
        );
      case "down":
        return phone
          ? plate(1.45, 0.1, plan.line(5), 2.7, 0.9)
          : plate(-left - 1.9, 0.1, plan.line(4), 3, 0.5);
    }
  };
  const pin = <T extends { spot: WarehouseSpot; content?: ReactNode }>(
    entries: readonly T[],
  ) =>
    entries.map(({ spot, ...entry }) => {
      // A crate's row carries its repository's stripe.
      const stripe =
        spot.at === "row" ? shared.art.storeys[spot.storey]?.stripe : undefined;
      return {
        ...entry,
        // The filter board docks under the path, clear of the bays.
        ...(spot.at === "board" ? { dock: "top-left" as const } : {}),
        ...(stripe
          ? {
              content: (
                <span
                  className="isles-wh-row"
                  style={{ "--stripe": stripe } as CSSProperties}
                >
                  {entry.content}
                </span>
              ),
            }
          : {}),
        rect: spotOf(spot),
      };
    });
  const first = pin(shared.controls(1)) as IslesInPlaceControl[];
  const second = pin(shared.controls(2)) as IslesInPlaceControl[];
  const firstLabels = pin(shared.labels(1)) as IslesInPlaceLabel[];
  const secondLabels = pin(shared.labels(2)) as IslesInPlaceLabel[];
  const crates = shared.art.storeys.flatMap((storey, s) =>
    storey.crates.map(({ lane, row, look }) => ({
      ...crateAt(lane, `row:${s}:${lane}:${row}`),
      stripe: storey.stripe,
      mark: stateColour(look),
    })),
  );
  const days = shared.art.dayCounts;
  const span = (z0: number, z1: number) => ({
    x: 0,
    z: (z0 + z1) / 2,
    w: floor.w + (phone ? 0.2 : 0.8),
    d: z1 - z0,
  });
  return {
    key: "warehouse",
    name: shared.name,
    hasUpper: true,
    steps: shared.steps,
    controls: (level) => (level === 2 ? second : first),
    labels: (level) => (level === 2 ? secondLabels : firstLabels),
    campus: {
      opening,
      facts: JSON.stringify([phone, lanes, crates, days]),
      draw: () =>
        drawWarehouse(
          plan,
          lanes.map(({ bay }) => bay),
          crates,
          days,
          phone,
        ),
    },
    ground: (level) =>
      level === 2
        ? span(lane.z + lane.d / 2 - 0.6, yard.z + yard.d / 2 + 0.2)
        : // The bays and their signs; the trucks before them show where the
          // screen has room, and are a pan or a step away where it has not.
          // A desktop's repositories' names take a row more behind.
          span(
            -plan.d / 2 + 0.8 - (phone ? 0 : NAMES_APART),
            lane.z + lane.d / 2,
          ),
  };
}
