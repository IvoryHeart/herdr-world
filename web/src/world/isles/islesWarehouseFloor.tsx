import {
  PULL_REQUEST_BAY_LABELS,
  PULL_REQUEST_BAYS,
} from "../../../../shared/worldSources";
import { WAREHOUSE_BAY_COLORS } from "../places/warehouse/model";
import type {
  WarehouseControl,
  WarehouseFit,
  WarehouseInPlace,
  WarehouseLabel,
  WarehouseSpot,
} from "../places/warehouse/useWarehouseInPlace";
import { letters } from "./islesCivicArt";
import {
  type IslesKit,
  islesPrototypeFrame,
  islesPrototypeRect,
  lit,
} from "./islesKit";
import type {
  IslesInPlaceControl,
  IslesInPlaceLabel,
  IslesInPlacePlace,
} from "./islesPlaceController";
import { ISLES_GROUND } from "./islesPlaces";
import "./islesCivicInside.css";

/**
 * The Warehouse opened in place on a desktop, as the prototype draws it
 * (docs/design/world-view/prototype.html, the Warehouse's `build`,
 * `whSync`, `whLabels` and `whBuildL2`), in its units: the loading floor,
 * its back wall's six bay plaques, the crates of each bay on its pallets
 * (wooden, striped in their repository's colour, marked in their state's),
 * and the cream plinth in front where each bay's list card stands: its
 * head counting the bay, then the shared place's rows of the storeys on
 * show (each striped in its repository's colour) and their "+N more". The
 * filter board stands over the roof, the way up beside it. Upstairs, the
 * prototype's merged-this-week shelf: a plaque and crates per day, the
 * open day's list in front. The shared model (useWarehouseInPlace.tsx)
 * keeps its storeys per repository; this view only places them by bay.
 */

const P = 0.5;
const H = 3.6;
const TOP = 0.26 + H;
const L2H = 4.9;
/** The crates a bay's pallets show, as the prototype's. */
const PALLET = 6;
const CRATE = 0.7;
/** The pallets stand mid-floor, under their bays' plaques. */
const PALLET_Z = 0.2;
/** Rows a bay's card shows of each storey on show. */
const ROOM = 2;
const ROW = 0.36;
const CARD_W = 1.85;
const FRONT = 3.85;
const bayX = (i: number) => -4.83 + i * 1.933;
/** A bay's plaque on the back wall: its height and depth; its name is a label. */
const PLAQUE_Y = 2.42;
const PLAQUE_Z = -2.74;
/** Upstairs, a repository's rack: its crates' size and step, its plaque's height. */
const RACK_CRATE = 0.52;
const RACK_STEP = 0.6;
const RACK_PLAQUE = 2.95;
/** The aisles' width, shared between the repositories' racks. */
const AISLES = 11;

const concrete = lit("#a9adaf");
const brick = lit("#b0573f");
const cream = lit("#eadcbc");
const trim = lit("#f3ead6");
const pallet = lit("#9c7448");
const wood = lit("#a8774a");
const shelf = lit("#8a5a34");
const iron = lit("#3a3f46");

/**
 * The desktop's fit: four repositories' storeys a page, two rows a bay
 * each, so the floor shows every pull request's crate at once, as the
 * prototype's one loading floor does.
 */
export function islesWarehouseFloorFit(): WarehouseFit {
  return {
    atOnce: 4,
    dayRows: 4,
    heads: true,
    storeys: (counts) =>
      counts.map((lanes) => ({
        room: ROOM,
        lanes: PULL_REQUEST_BAYS.map((bay, b) => ({
          bay,
          more: (lanes[b] ?? 0) > ROOM,
          head: false,
        })),
      })),
  };
}

