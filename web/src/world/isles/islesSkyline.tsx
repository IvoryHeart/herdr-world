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
const PHONE_WIDTH = 20;

/**
 * Where each harness's switch stands under the horizon: as wide as its
 * name; a desktop's in one row after the board, a phone's centred in rows
 * under it.
 */
function skylineSwitches(
  harnesses: readonly string[],
  phone: boolean,
  up: number,
) {
  const width = (h: string) =>
    phone
      ? 1.4 + harnessName(h).length * 0.42
      : 0.55 + harnessName(h).length * 0.16;
  if (!phone) {
    let x = -7.0;
    return harnesses.map((h) => {
      const w = width(h);
      const at = { x: x + w / 2, y: up - 0.9, w };
      x += w + 0.1;
      return at;
    });
  }
  const rows: string[][] = [];
  for (const h of harnesses) {
    const row = rows.at(-1);
    const used = row ? row.reduce((sum, r) => sum + width(r) + 0.3, 0) : 0;
    if (row && used + width(h) <= PHONE_WIDTH) row.push(h);
    else rows.push([h]);
  }
  return rows.flatMap((row, n) => {
    const total =
      row.reduce((sum, h) => sum + width(h), 0) + 0.3 * (row.length - 1);
    let x = -total / 2;
    return row.map((h) => {
      const w = width(h);
      const at = { x: x + w / 2, y: up - 1.8 - PHONE_ROW * (n + 2), w };
      x += w + 0.3;
      return at;
    });
  });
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
 * places a box (centre x and y, width, height) on the chart's plane.
 */
export function islesSkylineBoard(options: {
  atOnce: UsageRunsAtOnce | null;
  harness: string | null;
  choose(harness: string): void;
  phone: boolean;
  up: number;
  xs: number;
  at(x: number, y: number, w: number, h: number): IslesInPlaceControl["rect"];
}) {
  const { atOnce, phone, up, xs, at } = options;
  const harnesses = atOnce?.harnesses ?? [];
  const labels: IslesInPlaceLabel[] = [];
  if (harnesses.length) {
    for (const [id, text, x] of [
      ["day", "−24 h", -xs + 0.4],
      ["half", "−12 h", 0],
      ["now", "now", xs - 0.4],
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
        : at(-9.6, up - 0.9, 5, 0.5),
      content: <span>Runs at once · last 24 h</span>,
    });
  }
  // Each switch as wide as its name: on a desktop in a row after the
  // board; on a phone, whose controls are 44 px targets, in rows under it.
  const chips = skylineSwitches(harnesses, phone, up);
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
  return { labels, controls };
}
