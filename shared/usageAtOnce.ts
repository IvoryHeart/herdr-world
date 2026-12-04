import type { UsageRunRole } from "./usage";
import type {
  UsageAnalyticsRun,
  UsageRunsAtOnce,
  UsageWork,
  UsageWorkCounts,
} from "./usageAnalytics";

/**
 * Runs at once, derived once on the service for every view and the CLI
 * (world-usage "Usage facts derived once for every view"): per harness and
 * every harness together, per hour, from each run's spans.
 */

const HOUR_MS = 3_600_000;

function usageWork(role: UsageRunRole | null): UsageWork {
  if (role === "worker" || role === "fixer") return "building";
  if (role === "reviewer" || role === "checker") return "checking";
  return "other";
}

const emptyWork = (): UsageWorkCounts => ({
  building: 0,
  checking: 0,
  other: 0,
});

/**
 * The most runs going at one moment within [from, until), per work: a sweep
 * over each run's spans. Spans are closed, so runs that touch overlap.
 *
 * @internal Exported for its tests.
 */
export function usagePeakAtOnce(
  runs: readonly { spans: readonly [number, number][]; work: UsageWork }[],
  from: number,
  until: number,
): UsageWorkCounts | null {
  const events: [number, 0 | 1, UsageWork][] = [];
  for (const run of runs)
    for (const [a, b] of run.spans)
      if (a < until && b >= from) {
        events.push([Math.max(a, from), 0, run.work]);
        events.push([Math.min(b, until), 1, run.work]);
      }
  if (!events.length) return null;
  // Starts before ends at one instant: closed spans that touch overlap.
  events.sort((x, y) => x[0] - y[0] || x[1] - y[1]);
  const now = emptyWork();
  let best: UsageWorkCounts | null = null;
  let bestTotal = 0;
  for (const [, end, work] of events) {
    now[work] += end ? -1 : 1;
    const total = now.building + now.checking + now.other;
    if (!end && total > bestTotal) {
      bestTotal = total;
      best = { ...now };
    }
  }
  return best;
}

const total = (c: UsageWorkCounts) => c.building + c.checking + c.other;

function hourly(
  runs: readonly UsageAnalyticsRun[],
  first: number,
  span: number,
) {
  const hours = Array.from({ length: span }, (_, i) => ({
    start: first + i * HOUR_MS,
    harnesses: {} as Record<string, UsageWorkCounts>,
    all: null as UsageWorkCounts | null,
  }));
  const recent = (list: readonly UsageAnalyticsRun[]) =>
    list
      .filter((run) => run.spans.some(([, b]) => b >= first))
      .map((run) => ({ spans: run.spans, work: usageWork(run.role) }));
  const byHarness = new Map<string, UsageAnalyticsRun[]>();
  for (const run of runs)
    byHarness.set(run.harness, [...(byHarness.get(run.harness) ?? []), run]);
  for (const [harness, list] of byHarness) {
    const mine = recent(list);
    for (const hour of hours) {
      const peak = usagePeakAtOnce(mine, hour.start, hour.start + HOUR_MS);
      if (peak) hour.harnesses[harness] = peak;
    }
  }
  // Every harness together: one sweep over all spans, so runs that never
  // overlap never count as at once.
  const every = recent(runs);
  for (const hour of hours)
    hour.all = usagePeakAtOnce(every, hour.start, hour.start + HOUR_MS);
  const peaks: Record<string, { count: number; start: number }> = {};
  let peakAll: { count: number; start: number } | null = null;
  let max = 0;
  for (const hour of hours) {
    for (const [harness, counts] of Object.entries(hour.harnesses))
      if (total(counts) > (peaks[harness]?.count ?? 0))
        peaks[harness] = { count: total(counts), start: hour.start };
    if (hour.all) {
      max = Math.max(max, total(hour.all));
      if (total(hour.all) > (peakAll?.count ?? 0))
        peakAll = { count: total(hour.all), start: hour.start };
    }
  }
  return { hours, harnesses: [...byHarness.keys()], peaks, peakAll, max };
}

/**
 * Runs at once in each of the last 24 hours (ending with the read's hour),
 * per harness and every harness together at the busiest moment of each
 * hour, from each run's spans; and the busiest hour of the whole window.
 */
export function usageRunsAtOnce(
  runs: readonly UsageAnalyticsRun[],
  observedAt: number,
  windowFrom: number,
): UsageRunsAtOnce {
  const end = Math.floor(observedAt / HOUR_MS) * HOUR_MS;
  const day = hourly(runs, end - 23 * HOUR_MS, 24);
  const span = Math.min(
    8 * 24,
    Math.max(1, Math.ceil((observedAt - windowFrom) / HOUR_MS)),
  );
  const week = hourly(runs, end - (span - 1) * HOUR_MS, span);
  const order = (h: string) => (h === "claude" ? 0 : h === "codex" ? 1 : 2);
  return {
    hours: day.hours,
    harnesses: day.harnesses.sort(
      (a, b) => order(a) - order(b) || a.localeCompare(b),
    ),
    day_peaks: day.peaks,
    week_peaks: week.peaks,
    day_peak_all: day.peakAll,
    week_peak_all: week.peakAll,
    max: day.max,
  };
}
