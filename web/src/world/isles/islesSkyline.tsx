import type { Object3D } from "three";
import { harnessName } from "../../../../shared/harnessLabels";
import type { UsageRunsAtOnce } from "../../../../shared/usageAnalytics";
import type { IslesKit } from "./islesKit";
import { lit } from "./islesKit";
import type {
  IslesInPlaceControl,
  IslesInPlaceLabel,
} from "./islesPlaceController";

/**
 * The sky chart's horizon in the World view's Observatory, as the
 * prototype's skyline: per hour of the last 24, the most runs going at
 * once on one harness, stacked building, checking and other, from World's
 * run read (`runs.at_once`, shared/usageDerived.ts); the board under it
 * switches the harness. Units are the prototype's, from the sky chart's
 * floor.
 */

const hour = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
});

/**
 * The horizon's harness: the one chosen while it has runs, else the first
 * World lists. Which one shows is per-browser presentation.
 */
export function islesSkylineHarness(
  atOnce: UsageRunsAtOnce | null,
  chosen: string | null,
) {
  const listed = atOnce?.harnesses ?? [];
  return chosen && listed.includes(chosen) ? chosen : (listed[0] ?? null);
}

/** The prototype's colours for building, checking and other runs. */
const SKYLINE = [
  ["building", "#f2c45a"],
  ["checking", "#8fd0ff"],
  ["other", "#c3a8ff"],
] as const;

/** A phone's rows under the sky chart: 44 px apart at its framing. */
const PHONE_ROW = 2.9;
/** The width a phone's rows may take, in the prototype's units. */
export const ISLES_SKY_PHONE_WIDTH = 20;
const PHONE_WIDTH = ISLES_SKY_PHONE_WIDTH;

/** A desktop's switch rows: 0.7 apart, as wide as the chart's scale. */
const DESK_ROW = 0.7;
const DESK_WIDTH = 14;

/**
 * Where each harness's switch stands under the horizon (owner try 6, item
 * 8): as wide as its name, centred on its harness's dial (`dials`, its x)
 * where the others leave room, else side by side in one row in the dials'
 * order, each run of touching switches centred on its dials (X28: a
 * phone's 44 px names are wider than its dials stand apart); a row wider
 * than the board breaks into rows. Below them those with no dial, centred
 * in rows; for any number of harnesses, on a desktop and on a phone, whose
 * controls are 44 px targets in rows under the board.
 */
function islesSkylineSwitches(
  harnesses: readonly string[],
  phone: boolean,
  up: number,
  dials: ReadonlyMap<string, number>,
) {
  // As wide as a name's letters stand at the chart's framing, measured.
  const width = (h: string) =>
    phone
      ? 1.6 + harnessName(h).length * 0.5
      : 0.55 + harnessName(h).length * 0.16;
  const gap = phone ? 0.5 : 0.1;
  const rowY = (n: number) =>
    phone ? up - 1.8 - PHONE_ROW * (n + 2) : up - 0.9 - DESK_ROW * n;
  const at = new Map<string, { x: number; y: number; w: number }>();
  const limit = phone ? PHONE_WIDTH : DESK_WIDTH;
  const onDials = harnesses
    .filter((h) => dials.has(h))
    .sort((a, b) => dials.get(a)! - dials.get(b)!);
  // Rows of switches on dials, each no wider than the board.
  const dialRows: string[][] = [];
  for (const h of onDials) {
    const row = dialRows.at(-1);
    const used = row ? row.reduce((sum, r) => sum + width(r) + gap, 0) : 0;
    if (row && used + width(h) <= limit) row.push(h);
    else dialRows.push([h]);
  }
  dialRows.forEach((row, n) => {
    // Runs of switches that would touch, each where its names stand
    // nearest their dials, kept on the board.
    const run = (hs: string[]) => {
      let w = -gap;
      let off = 0;
      for (const h of hs) {
        off += w + gap + width(h) / 2 - dials.get(h)!;
        w += gap + width(h);
      }
      const want = w / 2 - off / hs.length;
      const half = limit / 2 - w / 2;
      return { hs, w, left: Math.min(half, Math.max(-half, want)) - w / 2 };
    };
    const runs = row.map((h) => run([h]));
    for (let i = 0; i + 1 < runs.length; ) {
      const a = runs[i]!;
      const b = runs[i + 1]!;
      if (a.left + a.w + gap <= b.left + 1e-9) {
        i += 1;
        continue;
      }
      runs.splice(i, 2, run([...a.hs, ...b.hs]));
      i = Math.max(0, i - 1);
    }
    for (const r of runs) {
      let x = r.left;
      for (const h of r.hs) {
        const w = width(h);
        at.set(h, { x: x + w / 2, y: rowY(n), w });
        x += w + gap;
      }
    }
  });
  const taken = dialRows;
  const rows: string[][] = [];
  for (const h of harnesses.filter((one) => !dials.has(one))) {
    const row = rows.at(-1);
    const used = row ? row.reduce((sum, r) => sum + width(r) + gap, 0) : 0;
    if (row && used + width(h) <= limit) row.push(h);
    else rows.push([h]);
  }
  rows.forEach((row, n) => {
    const total =
      row.reduce((sum, h) => sum + width(h), 0) + gap * (row.length - 1);
    let x = -total / 2;
    for (const h of row) {
      const w = width(h);
      at.set(h, { x: x + w / 2, y: rowY(taken.length + n), w });
      x += w + gap;
    }
  });
  return harnesses.map((h) => at.get(h)!);
}

