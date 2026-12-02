import type { UsageRunRole } from "../../../../shared/usage";
import type {
  UsageAnalyticsIdentity,
  UsageAnalyticsMetrics,
  UsagePace,
  UsageRunGroup,
  WorldUsageAnalytics,
} from "../../../../shared/usageAnalytics";
import {
  usageCostText,
  usageEvenPercent,
  usageHarnessName,
  usagePaceAt,
  usageRunList,
  type UsageRunRow,
} from "../../../../shared/usageDerived";
import {
  usageReader,
  usageReadsTokens,
} from "../../../../shared/usageHarnesses";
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
 * The observatory inside (change town-observatory-inside): what its dome and
 * its sky chart show, from the one usage read and Town's agents. Every fact
 * here (pace, item, round, flags, runs at once, totals) comes derived from
 * the service (shared/usageDerived.ts), the constellations too (which runs
 * join a group and the group's facts); this file only places them: which
 * gauges stand in the dome and where each star and constellation sits.
 * Unknown stays unknown: a covered gauge, a hollow star, never 0.
 *
 * Pure: geometry and the read model for TownObservatoryInside.tsx and tests.
 */

/** Below this share left a ring turns red, as on the sign (townLimits.ts). */
const LOW_LEFT = 15;

/** One ring of a gauge: the 5-hour window inside, the week outside. */
export type TownDomeRing = {
  label: "5 h" | "week";
  cell: TownObservatoryCell;
  /** Its pace as it stands now; null without a reading. */
  pace: UsagePace | null;
  /** Where even use would be now, 0–100; null when unknown. */
  even: number | null;
  /** How the ring is coloured. */
  tone: "normal" | "early" | "low" | "reached" | "none";
};

export type TownDomeGauge = {
  harness: string;
  name: string;
  /** No reading of either window: a covered gauge. */
  covered: boolean;
  /** Why a covered gauge has no reading, in words. */
  why: string | null;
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
    : `World has no limits reader for ${usageHarnessName(harness)}.`;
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

/** The dome's gauges: one per harness with agents at work or a reading. */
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

/** The observatory's in-place shape over its building's box (townPlaces). */
export function townObservatoryInsideShape(house: TownBox): TownInPlaceShape {
  return {
    // The tags under the building are part of what the first level frames.
    box: { ...house, y1: house.y1 + TAGS },
    wall: { ...house, y0: house.y0 + T },
    keep: null,
    // The planetarium stands on the hall, in front of the tower, and reaches
    // over the lots on both sides.
    rise: 18 * T,
    spread: 12 * T,
    overlap: T + TOWN_DOME_CUTAWAY.hall.y0,
    outline: TOWN_DOME_OUTLINE.map((part) => ({
      x0: house.x0 + part.x0,
      y0: house.y0 + T + part.y0,
      x1: house.x0 + part.x1,
      y1: house.y0 + T + part.y1,
    })),
    artPixel: 1 / D,
    door: { x: (house.x0 + house.x1) / 2, y: house.y1 },
  };
}

/** How far below the building its gauge tags reach, in world pixels. */
const TAGS = 24;

export type TownDomeSpot = {
  gauge: TownBox;
  plate: TownBox;
  /** Where its tag hangs under the building (the tag hangs below it). */
  tag: TownBox;
  /** Where agents at work stand under it: their feet's x and y. */
  feet: { x: number; y: number }[];
};

/** Close-up agents at most per gauge; the rest are a count. */
export const TOWN_DOME_AGENTS = 3;

/**
 * Where the dome's gauges, plates, tags and agents stand: one row of gauges
 * along the hall's back wall under their name plates, agents on the floor
 * in front, tags hanging under the building.
 */
export function townDomeSpots(
  shape: TownInPlaceShape,
  count: number,
): TownDomeSpot[] {
  if (!count) return [];
  const wall = shape.wall!;
  const house = { x: wall.x0, y: wall.y0 };
  const { hall } = TOWN_DOME_CUTAWAY;
  const x0 = house.x + hall.x0 + 6;
  const x1 = house.x + hall.x1 - 6;
  const step = (x1 - x0) / count;
  // As large as its share of the hall allows, up to 36: its rings and the
  // reset pill end above the heads of the agents standing in front of it,
  // which cover only the gap at its foot.
  const size = Math.min(36, Math.floor(step * 0.92));
  const top = house.y + hall.y0 + 8;
  const under = {
    x0: shape.box.x0 - T,
    x1: shape.box.x1 + T,
    y: house.y + hall.y1 + 1,
  };
  const tag = (under.x1 - under.x0) / count;
  return Array.from({ length: count }, (_, index) => {
    const cx = Math.round(x0 + step * (index + 0.5));
    const gx = cx - Math.floor(size / 2);
    const plate = Math.min(30, size - 4);
    return {
      gauge: { x0: gx, y0: top, x1: gx + size, y1: top + size },
      plate: {
        x0: cx - plate / 2,
        y0: top - 7,
        x1: cx + plate / 2,
        y1: top - 1,
      },
      tag: {
        x0: under.x0 + index * tag + 2,
        y0: under.y,
        x1: under.x0 + (index + 1) * tag - 2,
        y1: under.y + 1,
      },
      feet: Array.from({ length: TOWN_DOME_AGENTS }, (_, i) => ({
        x: cx + (i - 1) * Math.min(11, step / 3),
        y: house.y + hall.y1 - 1,
      })),
    };
  });
}

/**
 * The tower chamber's fixtures, in world pixels: the telescope from its pier
 * up to the shutter, and the plaque beside the
 * dome that opens the sky chart (its tag stands beside the dome's top).
 * `top` is the building's whole upper part, the dome with its telescope, the
 * gallery and the tower chamber with its chart: pressing anywhere on it
 * opens the sky chart.
 */
export function townDomeFixtures(shape: TownInPlaceShape) {
  const wall = shape.wall!;
  const x = wall.x0;
  const y = wall.y0;
  const { tower } = TOWN_DOME_CUTAWAY;
  return {
    plaque: { x0: x + 36, y0: y + 18, x1: x + 124, y1: y + 19 },
    top: { x0: x + 34, y0: y + 12, x1: x + 126, y1: y + tower.y1 },
    /** The tube from the pier's cradle up to the shutter. */
    tube: { from: { x: x + 82, y: y + 118 }, to: { x: x + 102, y: y + 66 } },
  };
}

/**
 * The planetarium in the second level `upper`: its half-disc (centre on the
 * base, radius), the stars inside it, the day labels under them and the
 * horizon skyline along the base.
 */
export function townSkyAreas(upper: TownBox) {
  const w = upper.x1 - upper.x0;
  const h = upper.y1 - upper.y0;
  const base = upper.y0 + h - 2;
  const r = Math.min(w / 2 - 2, h - 16);
  const cx = upper.x0 + w / 2;
  return {
    disc: { cx, base, r },
    stars: {
      x0: cx - r * 0.74,
      y0: base - r * 0.72,
      x1: cx + r * 0.74,
      y1: base - 58,
    },
    days: base - 50,
    skyline: {
      x0: cx - r * 0.92,
      y0: base - 40,
      x1: cx + r * 0.92,
      y1: base,
    },
  };
}

// ── The sky chart ──────────────────────────────────────────────────────

export const TOWN_SKY_GROUPS = ["day", "agent", "project", "room"] as const;
export type TownSkyGroup = (typeof TOWN_SKY_GROUPS)[number];
export const TOWN_SKY_GROUP_LABEL: Record<TownSkyGroup, string> = {
  day: "Day",
  agent: "Agent",
  project: "Project",
  room: "Room",
};

/** The level-2 target names the grouping; anything else is by day. */
export const townSkyGroupOf = (target: string | null): TownSkyGroup =>
  (TOWN_SKY_GROUPS as readonly string[]).includes(target ?? "")
    ? (target as TownSkyGroup)
    : "day";

/** Names World gives the things a star belongs to (Town's own read of World). */
export type TownSkyNames = {
  agent(identity: UsageAnalyticsIdentity | null): string | null;
  room(identity: UsageAnalyticsIdentity | null): string | null;
};

export type TownStar = {
  /** The run's row key: its card is `run:<key>`. */
  key: string;
  row: UsageRunRow;
  group: string;
  /** Position in the sky, 0–1 from the left and from the bottom. */
  x: number;
  y: number;
  /** Radius, 0–1 of the sky's height. */
  r: number;
  role: UsageRunRole | null;
  /** Tokens not read for its harness: a small hollow star. */
  hollow: boolean;
  /** A calls or context flag: ringed. */
  ringed: boolean;
  live: boolean;
};

export type TownConstellation = {
  key: string;
  label: string;
  /** Its slot across the sky, 0–1. */
  x0: number;
  x1: number;
  stars: TownStar[];
  /** The service's facts for the whole group (pull requests included). */
  metrics: UsageAnalyticsMetrics;
  /** "1.2M tokens · est. $4.20". */
  caption: string;
};

export type TownSky = {
  group: TownSkyGroup;
  from: number;
  until: number;
  stars: TownStar[];
  constellations: TownConstellation[];
  /** Fixer rounds on one item, in order: a line joins them. */
  lines: { item: string; keys: string[] }[];
  /** Grid lines across the sky: a token count and its height, 0–1. */
  ticks: { label: string; y: number }[];
  /**
   * By day: the window's seven days, each a slot across the sky, 0–1, with
   * its weekday alone for a narrow sky.
   */
  days: {
    key: string;
    label: string;
    weekday: string;
    x0: number;
    x1: number;
  }[];
};

const DAY_MS = 86_400_000;
const dayLabel = new Intl.DateTimeFormat(undefined, {
  weekday: "short",
  day: "numeric",
  timeZone: "UTC",
});
const weekdayLabel = new Intl.DateTimeFormat(undefined, {
  weekday: "short",
  timeZone: "UTC",
});

/** A group's card id after `group:`; a day is its index in the window. */
function constellationKey(
  group: TownSkyGroup,
  facts: UsageRunGroup,
  from: number,
) {
  if (group === "day")
    return `day:${Math.round((Date.parse(facts.dimension!) - from) / DAY_MS)}`;
  return `${group}:${facts.dimension ?? "none"}`;
}

function groupLabel(
  group: TownSkyGroup,
  facts: UsageRunGroup,
  data: WorldUsageAnalytics,
  names: TownSkyNames,
) {
  if (group === "day") return dayLabel.format(Date.parse(facts.dimension!));
  if (facts.dimension === null)
    return group === "agent"
      ? "No agent"
      : group === "project"
        ? "No project"
        : "No room";
  if (group === "project")
    return (
      data.projects.find((p) => p.id === facts.dimension)?.label ??
      "Earlier project"
    );
  if (group === "agent") return names.agent(facts.identity) ?? "Earlier agent";
  return names.room(facts.identity) ?? "Earlier room";
}

/** Log scale for tokens: 1k at the bottom, the week's heaviest at the top. */
function heights(rows: readonly UsageRunRow[]) {
  const known = rows.flatMap((r) =>
    r.total_tokens.value === null ? [] : [r.total_tokens.value],
  );
  const lo = Math.log10(1_000);
  const hi = Math.max(lo + 1, Math.log10(Math.max(1_000, ...known)));
  return (tokens: number) =>
    Math.min(
      1,
      Math.max(0, (Math.log10(Math.max(1, tokens)) - lo) / (hi - lo)),
    );
}

/**
 * Where the `index`th of `count` groups clusters, in the sky's 0–1 box
 * (y up): spread along an arc under the dome, the outer arc first and an
 * inner one past seven groups; its width and height.
 */
function townSkyCluster(index: number, count: number) {
  const rings = count > 7 ? 2 : 1;
  const outer = Math.ceil(count / rings);
  const inner = index >= outer;
  const along = inner ? index - outer : index;
  const of = inner ? count - outer : outer;
  const angle = (Math.PI * (along + 0.5)) / of;
  const reach = inner ? { x: 0.22, y: 0.36 } : { x: 0.42, y: 0.66 };
  const w = Math.min(0.14, 0.8 / outer);
  return {
    x: 0.5 - Math.cos(angle) * reach.x,
    y: 0.16 + Math.sin(angle) * reach.y,
    w,
    h: 0.16,
  };
}

/**
 * The week's runs as stars in the service's groups (`runs.groups`): which
 * runs join a constellation, its facts and their order all come from the
 * read; this places them.
 */
export function townSky(
  data: WorldUsageAnalytics,
  group: TownSkyGroup,
  names: TownSkyNames,
): TownSky {
  const runs = new Map(usageRunList(data.rows).map((row) => [row.key, row]));
  const from = data.window.from;
  const until = Math.max(data.window.until, from + 7 * DAY_MS);
  const height = heights([...runs.values()]);
  const groups = (data.runs?.groups[group] ?? []).flatMap((facts) => {
    const rows = facts.runs.flatMap((key) => runs.get(key) ?? []);
    return rows.length ? [{ facts, rows }] : [];
  });
  const stars: TownStar[] = [];
  const constellations: TownConstellation[] = groups.map(
    ({ facts, rows }, index) => {
      const key = constellationKey(group, facts, from);
      // By day: seven columns across the week. Any other grouping: one
      // cluster per group on an arc under the dome (two arcs past seven).
      const cluster =
        group === "day" ? null : townSkyCluster(index, groups.length);
      const slot = Number(key.slice(4));
      const x0 = cluster
        ? cluster.x - cluster.w / 2
        : Math.max(0, Math.min(6, slot)) / 7;
      const x1 = cluster ? cluster.x + cluster.w / 2 : x0 + 1 / 7;
      const span = cluster
        ? { from, length: until - from }
        : { from: from + slot * DAY_MS, length: DAY_MS };
      const mine = rows.map((row): TownStar => {
        const t = Math.min(
          1,
          Math.max(0, (row.run.first_at - span.from) / span.length),
        );
        const tokens = row.total_tokens.value;
        const hollow = tokens === null || !usageReadsTokens(row.run.harness);
        const lift = hollow ? 0 : height(tokens!);
        return {
          key: row.key,
          row,
          group: key,
          x: x0 + (0.08 + 0.84 * t) * (x1 - x0),
          y: cluster
            ? cluster.y + (hollow ? -0.55 : lift - 0.4) * cluster.h
            : hollow
              ? 0.05
              : 0.12 + 0.8 * lift,
          r: hollow ? 0.008 : 0.008 + 0.012 * lift,
          role: row.run.role,
          hollow,
          ringed: row.run.flags.some((f) => f.kind !== "round"),
          live: row.run.live,
        };
      });
      stars.push(...mine);
      return {
        key,
        label: groupLabel(group, facts, data, names),
        x0,
        x1,
        stars: mine,
        metrics: facts,
        caption: `${skyCount(facts.total_tokens.value)} tokens · ${usageCostText(facts)}`,
      };
    },
  );
  const lines = new Map<string, UsageRunRow[]>();
  for (const row of runs.values())
    if (row.run.role === "fixer" && row.run.item.key !== "none")
      lines.set(row.run.item.key, [
        ...(lines.get(row.run.item.key) ?? []),
        row,
      ]);
  const ticks: TownSky["ticks"] = [];
  for (let t = 1_000; t <= 1e9; t *= 10) {
    const y = 0.12 + 0.8 * height(t);
    if (y > 0.93) break;
    // A tick too close to the last one (where the scale tops out) is left out.
    if (ticks.length && y - ticks.at(-1)!.y < 0.06) continue;
    ticks.push({ label: skyCount(t), y });
  }
  return {
    group,
    from,
    until,
    stars,
    constellations,
    ticks,
    days:
      group === "day"
        ? Array.from({ length: 7 }, (_, slot) => ({
            key: `day:${slot}`,
            label: dayLabel.format(from + slot * DAY_MS),
            weekday: weekdayLabel.format(from + slot * DAY_MS),
            x0: slot / 7,
            x1: (slot + 1) / 7,
          }))
        : [],
    lines: [...lines.values()]
      .filter((list) => list.length > 1)
      .map((list) => ({
        item: list[0]!.run.item.label,
        keys: list
          .sort((a, b) => (a.run.round ?? 0) - (b.run.round ?? 0))
          .map((r) => r.key),
      })),
  };
}

/** Where an instant falls across the sky by day, 0–1, as a star would. */
function townSkyDayX(sky: Pick<TownSky, "from">, at: number) {
  const days = Math.min(7, Math.max(0, (at - sky.from) / DAY_MS));
  const slot = Math.min(6, Math.floor(days));
  return (slot + 0.08 + 0.84 * Math.min(1, days - slot)) / 7;
}

/** The chart's key in one line: what a star is and what its place says. */
export function townSkyKey(group: TownSkyGroup) {
  return group === "day"
    ? "Each star is one run (one harness session) · across: the day it began · up: its tokens, log scale · colour: its crew role"
    : `Each star is one run (one harness session), grouped by ${TOWN_SKY_GROUP_LABEL[group].toLowerCase()} · higher: more tokens · colour: its crew role`;
}

/**
 * How far back the logs were read (the service's `runs.reach`), for the
 * chart: by day, the part of the week before the latest time after which
 * every log was read is marked unread, with the harnesses it concerns.
 */
export function townSkyUnread(data: WorldUsageAnalytics, sky: TownSky) {
  const partial = (data.runs?.reach ?? []).filter(
    (reach) => reach.skipped > 0 && reach.since !== null,
  );
  if (sky.group !== "day" || !partial.length) return null;
  const since = Math.max(...partial.map((reach) => reach.since!));
  return {
    since,
    x1: townSkyDayX(sky, since),
    harnesses: partial.map((reach) => usageHarnessName(reach.harness)),
  };
}

/** "1.2M", "640k", "unknown": a token count in a label. */
export function skyCount(value: number | null) {
  if (value === null) return "unknown";
  if (value >= 1e6) return `${(value / 1e6).toFixed(value >= 1e7 ? 0 : 1)}M`;
  if (value >= 1e3) return `${Math.round(value / 1e3)}k`;
  return String(value);
}

/** Stars that carry a label by day: running and flagged ones. */
export const townStarLabelled = (star: TownStar) =>
  star.live || star.row.run.flags.length > 0;

/** The star's heading in its card and its accessible name. */
export function townStarTitle(star: TownStar) {
  const { run } = star.row;
  const item = run.item.key === "none" ? null : run.item.label;
  return [
    usageHarnessName(run.harness),
    run.role ? run.role : "no crew role",
    item,
  ]
    .filter(Boolean)
    .join(" · ");
}

/**
 * Hours of the horizon: per hour, the stack for one harness, or for every
 * harness together as the service counted it over all spans at once.
 */
export function townSkyline(
  data: WorldUsageAnalytics,
  harness: string | null,
): { start: number; building: number; checking: number; other: number }[] {
  const hours = data.runs?.at_once.hours ?? [];
  return hours.map((hour) => {
    const counts = harness ? hour.harnesses[harness] : hour.all;
    return {
      start: hour.start,
      building: counts?.building ?? 0,
      checking: counts?.checking ?? 0,
      other: counts?.other ?? 0,
    };
  });
}
