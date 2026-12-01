import type { UsageRunRole } from "../../../../shared/usage";
import type {
  UsageAnalyticsMetrics,
  UsagePace,
  WorldUsageAnalytics,
} from "../../../../shared/usageAnalytics";
import {
  usageCostText,
  usageEvenPercent,
  usageHarnessName,
  usagePaceAt,
  usageRunList,
  usageSumRows,
  usageWork,
  type UsageRunRow,
} from "../../../../shared/usageDerived";
import {
  usageReader,
  usageReadsTokens,
} from "../../../../shared/usageHarnesses";
import type { TownBox } from "./townInPlace";
import {
  townObservatoryFrom,
  type TownObservatoryCell,
  type TownObservatoryDial,
} from "./townObservatoryModel";

/**
 * The observatory inside (change town-observatory-inside): what its dome and
 * its sky chart show, from the one usage read and Town's agents. Every fact
 * here (pace, item, round, flags, runs at once, totals) comes derived from
 * the service (shared/usageDerived.ts); this file only places them: which
 * gauges stand in the dome, where each star sits and which constellation it
 * joins. Unknown stays unknown: a covered gauge, a hollow star, never 0.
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
export function townDomeCoveredWhy(harness: string, note: string | null) {
  if (note) return note;
  return usageReader(harness).limits
    ? "No reading seen on this host yet."
    : `World has no limits reader for ${usageHarnessName(harness)}.`;
}

function ring(
  label: "5 h" | "week",
  cell: TownObservatoryCell,
  paces: readonly UsagePace[],
  stale: boolean,
  now: number,
): TownDomeRing {
  const minutes = label === "5 h" ? 300 : 10080;
  // The host whose reading the gauge shows: the one with the least left.
  const mine = paces
    .filter((p) => p.window_minutes === minutes || p.window_minutes === null)
    .sort((a, b) => (b.used_percent ?? 101) - (a.used_percent ?? 101));
  const raw = mine[0] ?? null;
  const pace = raw ? usagePaceAt(raw, now) : null;
  const even =
    pace && !stale && pace.verdict !== "unknown"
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
        ring("5 h", dial.cells[0]!, hosts, dial.stale, now),
        ring("week", dial.cells[1]!, hosts, dial.stale, now),
      ],
      atWork: dial.atWork,
      hosts,
    };
  });
}

/** Where `count` gauges stand inside `room`: rows of up to four. */
export function townDomeGaugeBoxes(room: TownBox, count: number): TownBox[] {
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
  agent(row: UsageRunRow): string | null;
  room(row: UsageRunRow): string | null;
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
};

const DAY_MS = 86_400_000;
const dayLabel = new Intl.DateTimeFormat(undefined, {
  weekday: "short",
  day: "numeric",
  timeZone: "UTC",
});

function groupKey(
  row: UsageRunRow,
  group: TownSkyGroup,
  from: number,
): [string, number] {
  const id = row.identity;
  switch (group) {
    case "day":
      return [
        `day:${Math.floor((row.run.first_at - from) / DAY_MS)}`,
        row.run.first_at,
      ];
    case "agent":
      return [
        id?.agent_id
          ? `agent:${id.agent_id}`
          : id?.pane_id
            ? `pane:${id.connection_id}:${id.pane_id}`
            : "agent:none",
        0,
      ];
    case "project":
      return [`project:${id?.project_id ?? "none"}`, 0];
    case "room":
      return [
        id?.workspace_id
          ? `room:${id.connection_id}:${id.workspace_id}`
          : "room:none",
        0,
      ];
  }
}

function groupLabel(
  key: string,
  group: TownSkyGroup,
  row: UsageRunRow,
  data: WorldUsageAnalytics,
  names: TownSkyNames,
  from: number,
) {
  if (group === "day") {
    const index = Number(key.slice(4));
    return dayLabel.format(from + index * DAY_MS);
  }
  if (key.endsWith(":none"))
    return group === "agent"
      ? "No agent"
      : group === "project"
        ? "No project"
        : "No room";
  if (group === "project")
    return (
      data.projects.find((p) => p.id === row.identity?.project_id)?.label ??
      "Earlier project"
    );
  if (group === "agent") return names.agent(row) ?? "Earlier agent";
  return names.room(row) ?? "Earlier room";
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

/** The week's runs as stars, grouped into constellations by `group`. */
export function townSky(
  data: WorldUsageAnalytics,
  group: TownSkyGroup,
  names: TownSkyNames,
): TownSky {
  const runs = usageRunList(data.rows);
  const from = data.window.from;
  const until = Math.max(data.window.until, from + 7 * DAY_MS);
  const height = heights(runs);
  const groups = new Map<string, UsageRunRow[]>();
  for (const row of runs) {
    const [key] = groupKey(row, group, from);
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  // Days in order; other groupings heaviest first.
  const keys = [...groups.keys()];
  const tokens = (key: string) =>
    groups.get(key)!.reduce((t, r) => t + (r.total_tokens.value ?? 0), 0);
  if (group === "day")
    keys.sort((a, b) => Number(a.slice(4)) - Number(b.slice(4)));
  else
    keys.sort(
      (a, b) =>
        tokens(b) - tokens(a) ||
        groups.get(b)!.length - groups.get(a)!.length ||
        a.localeCompare(b),
    );
  const stars: TownStar[] = [];
  const constellations: TownConstellation[] = keys.map((key, index) => {
    const rows = groups.get(key)!;
    const slots = group === "day" ? 7 : keys.length;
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
    const metrics = usageSumRows(rows);
    return {
      key,
      label: groupLabel(key, group, rows[0]!, data, names, from),
      x0,
      x1,
      stars: mine,
      metrics,
      caption: `${skyCount(metrics.total_tokens.value)} tokens · ${usageCostText(metrics)}`,
    };
  });
  const lines = new Map<string, UsageRunRow[]>();
  for (const row of runs)
    if (row.run.role === "fixer" && row.run.item.key !== "none")
      lines.set(row.run.item.key, [
        ...(lines.get(row.run.item.key) ?? []),
        row,
      ]);
  return {
    group,
    from,
    until,
    stars,
    constellations,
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

/** The roles' colours, by work, so the legend and the stars agree. */
export const townStarWork = (role: UsageRunRole | null) => usageWork(role);

/** Hours of the horizon: per hour, the stack for one harness or all. */
export function townSkyline(
  data: WorldUsageAnalytics,
  harness: string | null,
): { start: number; building: number; checking: number; other: number }[] {
  const hours = data.runs?.at_once.hours ?? [];
  return hours.map((hour) => {
    const pick = harness
      ? [hour.harnesses[harness]].filter(Boolean)
      : Object.values(hour.harnesses);
    const sum = { building: 0, checking: 0, other: 0 };
    for (const counts of pick) {
      sum.building += counts!.building;
      sum.checking += counts!.checking;
      sum.other += counts!.other;
    }
    return { start: hour.start, ...sum };
  });
}