/** The horizon's bars: one per hour of the last 24, each stacked by work. */
export function islesSkyline(
  atOnce: UsageRunsAtOnce | null,
  harness: string | null,
) {
  if (!atOnce || !harness) return { hours: [], max: 3 };
  const hours = [...atOnce.hours]
    .sort((a, b) => a.start - b.start)
    .slice(-24)
    .map((hour) => {
      const counts = hour.harnesses[harness];
      return SKYLINE.map(([work]) => counts?.[work] ?? 0);
    });
  const max = Math.max(3, ...hours.map((c) => c[0]! + c[1]! + c[2]!));
  return { hours, max };
}

/** Draws the horizon's bars across ±`xs`, on the chart's plane at `z`. */
export function islesDrawSkyline(
  k: IslesKit,
  g: Object3D,
  atOnce: UsageRunsAtOnce | null,
  harness: string | null,
  xs: number,
  z: number,
) {
  const { hours, max } = islesSkyline(atOnce, harness);
  const w = (2 * xs) / 24;
  // The hours' scale under the bars, its ends and middle marked where the
  // board names them −24 h, −12 h and now (owner try 6, item 8).
  if (atOnce && harness) {
    const scale = lit("#e0b860");
    k.box(2 * xs, 0.025, 0.01, scale, 0, 0.09, z, g);
    for (const x of [-xs, 0, xs]) k.box(0.04, 0.24, 0.01, scale, x, 0.18, z, g);
  }
  hours.forEach((counts, n) => {
    let y = 0.12;
    const x = -xs + w * (n + 0.5);
    counts.forEach((count, j) => {
      if (!count) return;
      const h = (count / max) * 1.4;
      k.box(w * 0.86, h, 0.04, lit(SKYLINE[j]![1]), x, y + h / 2, z, g);
      y += h;
    });
  });
}

/**
 * Under the horizon: −24 h, −12 h and now, the "Runs at once · last 24 h"
 * board and a switch per harness, named with its busiest moment. `at`
 * places a box (centre x and y, width, height) on the chart's plane;
 * `bottom` is its lowest row's middle.
 */
export function islesSkylineBoard(options: {
  atOnce: UsageRunsAtOnce | null;
  harness: string | null;
  choose(harness: string): void;
  phone: boolean;
  up: number;
  xs: number;
  /** Each harness's dial on the wall below, by its x. */
  dials: ReadonlyMap<string, number>;
  at(x: number, y: number, w: number, h: number): IslesInPlaceControl["rect"];
}) {
  const { atOnce, phone, up, xs, at } = options;
  const harnesses = atOnce?.harnesses ?? [];
  const labels: IslesInPlaceLabel[] = [];
  const chips = islesSkylineSwitches(harnesses, phone, up, options.dials);
  // A desktop's board stands just left of its first row of switches.
  const top = Math.max(...chips.map((chip) => chip.y));
  const first = chips.filter((chip) => chip.y === top);
  const left = Math.min(-2.4, ...first.map((chip) => chip.x - chip.w / 2));
  if (harnesses.length) {
    for (const [id, text, x] of [
      ["day", "−24 h", -xs],
      ["half", "−12 h", 0],
      ["now", "now", xs],
    ] as const)
      labels.push({
        id: `hour:${id}`,
        look: "obs-sky",
        rect: at(x, up - 0.3, 1.0, 0.3),
        content: <span>{text}</span>,
      });
    labels.push({
      id: "at-once",
      look: "obs-at-once",
      // Right-aligned against its switches; on a phone a row above them.
      rect: phone
        ? at(0, up - 1.8 - PHONE_ROW, PHONE_WIDTH, 0.5)
        : at(left - 2.7, up - 0.9, 5, 0.5),
      content: <span>Runs at once · last 24 h</span>,
    });
  }
  const controls = harnesses.map((h, n): IslesInPlaceControl => {
    const peak = atOnce?.day_peaks[h];
    return {
      id: `at-once:${h}`,
      label: `Runs at once on ${harnessName(h)} over the last 24 hours: at most ${peak?.count ?? 0}${peak?.count ? `, from ${hour.format(peak.start)}` : ""}`,
      look: "obs-switch",
      text: harnessName(h),
      pressed: h === options.harness,
      run: () => options.choose(h),
      rect: at(chips[n]!.x, chips[n]!.y, chips[n]!.w, 0.5),
    };
  });
  // The lowest row's middle, where a phone stands what comes after.
  const bottom = Math.min(up - 1.8 - PHONE_ROW, ...chips.map((chip) => chip.y));
  return { labels, controls, bottom };
}
