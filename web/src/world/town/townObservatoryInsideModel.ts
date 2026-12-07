import { harnessColour, harnessName } from "../../../../shared/harnessLabels";
import type {
  UsageAnalyticsIdentity,
  UsageHarnessTokens,
  UsageMetric,
  UsagePace,
  UsageWeek,
  WorldUsageAnalytics,
} from "../../../../shared/usageAnalytics";
import {
  usageEvenPercent,
  usagePaceAt,
  usagePaceVerdict,
  usageResetText,
  usageTokenText,
} from "../../../../shared/usageDerived";
import { usageReader } from "../../../../shared/usageHarnesses";
import { usageHarnessOrder } from "../../../../shared/usageRunGroups";
import {
  TOWN_IN_PLACE_DENSITY as D,
  type TownBox,
  type TownInPlaceShape,
} from "./townInPlace";
import { TOWN_TILE as T } from "./townLayout";
import {
  townObservatoryFrom,
  type TownObservatoryCell,
  type TownObservatoryDial,
} from "./townObservatoryModel";

/**
 * The observatory inside (change town-observatory-inside, v2): what its two
 * levels show, from the one usage read and Town's agents. Limits: a board
 * per harness with a limits reading, the Other harnesses board and the
 * agents at work in front of them. This week: the week's tokens or time at
 * work by harness, by day and by what used them. Every fact (pace, verdict,
 * reset, the week's days and harness shares, items and groups) comes derived
 * from the service (shared/usageDerived.ts, shared/usageRunGroups.ts); this
 * file only chooses and places them. Unknown stays unknown, never 0.
 *
 * Pure: geometry and the read model for TownObservatoryInside.tsx and tests.
 */

/** Below this share left a ring turns red, as on the sign (townLimits.ts). */
const LOW_LEFT = 15;

/** One ring of a gauge: the 5-hour window inside, the week outside. */
type TownDomeRing = {
  label: "5 h" | "week";
  cell: TownObservatoryCell;
  /** Its pace as it stands now; null without a reading. */
  pace: UsagePace | null;
  /** Where even use would be now, 0–100; null when unknown. */
  even: number | null;
  /** How the ring is coloured. */
  tone: "normal" | "early" | "low" | "reached" | "none";
};

type TownDomeGauge = {
  harness: string;
  name: string;
  /** No reading of either window: a covered gauge. */
  covered: boolean;
  /** Why a covered gauge has no reading, in words. */
  why: string | null;
  /** The service says its login must sign in again (`needs_sign_in`). */
  signIn: boolean;
  /** Its reading is out of date: dimmed, pace unknown. */
  stale: boolean;
  rings: [TownDomeRing, TownDomeRing];
  atWork: number;
  /** Every host's paces of this harness, for its budget card. */
  hosts: UsagePace[];
};

/** Why a covered gauge has no reading. */
function townDomeCoveredWhy(harness: string, note: string | null) {
  if (note) return note;
  return usageReader(harness).limits
    ? "No reading seen on this host yet."
    : `World has no limits reader for ${harnessName(harness)}.`;
}

function ring(
  label: "5 h" | "week",
  cell: TownObservatoryCell,
  dial: TownObservatoryDial,
  paces: readonly UsagePace[],
  now: number,
): TownDomeRing {
  const minutes = label === "5 h" ? 300 : 10080;
  // The pace of the very reading the cell shows: the same host connection,
  // generation, observation and window, never another host's.
  const reading = dial.reading;
  const raw =
    reading && cell.kind !== "none"
      ? (paces.find(
          (p) =>
            p.connection_id === reading.connectionId &&
            p.connection_generation === reading.generation &&
            p.observed_at === reading.observedAt &&
            (cell.kind === "reached"
              ? p.used_percent === null &&
                (p.window_minutes === minutes || p.window_minutes === null)
              : p.used_percent !== null && p.window_minutes === minutes),
        ) ?? null)
      : null;
  const pace = raw ? usagePaceAt(raw, now) : null;
  const even =
    pace && !dial.stale && pace.verdict !== "unknown"
      ? usageEvenPercent(minutes, pace.resets_at, now)
      : null;
  let tone: TownDomeRing["tone"] = "normal";
  if (cell.kind === "none") tone = "none";
  else if (cell.kind === "reached") tone = "reached";
  else if (100 - cell.used < LOW_LEFT) tone = "low";
  else if (pace?.verdict === "early") tone = "early";
  return { label, cell, pace, even, tone };
}

