import type {
  UsageAnalyticsReadRow,
  UsageMetric,
  UsageRunGroup,
  UsageRunGrouping,
  WorldUsageAnalytics,
  WorldUsageAnalyticsRead,
} from "./usageAnalytics";
import { USAGE_RUN_GROUPINGS } from "./usageAnalytics";
import type { UsageRunRow } from "./usageDerived";

/**
 * The groups of runs a run read publishes (change town-observatory-inside):
 * every grouping's runs joined to the service's group facts, so a view
 * shows a constellation's members and totals without deriving either.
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
          runs: [],
        };
        joined.set(key, group);
      }
      group.runs.push(run.key);
    }
    out[grouping] = [...joined.values()].sort((a, b) =>
      grouping === "day"
        ? a.key.localeCompare(b.key)
        : (b.total_tokens.value ?? -1) - (a.total_tokens.value ?? -1) ||
          b.runs.length - a.runs.length ||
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
  for (const grouping of USAGE_RUN_GROUPINGS)
    data.runs.groups[grouping] = data.runs.groups[grouping].flatMap((group) => {
      const runs = group.runs.filter((key) => kept.has(key));
      return runs.length ? [{ ...group, runs }] : [];
    });
}
