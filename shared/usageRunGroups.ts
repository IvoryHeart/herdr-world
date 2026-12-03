import type {
  UsageAnalyticsReadRow,
  UsageAnalyticsRow,
  UsageHarnessTokens,
  UsageMetric,
  UsageReach,
  UsageRunGroup,
  UsageRunGrouping,
  UsageWeek,
  UsageWeekDay,
  WorldUsageAnalytics,
  WorldUsageAnalyticsRead,
} from "./usageAnalytics";
import { USAGE_RUN_GROUPINGS } from "./usageAnalytics";
import type { UsageRunRow } from "./usageDerived";
import type { UsageSource } from "./usage";
import { HARNESS_LABELS } from "./harnessLabels";

/**
 * The groups of runs a run read publishes (change town-observatory-inside):
 * every grouping's runs joined to the service's group facts, so a view
 * shows a group's runs and totals without deriving either.
 */

/**
 * The group a run joins in `grouping`, as the service keys that grouping's
 * rows (server/src/usage/analytics.ts): its agent, project or room by the
 * run's identity, or the UTC day it began (the window's first day for a run
 * begun before it). Null is the unattributed group.
 */
export function usageRunDimension(
  row: Pick<UsageAnalyticsReadRow, "identity"> & { run: { first_at: number } },
  grouping: UsageRunGrouping,
  windowFrom: number,
): string | null {
  const id = row.identity;
  switch (grouping) {
    case "day":
      return new Date(Math.max(row.run.first_at, windowFrom))
        .toISOString()
        .slice(0, 10);
    case "agent":
      return id?.agent_id ?? null;
    case "project":
      return id?.project_id ?? null;
    case "room":
      return id?.workspace_id
        ? JSON.stringify([
            id.connection_id,
            id.connection_generation,
            id.workspace_id,
          ])
        : null;
  }
}

const UNKNOWN_METRIC: UsageMetric = { value: null, coverage: "unknown" };
const DAY_MS = 86_400_000;

/** A sum of metrics: unknown when none was read, partly read when some was. */
export function usageSumMetric(metrics: readonly UsageMetric[]): UsageMetric {
  const read = metrics.filter((m) => m.value !== null);
  if (!read.length) return { value: null, coverage: "unknown" };
  return {
    value: read.reduce((total, m) => total + m.value!, 0),
    coverage:
      read.length === metrics.length &&
      read.every((m) => m.coverage === "observed")
        ? "observed"
        : "partial",
  };
}

/** Harnesses in the order every view lists them: Claude, Codex, then by name. */
export function usageHarnessOrder(a: string, b: string) {
  const order = (h: string) => (h === "claude" ? 0 : h === "codex" ? 1 : 2);
  return order(a) - order(b) || a.localeCompare(b);
}

/** A run's time at work (World's own measure), by its row. */
export type UsageRunTime = (
  row: Pick<UsageRunRow, "key" | "active_ms">,
) => UsageMetric;

/**
 * Each run's time at work: World's own measure of the run, and of World's
 * measurements counted in it (a log run carries no time of its own; the
 * agent's measured time is the World row joined to it). Unknown when none
 * was measured, never 0.
 */
export function usageRunTimes(
  rows: readonly UsageAnalyticsRow[],
): UsageRunTime {
  const counted = new Map<string, UsageMetric[]>();
  for (const row of rows) {
    const into = row.run?.counted_in;
    if (into && row.active_ms.value !== null)
      counted.set(into, [...(counted.get(into) ?? []), row.active_ms]);
  }
  return (row) =>
    usageSumMetric(
      [row.active_ms, ...(counted.get(row.key) ?? [])].filter(
        (metric) => metric.value !== null,
      ),
    );
}

/** No time measured: every run's time unknown. */
const noTime: UsageRunTime = () => UNKNOWN_METRIC;

/**
 * Some runs' tokens and time at work split by harness: each harness's runs
 * and their tokens and time added up (unknown when none was read, never 0).
 */