/**
 * The read as one host's section shows it (towns-per-host 3.2): only the
 * limits and paces of the section's connections, so its gauges and budget
 * cards are that host's alone. Without a section, the whole read.
 */
export function townObservatorySectionRead(
  data: WorldUsageAnalytics,
  connections: readonly string[] | null,
): WorldUsageAnalytics {
  if (!connections) return data;
  const member = new Set(connections);
  return {
    ...data,
    limits: data.limits.filter((each) => member.has(each.connection_id)),
    paces: data.paces.filter((each) => member.has(each.connection_id)),
  };
}

/** @internal Each harness's limit readings, with agents at work or a reading. */
export function townDomeGauges(
  data: WorldUsageAnalytics,
  working: ReadonlyMap<string, number>,
  now: number,
): TownDomeGauge[] {
  const observatory = townObservatoryFrom(data, working, now);
  if (observatory.status !== "ready") return [];
  return observatory.dials.map((dial: TownObservatoryDial) => {
    const hosts = data.paces.filter((p) => p.harness === dial.harness);
    const covered = dial.cells.every((c) => c.kind === "none");
    return {
      harness: dial.harness,
      name: dial.name,
      covered,
      why: covered ? townDomeCoveredWhy(dial.harness, dial.note) : null,
      signIn: dial.signIn,
      stale: dial.stale,
      rings: [
        ring("5 h", dial.cells[0]!, dial, hosts, now),
        ring("week", dial.cells[1]!, dial, hosts, now),
      ],
      atWork: dial.atWork,
      hosts,
    };
  });
}

// ── Where things stand ─────────────────────────────────────────────────

/**
 * The building's cutaway (townObservatoryPaint's exterior, in world pixels
 * from the house's corner): the tower chamber under the dome and the hall
 * across both wings. The inside paints only these, so the dome, the wing
 * roofs and the outline stay the building's own.
 */
export const TOWN_DOME_CUTAWAY = {
  tower: { x0: 40, y0: 62, x1: 120, y1: 128 },
  hall: { x0: 0, y0: 128, x1: 160, y1: 186 },
} as const;

/**
 * The exterior's outline above the hall, from the same corner: the dome in
 * steps, the gallery, the tower and the wings under their roofs.
 */
const TOWN_DOME_OUTLINE: readonly TownBox[] = [
  // The dome (radius 44 on the gallery at y 62) in two-pixel steps, and the
  // telescope's tube through its shutter.
  { x0: 104, y0: 14, x1: 111, y1: 18 },
  ...Array.from({ length: 19 }, (_, step) => {
    const y0 = 18 + step * 2;
    const half = Math.round(Math.sqrt(44 * 44 - (62 - (y0 + 1)) ** 2));
    return { x0: 80 - half, y0, x1: 80 + half, y1: y0 + 2 };
  }),
  { x0: 34, y0: 56, x1: 126, y1: 68 },
  { x0: 40, y0: 68, x1: 120, y1: 116 },
  { x0: 0, y0: 116, x1: 160, y1: 128 },
];

// ── Where things stand ─────────────────────────────────────────────────

/**
 * The observatory's geometry in world pixels: the hall widened as a cutaway
 * past both wings (on a phone only a little, its boards stacked), the board
 * places on its back wall, the floor the agents stand on, the caption under
 * it, the plaque right of the tower and This week's board. Boards and the
 * week are laid out in design pixels and drawn at `scale` world pixels each,
 * so their text keeps one size on screen at the zoom the place opens at.
 */