/** The prototype's crate: wood, its repository's stripe, its state's mark. */
function crate(
  k: IslesKit,
  x: number,
  y: number,
  z: number,
  s: number,
  stripe: string,
  mark: string | null,
) {
  k.box(s, s, s, wood, x, y + s / 2, z);
  k.box(
    s * 0.13,
    s * 0.9,
    0.012,
    lit(stripe),
    x - s * 0.27,
    y + s / 2,
    z + s / 2 + 0.006,
  );
  for (const dy of [0.12, 0.88])
    k.box(
      s * 0.98,
      s * 0.06,
      0.012,
      lit("#8a5f38"),
      x,
      y + s * dy,
      z + s / 2 + 0.004,
    );
  if (mark)
    k.box(
      s * 0.4,
      s * 0.4,
      0.012,
      lit(mark),
      x + s * 0.14,
      y + s * 0.58,
      z + s / 2 + 0.014,
    );
}

const stateColour = (look: string) =>
  WAREHOUSE_BAY_COLORS[look as keyof typeof WAREHOUSE_BAY_COLORS] ?? "#6b7a8f";

/** The loading floor: plaques, pallets, crates by bay, the plinth. */
function floor(k: IslesKit, shared: WarehouseInPlace) {
  // Six plaques on the back wall, one per bay in its colour.
  PULL_REQUEST_BAYS.forEach((bay, i) => {
    k.box(1.5, 0.4, 0.04, lit("#2a1d14"), bayX(i), PLAQUE_Y, PLAQUE_Z);
    k.box(
      1.4,
      0.06,
      0.05,
      lit(WAREHOUSE_BAY_COLORS[bay]),
      bayX(i),
      2.25,
      -2.72,
    );
  });
  // Lamps over the floor.
  for (const x of [-3.6, 0, 3.6]) {
    k.cyl(0.012, 0.012, 0.6, 4, iron, x, H - 0.05, -0.6);
    k.cyl(0.08, 0.3, 0.22, 10, lit("#2f3a33"), x, H - 0.45, -0.6);
  }
  // Brick courses on the back wall, as the prototype's brick hall.
  k.courses(11.6, H - 0.3, 0, 0.3, -2.76, undefined, "#d8b9a0");
  // Yellow lane lines between the bays, dashed down the floor.
  for (let i = 0; i < 5; i++)
    for (let z = -2.4; z < 2.6; z += 0.5)
      k.box(0.05, 0.012, 0.28, lit("#e2b93b"), bayX(i) + 0.9665, 0.27, z);
  // Pallets under each bay's two columns.
  for (let i = 0; i < 6; i++)
    for (const s of [-1, 1]) {
      const x = bayX(i) + s * 0.42;
      k.box(0.8, 0.05, 0.78, pallet, x, 0.33, PALLET_Z);
      for (const z of [-0.3, 0, 0.3])
        k.box(0.8, 0.07, 0.1, pallet, x, 0.29, PALLET_Z + z);
    }
  // Each bay's crates, from every storey on show, two columns, stacked.
  const placed = PULL_REQUEST_BAYS.map(() => 0);
  for (const storey of shared.art.storeys)
    for (const one of storey.crates) {
      const b = one.lane;
      const n = placed[b] ?? 0;
      if (n >= PALLET) continue;
      placed[b] = n + 1;
      const draft = one.look === "draft";
      const x = bayX(b) + (n % 2 ? 0.42 : -0.42);
      const y = 0.36 + Math.floor(n / 2) * (draft ? 0.46 : CRATE + 0.02);
      crate(
        k,
        x,
        y,
        PALLET_Z,
        CRATE,
        storey.stripe,
        one.look === "unknown" ? null : stateColour(one.look),
      );
    }
  // The plinth in front, cream brick, where the cards stand.
  k.box(11.9, 0.72, 0.55, cream, 0, 0.36, 3.55);
  k.box(12.1, 0.08, 0.7, trim, 0, 0.76, 3.55);
  // A pallet jack and an extinguisher.
  k.box(0.5, 0.08, 1.1, lit("#d9a441"), -5.05, 0.34, -1.6);
  k.box(0.3, 0.06, 0.06, iron, -5.05, 1.18, -0.9);
  k.cyl(0.1, 0.1, 0.5, 10, lit("#c0392b"), 5.3, 0.52, -2.6);
}

