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

/** Where `count` gauges stand inside `room`: rows of up to four. */
function townDomeGaugeBoxes(room: TownBox, count: number): TownBox[] {
  if (!count) return [];
  const perRow = Math.min(4, count);
  const rows = Math.ceil(count / perRow);
  const w = room.x1 - room.x0;
  const h = room.y1 - room.y0;
  const size = Math.floor(Math.min(w / perRow, h / rows) * 0.72);
  const boxes: TownBox[] = [];
  for (let i = 0; i < count; i += 1) {
    const row = Math.floor(i / perRow);
    const inRow = Math.min(perRow, count - row * perRow);
    const col = i - row * perRow;
    const cx = room.x0 + (w * (col + 0.5)) / inRow;
    const cy = room.y0 + (h * (row + 0.5)) / rows;
    boxes.push({
      x0: Math.round(cx - size / 2),
      y0: Math.round(cy - size / 2),
      x1: Math.round(cx - size / 2) + size,
      y1: Math.round(cy - size / 2) + size,
    });
  }
  return boxes;
}

// ── Where things stand ─────────────────────────────────────────────────

/** The observatory's in-place shape over its building's box (townPlaces). */
export function townObservatoryInsideShape(house: TownBox): TownInPlaceShape {
  return {
    // The tags under the building are part of what the first level frames.
    box: { ...house, y1: house.y1 + TAGS },
    wall: { ...house, y0: house.y0 + T },
    keep: null,
    rise: 14 * T,
    spread: 8 * T,
    artPixel: 1 / D,
    door: { x: (house.x0 + house.x1) / 2, y: house.y1 },
  };
}

/** How far below the building its gauge tags reach, in world pixels. */
const TAGS = 3 * T;

export type TownDomeSpot = {
  gauge: TownBox;
  plate: TownBox;
  /** Where its tag hangs under the building (the tag sits above it). */
  tag: TownBox;
  /** Where agents at work stand under it: their feet's x and y. */
  feet: { x: number; y: number }[];
};

/** Close-up agents at most per gauge; the rest are a count. */
export const TOWN_DOME_AGENTS = 3;

/** Where the dome's gauges, plates, tags and agents stand inside `wall`. */
export function townDomeSpots(
  shape: TownInPlaceShape,
  count: number,
): TownDomeSpot[] {
  const wall = shape.wall!;
  const room = {
    x0: wall.x0 + 6,
    y0: wall.y0 + 76,
    x1: wall.x1 - 6,
    y1: wall.y0 + 136,
  };
  const under = {
    x0: shape.box.x0 - T,
    x1: shape.box.x1 + T,
    y: shape.box.y1 - 1,
  };
  const step = (under.x1 - under.x0) / Math.max(1, count);
  return townDomeGaugeBoxes(room, count).map((gauge, index) => {
    const cx = (gauge.x0 + gauge.x1) / 2;
    return {
      gauge,
      plate: {
        x0: gauge.x0 + 1,
        y0: gauge.y0 - 7,
        x1: gauge.x1 - 1,
        y1: gauge.y0 - 1,
      },
      tag: {
        x0: under.x0 + index * step + 2,
        y0: under.y,
        x1: under.x0 + (index + 1) * step - 2,
        y1: under.y + 1,
      },
      feet: Array.from({ length: TOWN_DOME_AGENTS }, (_, i) => ({
        x: cx + (i - 1) * 12,
        y: wall.y0 + 184,
      })),
    };
  });
}

/** The plaque that opens the sky chart and the telescope, inside `wall`. */
export function townDomeFixtures(shape: TownInPlaceShape) {
  const wall = shape.wall!;
  const cx = (wall.x0 + wall.x1) / 2;
  return {
    plaque: {
      x0: wall.x0 + 8,
      y0: wall.y0 + 44,
      x1: wall.x0 + 40,
      y1: wall.y0 + 60,
    },
    telescope: { x0: cx - 6, y0: wall.y0 + 30, x1: cx + 14, y1: wall.y0 + 70 },
  };
}

/**
 * The sky chart's areas in the second level `upper`: the stars inside the
 * planetarium's half-disc and the horizon skyline along its base.
 */
export function townSkyAreas(upper: TownBox) {
  const w = upper.x1 - upper.x0;
  const h = upper.y1 - upper.y0;
  const side = Math.round(w * 0.115);
  return {
    stars: {
      x0: upper.x0 + side,
      y0: upper.y0 + h * 0.43,
      x1: upper.x1 - side,
      y1: upper.y0 + h - 28,
    },
    skyline: {
      x0: upper.x0 + side,
      y0: upper.y0 + h - 26,
      x1: upper.x1 - side,
      y1: upper.y0 + h - 4,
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
};

const DAY_MS = 86_400_000;
const dayLabel = new Intl.DateTimeFormat(undefined, {
  weekday: "short",
  day: "numeric",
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
      const slots = group === "day" ? 7 : groups.length;
      const slot = group === "day" ? Number(key.slice(4)) : index;
      const x0 = Math.max(0, Math.min(slots - 1, slot)) / slots;
      const x1 = x0 + 1 / slots;
      const span =
        group === "day" ? { from: from + slot * DAY_MS, length: DAY_MS } : null;
      const mine = rows.map((row): TownStar => {
        const t = span
          ? (row.run.first_at - span.from) / span.length
          : (row.run.first_at - from) / (until - from);
        const tokens = row.total_tokens.value;
        const hollow = tokens === null || !usageReadsTokens(row.run.harness);
        return {
          key: row.key,
          row,
          group: key,
          x: x0 + (0.08 + 0.84 * Math.min(1, Math.max(0, t))) * (x1 - x0),
          y: hollow ? 0.05 : 0.12 + 0.8 * height(tokens!),
          r: hollow ? 0.008 : 0.008 + 0.012 * height(tokens!),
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
    ticks.push({ label: skyCount(t), y });
  }
  return {
    group,
    from,
    until,
    stars,
    constellations,
    ticks,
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
    run.role ? run.role : "unknown role",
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