export function townObservatoryGeometry(house: TownBox, phone: boolean) {
  const X = house.x0;
  const Y = house.y0 + T;
  const hall = phone
    ? { x0: X - 10, y0: Y + 116, x1: X + 170, y1: Y + 404 }
    : { x0: X - 80, y0: Y + 116, x1: X + 240, y1: Y + 256 };
  const caption = phone
    ? { x0: hall.x0, y0: hall.y1 + 2, x1: hall.x1, y1: hall.y1 + 18 }
    : { x0: hall.x0, y0: hall.y1 + 2, x1: hall.x1, y1: hall.y1 + 16 };
  // This week's board: design pixels and world pixels per design pixel,
  // so its text reads at about its design size once the camera frames it.
  const week = phone
    ? { w: 340, h: 780, scale: 0.5 }
    : { w: 1150, h: 680, scale: 0.3 };
  return {
    phone,
    /** World pixels per design pixel on the Limits level. */
    scale: phone ? 0.5 : 1 / 3,
    hall,
    /** Where the plank floor starts, under the boards. */
    floor: phone ? Y + 378 : Y + 232,
    /** Where the agents' feet stand. */
    feet: phone ? Y + 400 : Y + 252,
    /** The band the boards hang in. */
    wall: phone
      ? { x0: X - 4, y0: Y + 134, x1: X + 164, y1: Y + 376 }
      : { x0: X - 74, y0: Y + 134, x1: X + 234, y1: Y + 230 },
    caption,
    plaque: phone
      ? { x0: X + 122, y0: Y + 24, x1: X + 172, y1: Y + 52 }
      : { x0: X + 124, y0: Y + 38, x1: X + 234, y1: Y + 66 },
    /** The dome, its telescope and the tower: pressing it opens This week. */
    top: { x0: X + 34, y0: Y + 12, x1: X + 126, y1: Y + 116 },
    /** The tube from the pier's cradle up to the shutter. */
    tube: { from: { x: X + 82, y: Y + 118 }, to: { x: X + 102, y: Y + 66 } },
    week,
  };
}
export type TownObservatoryGeometry = ReturnType<
  typeof townObservatoryGeometry
>;

/** The observatory's in-place shape over its building's box (townPlaces). */
export function townObservatoryInsideShape(
  house: TownBox,
  phone = false,
): TownInPlaceShape {
  const g = townObservatoryGeometry(house, phone);
  const box = {
    x0: g.hall.x0,
    y0: house.y0,
    x1: Math.max(g.hall.x1, g.plaque.x1),
    y1: g.caption.y1 + 2,
  };
  // This week's board stands on the floor's last strip, over the hall:
  // the second level frames it and that strip, so its text reads.
  const centre = (g.hall.x0 + g.hall.x1) / 2;
  const half = (g.week.w * g.week.scale) / 2;
  const strip = {
    x0: centre - half,
    y0: box.y1 - 30,
    x1: centre + half,
    y1: box.y1,
  };
  return {
    box,
    wall: { ...house, y0: house.y0 + T },
    keep: null,
    rise: g.week.h * g.week.scale,
    spread: 0,
    overlap: 6,
    part: () => strip,
    outline: [
      ...TOWN_DOME_OUTLINE.map((part) => ({
        x0: house.x0 + part.x0,
        y0: house.y0 + T + part.y0,
        x1: house.x0 + part.x1,
        y1: house.y0 + T + part.y1,
      })),
      g.plaque,
      g.hall,
      g.caption,
    ],
    artPixel: 1 / D,
    door: { x: (house.x0 + house.x1) / 2, y: house.y1 },
  };
}

/** @internal Board places in the hall: 3 on a desktop, 2 on a phone. */
export const TOWN_LIMIT_PLACES = { desktop: 3, phone: 2 } as const;
/** Figures in front of a board at most; the rest are a "+N more" plate. */
export const TOWN_LIMIT_FIGURES = { desktop: 4, phone: 3 } as const;

