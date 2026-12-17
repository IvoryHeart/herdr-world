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
 * The Observatory's dials along the hall's back wall (at most three),
 * centred however many: on a phone spread as wide as the wall allows, so
 * each harness's name fits on its own dial (port-69, X28).
 */
export function islesGaugeX(i: number, n: number, phone = false) {
  const pitch = phone && n > 1 ? Math.min(4.4, 7.2 / (n - 1)) : 3.05;
  return (i - (n - 1) / 2) * pitch;
}

/**
 * Where each harness's switch stands under the horizon (owner try 6, item
 * 8; X28): centred on its harness's dial (`dials`, its x), as wide as its
 * name, on a phone no wider than its dials stand apart, its name wrapping
 * to fit; where two would still touch, the later goes a row down, still
 * centred on its own dial. A phone's rows start under the dials' rings
 * (`dialY`, their centre), its "Runs at once" board (`board`) in the row
 * after them; then those with no dial, centred in rows. For any number of
 * harnesses, on a desktop and on a phone, whose controls are 44 px targets.
 */
function islesSkylineSwitches(
  harnesses: readonly string[],
  phone: boolean,
  up: number,
  dials: ReadonlyMap<string, number>,
  dialY: number,
) {
  // As wide as a name's letters stand at the chart's framing, measured.
  const width = (h: string) =>
    phone
      ? 1.6 + harnessName(h).length * 0.5
      : 0.55 + harnessName(h).length * 0.16;
  const gap = phone ? 0.4 : 0.1;
  const rowY = (n: number) =>
    phone ? dialY - 2.5 - PHONE_ROW * n : up - 0.9 - DESK_ROW * n;
  const limit = phone ? PHONE_WIDTH : DESK_WIDTH;
  const xs = [...dials.values()].sort((a, b) => a - b);
  const pitch = xs
    .slice(1)
    .reduce((least, x, i) => Math.min(least, x - xs[i]!), Infinity);
  const at = new Map<
    string,
    { x: number; y: number; w: number; wrap: boolean }
  >();
  const rows: { x0: number; x1: number }[][] = [];
  const onDials = harnesses
    .filter((h) => dials.has(h))
    .sort((a, b) => dials.get(a)! - dials.get(b)!);
  for (const h of onDials) {
    const full = width(h);
    const w = phone ? Math.min(full, pitch - gap) : full;
    const x = Math.min(
      limit / 2 - w / 2,
      Math.max(-limit / 2 + w / 2, dials.get(h)!),
    );
    const clear = (row: { x0: number; x1: number }[]) =>
      row.every(
        (s) => x - w / 2 >= s.x1 + gap - 1e-9 || x + w / 2 <= s.x0 - gap + 1e-9,
      );
    let n = rows.findIndex(clear);
    if (n < 0) n = rows.push([]) - 1;
    rows[n]!.push({ x0: x - w / 2, x1: x + w / 2 });
    at.set(h, { x, y: rowY(n), w, wrap: w < full });
  }
  const board = phone ? rowY(rows.length) : null;
  const first = rows.length + (phone ? 1 : 0);
  const rest: string[][] = [];
  for (const h of harnesses.filter((one) => !dials.has(one))) {
    const row = rest.at(-1);
    const used = row ? row.reduce((sum, r) => sum + width(r) + gap, 0) : 0;
    if (row && used + width(h) <= limit) row.push(h);
    else rest.push([h]);
  }
  rest.forEach((row, n) => {
    const total =
      row.reduce((sum, h) => sum + width(h), 0) + gap * (row.length - 1);
    let x = -total / 2;
    for (const h of row) {
      const w = width(h);
      at.set(h, { x: x + w / 2, y: rowY(first + n), w, wrap: false });
      x += w + gap;
    }
  });
  return { chips: harnesses.map((h) => at.get(h)!), board };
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
  /** Each harness's dial on the wall below, by its x, and their centre's height. */
  dials: ReadonlyMap<string, number>;
  dialY: number;
  at(x: number, y: number, w: number, h: number): IslesInPlaceControl["rect"];
}) {
  const { atOnce, phone, up, xs, at } = options;
  const harnesses = atOnce?.harnesses ?? [];
  const labels: IslesInPlaceLabel[] = [];
  const { chips, board } = islesSkylineSwitches(
    harnesses,
    phone,
    up,
    options.dials,
    options.dialY,
  );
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
      // Right-aligned against its switches; on a phone a row under the
      // names on the dials, clear of them.
      rect:
        board !== null
          ? at(0, board, PHONE_WIDTH, 0.5)
          : at(left - 2.7, up - 0.9, 5, 0.5),
      content: <span>Runs at once · last 24 h</span>,
    });
  }
  const controls = harnesses.map((h, n): IslesInPlaceControl => {
    const peak = atOnce?.day_peaks[h];
    return {
      id: `at-once:${h}`,
      label: `Runs at once on ${harnessName(h)} over the last 24 hours: at most ${peak?.count ?? 0}${peak?.count ? `, from ${hour.format(peak.start)}` : ""}`,
      // A name wrapped to fit on its dial has its own look.
      look: chips[n]!.wrap ? "obs-switch-wrap" : "obs-switch",
      text: harnessName(h),
      pressed: h === options.harness,
      run: () => options.choose(h),
      rect: at(chips[n]!.x, chips[n]!.y, chips[n]!.w, 0.5),
    };
  });
  // The lowest row's middle, where a phone stands what comes after.
  const bottom = Math.min(board ?? up - 0.9, ...chips.map((chip) => chip.y));
  return { labels, controls, bottom };
}