/** Upstairs: the merged-this-week shelf, a bay a day, from `base`. */
function upper(k: IslesKit, shared: WarehouseInPlace, base: number) {
  const y0 = TOP - base;
  k.box(11.6, 0.2, 5.8, concrete, 0, y0 + 0.1, -0.1);
  k.box(11.6, L2H, 0.24, brick, 0, y0 + L2H / 2, -2.9);
  for (const s of [-1, 1])
    k.box(0.24, L2H, 5.8, brick, s * 5.68, y0 + L2H / 2, -0.1);
  for (let i = 0; i < 6; i++)
    k.box(0.9, 0.5, 0.06, lit("#6f9fc8"), bayX(i), y0 + 3.55, -2.76);
  k.box(11.1, 0.08, 1.1, shelf, 0, y0 + 3.55, -1.9);
  k.box(11.1, 0.08, 1.1, shelf, 0, y0 + 3.0, -1.9);
  for (let i = 0; i <= 7; i++)
    k.box(0.08, 0.72, 1.1, shelf, -5.55 + i * 1.586, y0 + 3.3, -1.9);
  // An aisle of racking per repository on show, its crates on the beams.
  const n = Math.max(1, shared.art.storeys.length);
  const w = AISLES / n;
  shared.art.storeys.forEach((storey, i) => {
    const cx = -5.5 + w * (i + 0.5);
    for (const s of [-1, 1])
      for (const z of [-2.6, -1.2])
        k.box(
          0.07,
          2.5,
          0.07,
          lit("#3d6fa0"),
          cx + s * (w / 2 - 0.12),
          y0 + 1.45,
          z,
        );
    for (const y of [0.45, 1.2, 1.95]) {
      for (const z of [-2.6, -1.2])
        k.box(w - 0.24, 0.08, 0.07, lit("#e07a2e"), cx, y0 + y + 0.2, z);
      k.box(w - 0.3, 0.03, 1.4, lit("#b98a55"), cx, y0 + y + 0.24, -1.9);
    }
    k.box(
      0.12,
      2.5,
      0.03,
      lit(storey.stripe),
      cx - w / 2 + 0.12,
      y0 + 1.45,
      -1.16,
    );
    // Its plaque over the rack, where its sign stands (spotOf "sign").
    k.box(w - 0.5, 0.42, 0.05, lit("#2a1d14"), cx, y0 + RACK_PLAQUE, -1.18);
    k.box(
      w - 0.6,
      0.05,
      0.06,
      lit(storey.stripe),
      cx,
      y0 + RACK_PLAQUE - 0.17,
      -1.16,
    );
    const per = Math.max(1, Math.floor((w - 0.3) / RACK_STEP));
    storey.crates.slice(0, per * 3).forEach((one, c) => {
      const level = Math.floor(c / per);
      crate(
        k,
        cx - ((per - 1) * RACK_STEP) / 2 + (c % per) * RACK_STEP,
        y0 + 0.2 + [0.45, 1.2, 1.95][level]! + 0.07,
        -1.6,
        RACK_CRATE,
        storey.stripe,
        one.look === "unknown" ? null : stateColour(one.look),
      );
    });
  });
  // The sign, on top of the grown floor.
  k.box(5.4, 1.05, 0.16, lit("#1c2531"), 0, y0 + L2H + 0.6, -2.9);
  letters(
    k,
    "WAREHOUSE",
    0.13,
    0,
    y0 + L2H + 0.6,
    -2.8,
    lit("#f3ecdf"),
    undefined,
    "sans",
  );
  shared.art.dayCounts.slice(0, 7).forEach((count, i) => {
    for (let n = 0; n < Math.min(count, 4); n++)
      crate(
        k,
        -4.97 + i * 1.586 + ((n % 2) - 0.5) * 0.42,
        y0 + (n > 1 ? 3.6 : 3.04),
        -1.75,
        0.36,
        "#c8603c",
        null,
      );
  });
}