/**
 * The boards' boxes, in the hall's band: side by side on a desktop (no wider
 * than 130 world pixels, centred), stacked on a phone (a full board above the
 * Other harnesses board).
 */
export function townLimitBoardBoxes(
  g: TownObservatoryGeometry,
  count: number,
): TownBox[] {
  const { wall } = g;
  if (!count) return [];
  if (g.phone) {
    const heights = count === 1 ? [122] : [122, 114];
    let y = wall.y0;
    return heights.slice(0, count).map((h) => {
      const box = { x0: wall.x0, y0: y, x1: wall.x1, y1: y + h };
      y += h + 6;
      return box;
    });
  }
  const gap = 4;
  const width = Math.min(130, (wall.x1 - wall.x0 - gap * (count - 1)) / count);
  const total = width * count + gap * (count - 1);
  const x0 = (wall.x0 + wall.x1 - total) / 2;
  return Array.from({ length: count }, (_, i) => ({
    x0: x0 + i * (width + gap),
    y0: wall.y0,
    x1: x0 + i * (width + gap) + width,
    y1: wall.y1,
  }));
}

/**
 * Where a board's agents stand on the floor: `shown` figures' feet and the
 * "+N more" plate after them when `more`. On a desktop they stand in front
 * of their board; on a phone, whose boards are stacked, each board has its
 * share of the one floor, the first board's on the left.
 */
export function townBoardFloor(
  g: TownObservatoryGeometry,
  board: TownBox,
  index: number,
  count: number,
  shown: number,
  more: boolean,
) {
  const range = g.phone
    ? {
        x0: g.hall.x0 + 8 + ((g.hall.x1 - g.hall.x0 - 16) / count) * index,
        x1:
          g.hall.x0 + 8 + ((g.hall.x1 - g.hall.x0 - 16) / count) * (index + 1),
      }
    : { x0: board.x0, x1: board.x1 };
  const plateW = g.phone ? 26 : 30;
  const slot = Math.min(18, (range.x1 - range.x0 - (more ? plateW : 0)) / 4);
  const width = shown * slot + (more ? plateW : 0);
  const x0 = (range.x0 + range.x1 - width) / 2;
  return {
    feet: Array.from({ length: shown }, (_, i) => ({
      x: x0 + slot * (i + 0.5),
      y: g.feet,
    })),
    plate: more
      ? {
          x0: x0 + shown * slot + 2,
          y0: g.feet - 13,
          x1: x0 + shown * slot + plateW,
          y1: g.feet - 4,
        }
      : null,
  };
}

// ── Limits ─────────────────────────────────────────────────────────────

/** One limit window on a board: its bar, reset and verdict. */
export type TownLimitWindow = TownDomeRing & {
  name: "5-hour limit" | "Week limit";
  /** The bar's fill, 0–100. */
  used: number;
  verdict: ReturnType<typeof usagePaceVerdict>;
  reset: string;
  resetShort: string;
};

/**
 * A harness in the hall: with a limits reading (its windows), with tokens
 * read this week but no limits, or with neither (World's time at work).
 */
type TownLimitKind = "limits" | "tokens" | "time";

export type TownLimitHarness<A> = {
  harness: string;
  name: string;
  colour: string;
  kind: TownLimitKind;
  /** The windows it reports; a week-only reading has only its week. */
  windows: TownLimitWindow[];
  /** "5-hour limit not reported" beside a reading of one window. */
  missing: string | null;
  stale: boolean;
  /** Why it has no limits reading, in words. */
  why: string | null;
  /** It has no limits reading because its login must sign in again. */
  signIn: boolean;
  hosts: UsagePace[];
  /** Its agents at work, as World counted them (shared/agentStatus.ts). */
  atWork: number;
  /** The ones of them Town shows, standing at its board. */
  agents: A[];
  /** Its tokens, time at work and runs this week; null without runs. */
  week: UsageHarnessTokens | null;
  /** 0 limit reached, 1 runs out early, 2 out of date, 3 on pace or unknown. */
  urgency: number;
};