export function usageHarnessSplit(
  runs: readonly Pick<
    UsageRunRow,
    "key" | "run" | "total_tokens" | "active_ms"
  >[],
  timeOf: UsageRunTime = noTime,
): UsageHarnessTokens[] {
  const by = new Map<string, { tokens: UsageMetric[]; time: UsageMetric[] }>();
  for (const row of runs) {
    const entry = by.get(row.run.harness) ?? { tokens: [], time: [] };
    entry.tokens.push(row.total_tokens);
    entry.time.push(timeOf(row));
    by.set(row.run.harness, entry);
  }
  return [...by]
    .sort(([a], [b]) => usageHarnessOrder(a, b))
    .map(([harness, { tokens, time }]) => ({
      harness,
      tokens: usageSumMetric(tokens),
      time: usageSumMetric(time),
      runs: tokens.length,
    }));
}

/** Each harness's share of what the split read of a measure; null unknown. */
function usageShares(
  split: readonly UsageHarnessTokens[],
  measure: "tokens" | "time",
) {
  const read = split.reduce((t, h) => t + (h[measure].value ?? 0), 0);
  return (h: UsageHarnessTokens) =>
    h[measure].value !== null && read > 0 ? h[measure].value / read : null;
}

/**
 * The harnesses World supports (shared/harnessLabels.ts, the list
 * Integrations shows) that have no run and no limits reading in the window.
 */
function usageUnused(used: Iterable<string>): string[] {
  const seen = new Set(used);
  return Object.keys(HARNESS_LABELS)
    .filter((harness) => !seen.has(harness))
    .sort(usageHarnessOrder);
}

/**
 * Whether this read's token logs were read on every host: some token
 * harness was read (a source that is not `unsupported`) and none of its
 * sources is unavailable or stale (a host that did not answer, or answered
 * only earlier). `missing` is a harness with no logs on that host, which
 * reads as none.
 */
export function usageTokensRead(sources: readonly UsageSource[]) {
  const token = sources.filter((s) => s.state !== "unsupported");
  return (
    token.length > 0 &&
    token.every((s) => s.state !== "unavailable" && s.state !== "stale")
  );
}

/**
 * The week's tokens per UTC day per harness, by the day each run began (a
 * run begun before the window counts on its first day), and each harness's
 * tokens and share of the tokens read. A day without runs is 0 only when
 * every host's token logs were read (`tokensRead`, usageTokensRead) and
 * every harness's logs after the day's start were read and listed;
 * otherwise it is unknown.
 */
export function usageWeek(
  runs: readonly UsageRunRow[],
  window: { from: number; until: number },
  reach: readonly UsageReach[],
  timeOf: UsageRunTime = noTime,
  limited: Iterable<string> = [],
  tokensRead = true,
): UsageWeek {
  const first = Math.floor(window.from / DAY_MS) * DAY_MS;
  const last = Math.floor(Math.max(window.from, window.until - 1) / DAY_MS);
  const byDay = new Map<string, UsageRunRow[]>();
  for (const row of runs) {
    const day = usageRunDimension(row, "day", window.from)!;
    byDay.set(day, [...(byDay.get(day) ?? []), row]);
  }
  const unread = (from: number) =>
    !tokensRead ||
    reach.some(
      (r) =>
        !r.listed || r.unreported > 0 || (r.since !== null && r.since >= from),
    );
  const days: UsageWeekDay[] = [];
  for (let at = first; at <= last * DAY_MS; at += DAY_MS) {
    const day = new Date(at).toISOString().slice(0, 10);
    const list = byDay.get(day) ?? [];
    days.push({
      day,
      from: at,
      tokens: list.length
        ? usageSumMetric(list.map((row) => row.total_tokens))
        : unread(at)
          ? UNKNOWN_METRIC
          : { value: 0, coverage: "observed" },
      // World's own measure covers every day it ran: a day without runs
      // had no agent at work.
      time: list.length
        ? usageSumMetric(list.map(timeOf))
        : { value: 0, coverage: "observed" },
      harnesses: usageHarnessSplit(list, timeOf),
      count: list.length,
      runs: [...list]
        .sort((a, b) => b.run.first_at - a.run.first_at)
        .map((row) => row.key),
    });
  }
  const harnesses = usageHarnessSplit(runs, timeOf);
  const share = usageShares(harnesses, "tokens");
  const timeShare = usageShares(harnesses, "time");
  return {
    days,
    harnesses: harnesses.map((h) => ({
      ...h,
      share: share(h),
      time_share: timeShare(h),
    })),
    unused: usageUnused([...harnesses.map((h) => h.harness), ...limited]),
  };
}