/** Where a shared spot stands on a desktop, in the prototype's units. */
function spotOf(
  lines: Map<string, number>,
  level: 1 | 2,
  racks: number,
): (spot: WarehouseSpot) => [number, number, number, number, number] {
  const card = (
    b: number,
    n: number,
  ): [number, number, number, number, number] => [
    bayX(b),
    0.98 - (n + 1) * ROW,
    FRONT,
    CARD_W,
    ROW - 0.02,
  ];
  return (spot) => {
    switch (spot.at) {
      case "head":
        return [bayX(spot.bay), 0.98, FRONT, CARD_W, ROW - 0.02];
      case "row":
        return card(
          spot.lane,
          lines.get(`row:${spot.storey}:${spot.lane}:${spot.row}`) ?? 0,
        );
      case "more":
        return card(
          spot.lane,
          lines.get(`more:${spot.storey}:${spot.lane}`) ?? 0,
        );
      case "sign": {
        // Upstairs a repository's sign is its rack's plaque.
        if (level === 1)
          // Left of the plinth, in the floor's frame (frame: level 1).
          return [-6.7, 0.62 - spot.storey * 0.42, FRONT, 1.9, 0.36];
        const w = AISLES / Math.max(1, racks);
        return [
          -AISLES / 2 + w * (spot.storey + 0.5),
          TOP + RACK_PLAQUE,
          -1.05,
          w - 0.6,
          0.36,
        ];
      }
      case "board":
        return level === 2
          ? [0, TOP + L2H + 1.9, -0.1, 11.6, 1.1]
          : [0, TOP + 1.7, -0.1, 11.6, 1.1];
      case "up":
        return [-4.35, TOP + 0.75, -0.1, 3.0, 0.4];
      case "floors":
        return [4.35, TOP + 0.75, -0.1, 3.0, 0.4];
      case "dock":
        return spot.level === 2
          ? [6.3, TOP + 2.2, FRONT, 0.3, 1.6]
          : [6.3, 1.6, FRONT, 0.3, 1.6];
      case "floorNote":
        return [0, 1.7, FRONT, 9, 0.4];
      case "upperTitle":
        return [-7.4, TOP + 3.9, -0.5, 2.4, 0.6];
      case "day":
        return [-4.97 + spot.index * 1.586, TOP + 4.55, -0.5, 1.5, 0.5];
      case "dayRow":
        return [0, TOP + 2.35 - spot.index * ROW, 2.0, 7, ROW - 0.02];
      case "dayMore":
        return [0, TOP + 2.35 - 4 * ROW, 2.0, 2.2, ROW - 0.02];
      case "down":
        return [-6.6, TOP - 0.3, 2.4, 3.2, 0.4];
      case "filter":
        return [-3.0, TOP + 2.6, -0.1, 3.0, 0.4];
      case "laneHead":
        return [bayX(spot.lane), 0.98, FRONT, CARD_W, ROW - 0.02];
    }
  };
}

/** Each bay card's lines: the storeys' rows on show, then their "+N more". */
function cardLines(controls: readonly WarehouseControl[]) {
  const next = new Map<number, number>();
  const lines = new Map<string, number>();
  const sorted = [...controls]
    .filter((c) => c.spot.at === "row" || c.spot.at === "more")
    .sort((a, b) => {
      const s = (c: WarehouseControl) =>
        c.spot.at === "row"
          ? [c.spot.storey, c.spot.row]
          : c.spot.at === "more"
            ? [c.spot.storey, 99]
            : [0, 0];
      const [as, ar] = s(a);
      const [bs, br] = s(b);
      return as! - bs! || ar! - br!;
    });
  for (const c of sorted) {
    const spot = c.spot;
    if (spot.at !== "row" && spot.at !== "more") continue;
    const n = next.get(spot.lane) ?? 0;
    next.set(spot.lane, n + 1);
    lines.set(
      spot.at === "row"
        ? `row:${spot.storey}:${spot.lane}:${spot.row}`
        : `more:${spot.storey}:${spot.lane}`,
      n,
    );
  }
  return { lines, most: Math.max(0, ...next.values()) };
}

/**
 * The Warehouse on a desktop as the World view's controller takes it: its
 * building's floor centre at `at`, its centre `dz` in front of its plot's.
 */