export type TownLimitsHall<A> = {
  /** Full boards, most urgent first, then most at work. */
  full: TownLimitHarness<A>[];
  /** The Other harnesses board's rows, in order; null when no board. */
  other: TownLimitHarness<A>[] | null;
  /** Supported harnesses not used this week. */
  unused: string[];
};

function limitWindow(
  ring: TownDomeRing,
  stale: boolean,
  now: number,
): TownLimitWindow {
  const reached = ring.cell.kind === "reached";
  const resetsAt =
    ring.cell.kind === "none"
      ? null
      : (ring.cell.resetsAt ?? ring.pace?.resets_at ?? null);
  return {
    ...ring,
    name: ring.label === "5 h" ? "5-hour limit" : "Week limit",
    used: ring.cell.kind === "used" ? ring.cell.used : reached ? 100 : 0,
    verdict:
      reached && !stale
        ? { tone: "bad", text: "Limit reached", short: "Limit reached" }
        : usagePaceVerdict(ring.pace, now, stale),
    reset: usageResetText(resetsAt, now),
    resetShort: usageResetText(resetsAt, now, true),
  };
}

const KIND_RANK: Record<TownLimitKind, number> = {
  limits: 0,
  tokens: 1,
  time: 2,
};

/** A harness's week measure for ranking: its tokens, else its time. */
const weekMeasure = (h: TownLimitHarness<unknown>) =>
  (h.kind === "time" ? h.week?.time.value : h.week?.tokens.value) ?? -1;

/**
 * Who stands in the hall, from the one usage read, the agents at work World
 * published by harness (`published`) and the ones of them Town shows
 * (`standing`): every harness with agents at work, a limits reading or runs
 * this week. Harnesses with a limits reading get full boards, most urgent
 * first, then most at work; the hall's last place is the Other harnesses
 * board when any harness shown has no reading or the places run out. Its
 * rows: the limit harnesses without a full board, then those with tokens
 * read, then the rest, each by agents at work, then the week's tokens or
 * time.
 */
export function townLimitsHall<A>(
  data: WorldUsageAnalytics,
  published: ReadonlyMap<string, number>,
  standing: ReadonlyMap<string, readonly A[]>,
  now: number,
  phone = false,
): TownLimitsHall<A> {
  const gauges = new Map(
    townDomeGauges(data, published, now).map((g) => [g.harness, g]),
  );
  const week = data.runs?.week ?? null;
  const weekOf = new Map(
    (week?.harnesses ?? []).map((h) => [h.harness, h] as const),
  );
  const names = new Set<string>();
  for (const [harness, gauge] of gauges) if (!gauge.covered) names.add(harness);
  for (const [harness, count] of published) if (count) names.add(harness);
  for (const h of week?.harnesses ?? []) if (h.runs) names.add(h.harness);
  const harnesses = [...names].map((harness): TownLimitHarness<A> => {
    const gauge = gauges.get(harness);
    const stale = gauge?.stale ?? false;
    const read = gauge && !gauge.covered ? gauge : null;
    const windows = read
      ? read.rings
          .filter((r) => r.cell.kind !== "none")
          .map((r) => limitWindow(r, stale, now))
      : [];
    const tokens = weekOf.get(harness)?.tokens.value ?? null;
    return {
      harness,
      name: harnessName(harness),
      colour: harnessColour(harness),
      kind: read ? "limits" : tokens !== null ? "tokens" : "time",
      windows,
      missing:
        read && windows.length === 1
          ? windows[0]!.label === "week"
            ? "5-hour limit not reported"
            : "Week limit not reported"
          : null,
      stale,
      why: read
        ? null
        : (gauge?.why ??
          (usageReader(harness).limits
            ? "No reading seen on this host yet."
            : `World has no limits reader for ${harnessName(harness)}.`)),
      signIn: !read && (gauge?.signIn ?? false),
      hosts: gauge?.hosts ?? [],
      atWork: published.get(harness) ?? 0,
      agents: [...(standing.get(harness) ?? [])].slice(
        0,
        published.get(harness) ?? 0,
      ),
      week: weekOf.get(harness) ?? null,
      urgency: windows.some((w) => w.cell.kind === "reached")
        ? 0
        : windows.some((w) => w.verdict.tone === "bad")
          ? 1
          : stale
            ? 2
            : 3,
    };
  });
  const byUrgency = (a: TownLimitHarness<A>, b: TownLimitHarness<A>) =>
    a.urgency - b.urgency ||
    b.atWork - a.atWork ||
    usageHarnessOrder(a.harness, b.harness);
  const limited = harnesses.filter((h) => h.kind === "limits").sort(byUrgency);
  const others = harnesses.filter((h) => h.kind !== "limits");
  const places = phone ? TOWN_LIMIT_PLACES.phone : TOWN_LIMIT_PLACES.desktop;
  const needOther = others.length > 0 || limited.length > places;
  const fullCount = needOther ? places - 1 : limited.length;
  const rows = [...limited.slice(fullCount), ...others].sort(
    (a, b) =>
      KIND_RANK[a.kind] - KIND_RANK[b.kind] ||
      (a.kind === "limits" ? a.urgency - b.urgency : 0) ||
      b.atWork - a.atWork ||
      weekMeasure(b) - weekMeasure(a) ||
      usageHarnessOrder(a.harness, b.harness),
  );
  return {
    full: limited.slice(0, fullCount),
    other: needOther ? rows : null,
    unused: week?.unused ?? [],
  };
}