/**
 * Each grouping's groups with the runs that join them: the service's group
 * rows (their metrics count every fact of the group) and, for a run whose
 * group has no row, a group whose metrics are unknown, never zero. Days in
 * order; the rest heaviest first.
 */
export function usageRunGroups(
  runs: readonly UsageRunRow[],
  groups: WorldUsageAnalyticsRead["groups"],
  windowFrom: number,
  timeOf: UsageRunTime = noTime,
): Record<UsageRunGrouping, UsageRunGroup[]> {
  const out = {} as Record<UsageRunGrouping, UsageRunGroup[]>;
  for (const grouping of USAGE_RUN_GROUPINGS) {
    const rows = new Map(
      (groups?.[grouping] ?? []).map((row) => [row.key, row]),
    );
    const joined = new Map<string, UsageRunGroup>();
    for (const run of runs) {
      const dimension = usageRunDimension(run, grouping, windowFrom);
      const key = dimension ?? "unattributed";
      let group = joined.get(key);
      if (!group) {
        const row = rows.get(key);
        group = {
          key,
          dimension: row ? row.dimension : dimension,
          identity: row
            ? row.identity
            : grouping === "day"
              ? null
              : run.identity,
          active_ms: row?.active_ms ?? UNKNOWN_METRIC,
          waiting_on_you_ms: row?.waiting_on_you_ms ?? UNKNOWN_METRIC,
          observed_ms: row?.observed_ms ?? 0,
          tokens: row?.tokens ?? null,
          total_tokens: row?.total_tokens ?? UNKNOWN_METRIC,
          reported_cost_usd: row?.reported_cost_usd ?? UNKNOWN_METRIC,
          estimated_cost_usd: row?.estimated_cost_usd ?? UNKNOWN_METRIC,
          prs_opened: row?.prs_opened ?? UNKNOWN_METRIC,
          prs_merged: row?.prs_merged ?? UNKNOWN_METRIC,
          count: 0,
          run_tokens: UNKNOWN_METRIC,
          run_time: UNKNOWN_METRIC,
          runs: [],
          harnesses: [],
        };
        joined.set(key, group);
      }
      group.runs.push(run.key);
    }
    const byKey = new Map(runs.map((run) => [run.key, run]));
    for (const group of joined.values()) {
      const list = group.runs.map((key) => byKey.get(key)!);
      group.count = list.length;
      group.run_tokens = usageSumMetric(list.map((row) => row.total_tokens));
      group.run_time = usageSumMetric(list.map(timeOf));
      group.harnesses = usageHarnessSplit(list, timeOf);
    }
    out[grouping] = [...joined.values()].sort((a, b) =>
      grouping === "day"
        ? a.key.localeCompare(b.key)
        : (b.total_tokens.value ?? -1) - (a.total_tokens.value ?? -1) ||
          b.count - a.count ||
          a.key.localeCompare(b.key),
    );
  }
  return out;
}

/** Keeps the first `count` rows and the groups' runs among them. */
export function usageClipRows(data: WorldUsageAnalytics, count: number) {
  data.rows.length = Math.min(data.rows.length, count);
  if (!data.runs) return;
  const kept = new Set(data.rows.map((row) => row.key));
  const keep = (keys: readonly string[]) => keys.filter((key) => kept.has(key));
  // A group keeps its facts when its runs are clipped out: its totals
  // still rank it.
  for (const grouping of USAGE_RUN_GROUPINGS)
    data.runs.groups[grouping] = data.runs.groups[grouping].map((group) => ({
      ...group,
      runs: keep(group.runs),
    }));
  // Sums stay as derived from every run; only the lists of row keys shrink.
  data.runs.by_item = data.runs.by_item.map((item) => ({
    ...item,
    run_keys: keep(item.run_keys),
  }));
  data.runs.week = {
    ...data.runs.week,
    days: data.runs.week.days.map((day) => ({ ...day, runs: keep(day.runs) })),
  };
}