export function islesWarehouseFloorPlace(
  shared: WarehouseInPlace,
  at: { x: number; y: number; z: number },
  building: { w: number; h: number; d: number },
  dz: number,
): IslesInPlacePlace {
  const rect = islesPrototypeRect(at, ISLES_GROUND, dz);
  const base = (at.y + building.h - ISLES_GROUND) / P;
  const firstControls = shared.controls(1);
  const { lines, most } = cardLines(firstControls);
  const where = (level: 1 | 2) =>
    spotOf(lines, level, shared.art.storeys.length);
  const stripes = new Map(
    shared.art.storeys.map((storey, i) => [i, storey.stripe]),
  );
  const pin = <
    T extends { spot: WarehouseSpot; look?: string; content?: React.ReactNode },
  >(
    level: 1 | 2,
    entries: readonly T[],
  ) =>
    entries.map(({ spot, ...entry }) => {
      const [x, y, z, w, h] = where(level)(spot);
      // A card's row carries its repository's stripe.
      const stripe = spot.at === "row" ? stripes.get(spot.storey) : undefined;
      return {
        ...entry,
        // The filter board docks under the path, as the prototype's does,
        // so the back wall and the town behind it stand clear.
        ...(spot.at === "board" ? { dock: "top-left" as const } : {}),
        ...(stripe
          ? {
              content: (
                <span
                  className="isles-wh-row"
                  style={{ "--stripe": stripe } as React.CSSProperties}
                >
                  {entry.content as React.ReactNode}
                </span>
              ),
            }
          : {}),
        rect: rect(x, y, z, w, h),
      };
    });
  const first = pin(1, firstControls) as IslesInPlaceControl[];
  const second = pin(2, shared.controls(2)) as IslesInPlaceControl[];
  // Each plaque on the back wall names its bay, over its lane, as the
  // prototype's (`whLabels`): World's names for the bays.
  const bayPlaques: IslesInPlaceLabel[] = PULL_REQUEST_BAYS.map((bay, i) => ({
    id: `plaque:${bay}`,
    look: "wh-plaque",
    rect: rect(bayX(i), PLAQUE_Y, PLAQUE_Z + 0.03, 1.5, 0.4),
    content: (
      <span
        style={{ "--bay": WAREHOUSE_BAY_COLORS[bay] } as React.CSSProperties}
      >
        {PULL_REQUEST_BAY_LABELS[bay]}
      </span>
    ),
  }));
  const firstLabels = [
    ...(pin(1, shared.labels(1) as WarehouseLabel[]) as IslesInPlaceLabel[]),
    ...bayPlaques,
  ];
  // Upstairs, each repository's floor sign stands again as its rack's plaque.
  const plaques = (shared.labels(1) as WarehouseLabel[])
    .filter((label) => label.spot.at === "sign")
    .map((label) => ({ ...label, id: `aisle:${label.id}` }));
  const secondLabels = pin(2, [
    ...(shared.labels(2) as WarehouseLabel[]),
    ...plaques,
  ]) as IslesInPlaceLabel[];
  // Room under the plinth for the cards' lines, and right for the card.
  const low = 0.98 - (most + 1) * ROW;
  return {
    key: "warehouse",
    name: shared.name,
    hasUpper: true,
    steps: shared.steps,
    controls: (level) => (level === 2 ? second : first),
    labels: (level) => (level === 2 ? secondLabels : firstLabels),
    drawing: {
      key: "warehouse",
      at,
      size: building,
      rise: (TOP - base + L2H + 0.6) * P,
      walls: 0xb8674e,
      civic: true,
      facts: JSON.stringify([shared.art, most]),
      inside: [],
      upper: [],
      art: {
        inside: (k) => floor(k, shared),
        upper: (k) => upper(k, shared, base),
      },
    },
    frame: (level) =>
      level === 2
        ? islesPrototypeFrame(rect, 1.0, TOP + 2.2, 0.6, 31, false, 0.04)
        : // The loading floor fills the frame, as the prototype's: from the
          // cards' lines under the plinth up to the band over the back wall
          // where the docked filter board stands, the repositories' signs at
          // its left edge, kept in the free area beside its card
          // (IslesInPlace.tsx): straight on, a little left and farther than
          // the prototype's 25, for those signs.
          islesPrototypeFrame(
            rect,
            -0.5,
            (low + TOP + 2.9) / 2,
            0.6,
            Math.max(27.5, (TOP + 2.9 - low) * 2.25),
            false,
            0.04,
          ),
  };
}