/** A harness row's line on the Other harnesses board. */
export function townOtherLine(h: TownLimitHarness<unknown>) {
  if (h.kind === "tokens")
    return `${usageTokenText(h.week!.tokens.value)} tokens this week · ${h.signIn ? "needs a sign-in" : "no limits reader"}`;
  if (h.kind === "time")
    return h.week?.time.value != null
      ? `${townHours(h.week.time.value)} at work · tokens not read`
      : "At work now · tokens not read";
  return "";
}

/** "12 h", "40 min", "142 h": time at work at a glance. */
export function townHours(ms: number) {
  const minutes = Math.round(ms / 60_000);
  if (minutes < 60) return `${minutes} min`;
  const hours = ms / 3_600_000;
  return hours < 10
    ? `${hours.toFixed(1).replace(/\.0$/, "")} h`
    : `${Math.round(hours)} h`;
}

/**
 * The plaque's line: the week's tokens, then its runs and busiest item, or
 * with more harnesses used than This week colours, how many were used. Unknown tokens are
 * "tokens not read", never 0.
 */
export function townWeekPlaque(data: WorldUsageAnalytics | null) {
  const runs = data?.runs;
  if (!runs) return { line: null, short: null };
  const value = runs.total_tokens.value;
  const tokens =
    value === null ? "tokens not read" : `${usageTokenText(value)} tokens`;
  const used = runs.week.harnesses.length;
  const busiest = runs.by_item[0];
  const line =
    used > TOWN_WEEK_TOP
      ? `${tokens} · ${used} harnesses used`
      : [
          tokens,
          `${runs.count} run${runs.count === 1 ? "" : "s"}`,
          busiest && busiest.tokens !== null
            ? `busiest: ${townWorkLabel(busiest.item)}`
            : null,
        ]
          .filter(Boolean)
          .join(" · ");
  return { line, short: tokens };
}

// ── This week ──────────────────────────────────────────────────────────

export type TownWeekMeasure = "tokens" | "time";

/** One harness of the week's charts, or Other with its members. */
export type TownWeekSeries = {
  /** The harness, or "other". */
  key: string;
  name: string;
  /** Its colour; null is Other's hatched grey. */
  colour: string | null;
  value: number;
  share: number | null;
  members: string[];
};

/** @internal The harnesses that keep their colour; the rest join Other. */
export const TOWN_WEEK_TOP = 4;

const measureOf = (h: UsageHarnessTokens, measure: TownWeekMeasure) =>
  measure === "tokens" ? h.tokens.value : h.time.value;

/**
 * The week's series for a measure: the harnesses whose measure was read,
 * the 4 largest with their colour and the rest as Other (N), and for tokens
 * the harnesses whose tokens were not read, by name.
 */
export function townWeekSeries(
  week: UsageWeek,
  measure: TownWeekMeasure,
): { series: TownWeekSeries[]; total: number | null; notRead: string[] } {
  const read = week.harnesses
    .filter((h) => measureOf(h, measure) !== null)
    .sort(
      (a, b) =>
        measureOf(b, measure)! - measureOf(a, measure)! ||
        usageHarnessOrder(a.harness, b.harness),
    );
  const share = (h: (typeof week.harnesses)[number]) =>
    measure === "tokens" ? h.share : h.time_share;
  const top = read.length > TOWN_WEEK_TOP ? read.slice(0, TOWN_WEEK_TOP) : read;
  const rest = read.slice(top.length);
  const series: TownWeekSeries[] = top.map((h) => ({
    key: h.harness,
    name: harnessName(h.harness),
    colour: harnessColour(h.harness),
    value: measureOf(h, measure)!,
    share: share(h),
    members: [h.harness],
  }));
  if (rest.length)
    series.push({
      key: "other",
      name: `Other (${rest.length})`,
      colour: null,
      value: rest.reduce((t, h) => t + measureOf(h, measure)!, 0),
      share: rest.every((h) => share(h) !== null)
        ? rest.reduce((t, h) => t + share(h)!, 0)
        : null,
      members: rest.map((h) => h.harness),
    });
  return {
    series,
    total: read.length ? series.reduce((t, s) => t + s.value, 0) : null,
    notRead:
      measure === "tokens"
        ? week.harnesses
            .filter((h) => h.tokens.value === null)
            .map((h) => h.harness)
        : [],
  };
}

/** Some runs' split by harness, summed into the week's series, in order. */
function townSeriesSplit(
  split: readonly UsageHarnessTokens[],
  measure: TownWeekMeasure,
  series: readonly TownWeekSeries[],
) {
  return series
    .map((s) => ({
      key: s.key,
      value: split
        .filter((h) => s.members.includes(h.harness))
        .reduce((t, h) => t + (measureOf(h, measure) ?? 0), 0),
    }))
    .filter((part) => part.value > 0);
}

const weekday = new Intl.DateTimeFormat(undefined, {
  weekday: "short",
  timeZone: "UTC",
});
const dayMonth = new Intl.DateTimeFormat(undefined, {
  weekday: "short",
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});
const dayOfMonth = new Intl.DateTimeFormat(undefined, {
  day: "numeric",
  timeZone: "UTC",
});

/** "Thu 26 Nov – Wed 2 Dec": the week's days (UTC days, as the service's). */
export function townWeekRange(week: UsageWeek) {
  const first = week.days[0];
  const last = week.days.at(-1);
  return first && last
    ? `${dayMonth.format(first.from)} – ${dayMonth.format(last.from)}`
    : "";
}

export type TownWeekDay = {
  day: string;
  /** "Thu 26"; on a phone "Thu". */
  label: string;
  short: string;
  total: UsageMetric;
  parts: { key: string; value: number }[];
  /** How many runs began that day (the service's count). */
  count: number;
  /** Their row keys, as many as the read carries. */
  runs: string[];
  today: boolean;
};

/** The week's days for a measure, each split into the series. */
export function townWeekDays(
  week: UsageWeek,
  measure: TownWeekMeasure,
  series: readonly TownWeekSeries[],
  now: number,
): TownWeekDay[] {
  const today = new Date(now).toISOString().slice(0, 10);
  return week.days.map((d) => ({
    day: d.day,
    label: `${weekday.format(d.from)} ${dayOfMonth.format(d.from)}`,
    short: weekday.format(d.from),
    total: measure === "tokens" ? d.tokens : d.time,
    parts: townSeriesSplit(d.harnesses, measure, series),
    count: d.count,
    runs: d.runs,
    today: d.day === today,
  }));
}

/**
 * A linear scale from 0 for the day bars: a round top (1, 2, 2.5 or 5 times
 * a power of ten) at or above `max`, and its four steps.
 */
export function townWeekScale(max: number) {
  if (!(max > 0)) return { top: 1, ticks: [0] };
  const power = 10 ** Math.floor(Math.log10(max));
  const top =
    [1, 2, 2.5, 5, 10].map((m) => m * power).find((v) => v >= max) ??
    10 * power;
  return { top, ticks: [0, 1, 2, 3, 4].map((i) => (top * i) / 4) };
}

/** What used the most: by work (the default), agent, project or room. */
export const TOWN_WEEK_GROUPS = ["work", "agent", "project", "room"] as const;
export type TownWeekGroup = (typeof TOWN_WEEK_GROUPS)[number];
export const TOWN_WEEK_GROUP_LABEL: Record<TownWeekGroup, string> = {
  work: "Work",
  agent: "Agent",
  project: "Project",
  room: "Room",
};
export const townWeekGroupOf = (target: string | null): TownWeekGroup =>
  (TOWN_WEEK_GROUPS as readonly string[]).includes(target ?? "")
    ? (target as TownWeekGroup)
    : "work";

/** Town's names for a run's agent and room (World's agents and rooms). */
export type TownWeekNames = {
  agent(id: UsageAnalyticsIdentity | null): string | null;
  room(id: UsageAnalyticsIdentity | null): string | null;
};

export type TownWeekRow = {
  /** The row's card is `group:<key>`. */
  key: string;
  label: string;
  value: number | null;
  runs: number;
  parts: { key: string; value: number }[];
  runKeys: string[];
};

/** A pull request, a branch, or "Started by hand (no pull request)". */
export function townWorkLabel(item: { key: string; label: string }) {
  return item.key === "none" ? "Started by hand (no pull request)" : item.label;
}

/**
 * The week's rows by `group`, most of the measure first (unknown last):
 * each with its runs and its split by the week's series.
 */
export function townWeekRows(
  data: WorldUsageAnalytics,
  group: TownWeekGroup,
  measure: TownWeekMeasure,
  series: readonly TownWeekSeries[],
  names: TownWeekNames,
): TownWeekRow[] {
  const runs = data.runs;
  if (!runs) return [];
  const rows: TownWeekRow[] =
    group === "work"
      ? runs.by_item.map((item) => ({
          key: `work:${item.item.key}`,
          label: townWorkLabel(item.item),
          value: measure === "tokens" ? item.tokens : item.time_ms,
          runs: item.runs,
          parts: townSeriesSplit(item.harnesses, measure, series),
          runKeys: item.run_keys,
        }))
      : runs.groups[group].map((g) => {
          const label =
            group === "agent"
              ? (names.agent(g.identity) ??
                (g.dimension ? "Earlier agent" : "No agent"))
              : group === "project"
                ? (data.projects.find((p) => p.id === g.dimension)?.label ??
                  (g.dimension ? "Earlier project" : "No project"))
                : (names.room(g.identity) ??
                  (g.dimension ? "Earlier room" : "No room"));
          return {
            key: `${group}:${g.dimension ?? "none"}`,
            label,
            value: (measure === "tokens" ? g.run_tokens : g.run_time).value,
            runs: g.count,
            parts: townSeriesSplit(g.harnesses, measure, series),
            runKeys: g.runs,
          };
        });
  return rows.sort(
    (a, b) =>
      (b.value ?? -1) - (a.value ?? -1) ||
      b.runs - a.runs ||
      a.label.localeCompare(b.label),
  );
}

/** A measure's value at a glance: "2.51 B", "142 h", "unknown". */
export function townWeekValue(
  value: number | null | undefined,
  measure: TownWeekMeasure,
) {
  if (value === null || value === undefined) return "unknown";
  return measure === "tokens" ? usageTokenText(value) : townHours(value);
}
