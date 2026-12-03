import {
  USAGE_LIMIT_STALE_MS,
  usageLimitExpired,
  type UsageLimit,
  type UsageLimitWindow,
  type UsageRunRole,
  type UsageSource,
} from "./usage";
import type {
  UsageAnalyticsMetrics,
  UsageAnalyticsReadRow,
  UsageAnalyticsRow,
  UsageAnalyticsRun,
  UsageAnalyticsRunRead,
  UsageItem,
  UsageItemTotal,
  UsageMetric,
  UsagePace,
  UsageRoleTotal,
  UsageReach,
  UsageRunFlag,
  UsageRunsAtOnce,
  UsageRunsSummary,
  UsageWork,
  UsageWorkCounts,
  WorldUsageAnalytics,
  WorldUsageAnalyticsRead,
} from "./usageAnalytics";
import { HARNESS_LABELS } from "./harnessLabels";
import { usageReadsTokens } from "./usageHarnesses";
import {
  usageHarnessSplit,
  usageRunTimes,
  type UsageRunTime,
  usageRunGroups,
  usageSumMetric,
  usageWeek,
} from "./usageRunGroups";

/**
 * The facts World derives from a usage read once, on the service, for every
 * view and the CLI (world-usage "Usage facts derived once for every view"):
 * each limit window's pace, each run's item, fixer round and flags, runs at
 * once per harness per hour, and totals by role and by item. Pure, and the
 * words every view and the CLI print them in, so they say the same thing.
 * Anything the read does not say is "unknown", never zero.
 */

const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

// ── Words ───────────────────────────────────────────────────────────────

export const USAGE_WORK: readonly UsageWork[] = [
  "building",
  "checking",
  "other",
];
export const USAGE_WORK_LABEL: Record<UsageWork, string> = {
  building: "Building",
  checking: "Reviewing and checking",
  other: "Other or no crew role",
};
function usageWork(role: UsageRunRole | null): UsageWork {
  if (role === "worker" || role === "fixer") return "building";
  if (role === "reviewer" || role === "checker") return "checking";
  return "other";
}

const ROLE_ORDER: (UsageRunRole | null)[] = [
  "worker",
  "fixer",
  "reviewer",
  "checker",
  "scout",
  null,
];
const ROLE_LABEL: Record<UsageRunRole, string> = {
  worker: "Worker",
  fixer: "Fixer",
  reviewer: "Reviewer",
  checker: "Checker",
  scout: "Scout",
};
/** A run whose first prompt names no crew role has "No crew role". */
export const usageRoleLabel = (role: UsageRunRole | null) =>
  role ? (ROLE_LABEL[role] ?? role) : "No crew role";

const HARNESS_NAMES: Record<string, string> = {
  claude: "Claude",
  codex: "Codex",
};
/** "Claude", "Codex", "Pi", "Antigravity": a harness by name. */
export const usageHarnessName = (harness: string) =>
  HARNESS_NAMES[harness] ??
  HARNESS_LABELS[harness] ??
  harness.charAt(0).toUpperCase() + harness.slice(1);

/** "950", "12k", "1.2M"; null is "unknown", never 0. */
export function usageCount(value: number | null | undefined) {
  if (value === null || value === undefined) return "unknown";
  const abs = Math.abs(value);
  if (abs < 1000) return String(Math.round(value));
  if (abs < 10_000) return `${(value / 1000).toFixed(1).replace(/\.0$/, "")}k`;
  if (abs < 1_000_000) return `${Math.round(value / 1000)}k`;
  if (abs < 10_000_000)
    return `${(value / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  return `${Math.round(value / 1_000_000)}M`;
}

/** "45 min", "3.5 h", "30 h": time spent at a glance. */
export function usageDuration(ms: number) {
  const minutes = Math.round(ms / 60_000);
  if (minutes < 60) return `${minutes} min`;
  const hours = ms / HOUR_MS;
  return hours < 10
    ? `${hours.toFixed(1).replace(/\.0$/, "")} h`
    : `${Math.round(hours)} h`;
}

/** Days and hours until a time, in words: "2 d 4 h", "3 h 10 min". */
function usageSpan(ms: number) {
  const minutes = Math.max(0, Math.round(ms / 60_000));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24)
    return `${hours} h ${minutes % 60} min`.replace(/ 0 min$/, "");
  return `${Math.floor(hours / 24)} d ${hours % 24} h`.replace(/ 0 h$/, "");
}

const dayTime = new Intl.DateTimeFormat(undefined, {
  weekday: "short",
  hour: "2-digit",
  minute: "2-digit",
});
const clockTime = new Intl.DateTimeFormat(undefined, {
  hour: "2-digit",
  minute: "2-digit",
});
/** "Tue 14:00", in the reader's time zone. */
export const usageTime = (at: number) => dayTime.format(at);
/** "14:00" within a day of `now`, else "Tue 14:00". */
const usageClock = (at: number, now: number) =>
  Math.abs(at - now) < DAY_MS - HOUR_MS
    ? clockTime.format(at)
    : dayTime.format(at);

/** A metric in words: "unknown", or its value, "(partly read)" when partial. */
export function usageMetricText(
  metric: UsageMetric,
  format: (value: number) => string,
) {
  if (metric.value === null) return "unknown";
  return metric.coverage === "partial"
    ? `${format(metric.value)} (partly read)`
    : format(metric.value);
}

const money = (value: number) =>
  `$${value < 10 ? value.toFixed(2) : Math.round(value)}`;

/**
 * Cost the harness reported, else World's estimate from list prices, said
 * as one ("est. $4.20"); "unknown" when neither was read, never $0.
 */
export function usageCostText(metrics: UsageAnalyticsMetrics) {
  if (metrics.reported_cost_usd.value !== null)
    return `${usageMetricText(metrics.reported_cost_usd, money)} reported`;
  if (metrics.estimated_cost_usd.value !== null)
    return `est. ${usageMetricText(metrics.estimated_cost_usd, money)}`;
  return "unknown";
}

// ── Pace ────────────────────────────────────────────────────────────────

/** Under this projected share at the reset, the window is left unused. */
const USAGE_PACE_UNUSED_PERCENT = 80;
/** Before this share of a window has passed, its pace is not judged. */
const USAGE_PACE_MIN_ELAPSED = 0.1;

type PaceJudgement = Pick<
  UsagePace,
  "verdict" | "projected_percent" | "runs_out_at"
>;
const UNKNOWN: PaceJudgement = {
  verdict: "unknown",
  projected_percent: null,
  runs_out_at: null,
};

/** @internal One window's pace from its level when it was last seen. */
export function usageWindowPace(
  window: UsageLimitWindow,
  observedAt: number,
): PaceJudgement {
  const length = window.window_minutes * 60_000;
  if (window.resets_at === null || !(length > 0)) return UNKNOWN;
  const elapsed = length - (window.resets_at - observedAt);
  if (elapsed < length * USAGE_PACE_MIN_ELAPSED || elapsed <= 0)
    return { verdict: "too-soon", projected_percent: null, runs_out_at: null };
  const used = Math.min(100, Math.max(0, window.used_percent));
  if (used >= 100)
    return {
      verdict: "reached",
      projected_percent: 100,
      runs_out_at: observedAt,
    };
  const projected = (used * length) / Math.min(elapsed, length);
  if (projected >= 100)
    return {
      verdict: "early",
      projected_percent: projected,
      runs_out_at:
        used > 0 ? observedAt + ((100 - used) * elapsed) / used : null,
    };
  return {
    verdict: projected < USAGE_PACE_UNUSED_PERCENT ? "unused" : "on-track",
    projected_percent: projected,
    runs_out_at: null,
  };
}

/** Where even use of a window would be at `now`: the share of it passed. */
export function usageEvenPercent(
  minutes: number | null,
  resetsAt: number | null,
  now: number,
) {
  if (minutes === null || resetsAt === null || !(minutes > 0)) return null;
  const length = minutes * 60_000;
  return Math.min(
    100,
    Math.max(0, (100 * (length - (resetsAt - now))) / length),
  );
}

/**
 * Every limit window's pace, per host, judged at `now` (the read's time). A
 * refusal is "reached"; a reading too old or past its reset, and a window
 * without a reset time, is "unknown", never another verdict.
 *
 * @internal Exported for its tests.
 */
export function usagePaces(
  limits: readonly UsageLimit[],
  now: number,
): UsagePace[] {
  const out: UsagePace[] = [];
  for (const limit of limits) {
    if (
      (limit.state !== "available" && limit.state !== "stale") ||
      limit.observed_at === null
    )
      continue;
    const seen = limit.observed_at;
    const stale =
      limit.state === "stale" ||
      usageLimitExpired(seen, limit.windows, now, limit.reached);
    const base = {
      connection_id: limit.connection_id,
      connection_generation: limit.connection_generation,
      harness: limit.harness,
      observed_at: seen,
    };
    if (limit.reached) {
      out.push({
        ...base,
        window_minutes: limit.reached.window_minutes,
        used_percent: null,
        resets_at: limit.reached.resets_at,
        even_percent: usageEvenPercent(
          limit.reached.window_minutes,
          limit.reached.resets_at,
          now,
        ),
        ...(stale
          ? UNKNOWN
          : { verdict: "reached", projected_percent: null, runs_out_at: null }),
      });
      continue;
    }
    for (const window of [...limit.windows].sort(
      (a, b) => b.window_minutes - a.window_minutes,
    ))
      out.push({
        ...base,
        window_minutes: window.window_minutes,
        used_percent: Math.min(100, Math.max(0, window.used_percent)),
        resets_at: window.resets_at,
        even_percent: usageEvenPercent(
          window.window_minutes,
          window.resets_at,
          now,
        ),
        ...(stale ? UNKNOWN : usageWindowPace(window, seen)),
      });
  }
  return out;
}

/**
 * A pace as it stands at `now`, later than the read: a reading that has
 * since aged past its reset or the stale age claims no pace.
 */
export function usagePaceAt(pace: UsagePace, now: number): UsagePace {
  const expired =
    now - pace.observed_at > USAGE_LIMIT_STALE_MS ||
    (pace.resets_at !== null && pace.resets_at <= now);
  return expired && pace.verdict !== "unknown" ? { ...pace, ...UNKNOWN } : pace;
}

/** Why a pace is unknown, in words. */
const unknownPace = (pace: UsagePace) =>
  pace.resets_at === null
    ? "Pace unknown: no reset time"
    : "Pace unknown: the last reading is too old";

/** The pace in a sentence, for a budget card and the CLI. */
export function usagePaceText(
  pace: UsagePace,
  now: number,
  time: (at: number) => string = usageTime,
) {
  const when = pace.resets_at === null ? null : time(pace.resets_at);
  switch (pace.verdict) {
    case "reached":
      return when ? `Limit reached; resets ${when}` : "Limit reached";
    case "early":
      return pace.runs_out_at !== null && pace.resets_at !== null
        ? `Runs out around ${time(pace.runs_out_at)}, ${usageSpan(
            pace.resets_at - Math.max(now, pace.runs_out_at),
          )} before it resets`
        : "Runs out before it resets";
    case "unused":
      return `On pace to leave about ${Math.round(
        100 - (pace.projected_percent ?? 0),
      )}% unused${when ? ` when it resets ${when}` : ""}`;
    case "on-track":
      return when
        ? `On track to be used by the reset, ${when}`
        : "On track to be used by the reset";
    case "too-soon":
      return when
        ? `Too early in the window to tell; resets ${when}`
        : "Too early in the window to tell";
    default:
      return unknownPace(pace);
  }
}

/** The pace in a few words, for a gauge's tag. */
export function usagePaceShort(pace: UsagePace, now: number) {
  switch (pace.verdict) {
    case "reached":
      return "Limit reached";
    case "early":
      return pace.runs_out_at === null
        ? "Runs out early"
        : `Runs out around ${usageClock(pace.runs_out_at, now)}`;
    case "unused":
      return `About ${Math.round(100 - (pace.projected_percent ?? 0))}% left unused`;
    case "on-track":
      return "On track";
    case "too-soon":
      return "Too soon to tell";
    default:
      return "Pace unknown";
  }
}

/**
 * A limit window's verdict for a board: its tone (green on pace, red runs
 * out or reached, grey unknown) and its line, long ("Too fast: runs out
 * about 23:58", "On pace: about 32% by the reset") and short for a phone
 * ("Runs out ~23:58", "On pace"). A stale reading says "Out of date".
 */
export function usagePaceVerdict(
  pace: UsagePace | null,
  now: number,
  stale = false,
): { tone: "good" | "bad" | "unknown"; text: string; short: string } {
  if (stale)
    return { tone: "unknown", text: "Out of date", short: "Out of date" };
  if (!pace)
    return { tone: "unknown", text: "Pace unknown", short: "Pace unknown" };
  switch (pace.verdict) {
    case "reached":
      return { tone: "bad", text: "Limit reached", short: "Limit reached" };
    case "early": {
      const at =
        pace.runs_out_at === null ? null : usageClock(pace.runs_out_at, now);
      return at
        ? {
            tone: "bad",
            text: `Too fast: runs out about ${at}`,
            short: `Runs out ~${at}`,
          }
        : { tone: "bad", text: "Too fast: runs out early", short: "Too fast" };
    }
    case "unused":
    case "on-track":
      return {
        tone: "good",
        text:
          pace.projected_percent === null
            ? "On pace"
            : `On pace: about ${Math.min(100, Math.round(pace.projected_percent))}% by the reset`,
        short: "On pace",
      };
    case "too-soon":
      return {
        tone: "unknown",
        text: "Too soon to tell",
        short: "Too soon to tell",
      };
    default:
      return { tone: "unknown", text: "Pace unknown", short: "Pace unknown" };
  }
}

/** "Resets 01:30 (in 2 h 30 min)"; the short form leaves out the wait. */
export function usageResetText(
  resetsAt: number | null,
  now: number,
  short = false,
) {
  if (resetsAt === null) return "Reset time unknown";
  const at = `Resets ${usageClock(resetsAt, now)}`;
  return short || resetsAt <= now
    ? at
    : `${at} (in ${usageSpan(resetsAt - now)})`;
}

/** Tokens at a glance: "950", "12 k", "486 M", "2.51 B"; null is "unknown". */
export function usageTokenText(value: number | null | undefined) {
  if (value === null || value === undefined) return "unknown";
  const abs = Math.abs(value);
  const fixed = (n: number, digits: number) =>
    n.toFixed(digits).replace(/\.?0+$/, "");
  if (abs < 1000) return String(Math.round(value));
  if (abs < 1_000_000)
    return `${abs < 10_000 ? fixed(value / 1000, 1) : Math.round(value / 1000)} k`;
  if (abs < 1_000_000_000)
    return `${abs < 10_000_000 ? fixed(value / 1_000_000, 1) : Math.round(value / 1_000_000)} M`;
  return `${fixed(value / 1_000_000_000, abs < 10_000_000_000 ? 2 : 1)} B`;
}

// ── Runs ────────────────────────────────────────────────────────────────

/** A run that answered within this long of the read counts as live. */
const USAGE_LIVE_MS = 10 * 60_000;
/** A context this full is flagged: the run is carrying a lot each call. */
const USAGE_CONTEXT_FULL = 0.8;
/** A run with this many times its role's typical calls is flagged. */
const USAGE_CALLS_MULTIPLE = 3;
/** ...and at least this many calls. */
const USAGE_CALLS_MIN = 20;

/** A run's item: its validated pull request, else its branch, else none. */
function usageItem(run: UsageAnalyticsRunRead, key = ""): UsageItem {
  // A pull request has its branch but no validated link proves it: name
  // none, and join no other run.
  if (run.attribution === "ambiguous" && run.branch)
    return {
      key: `run:${key}`,
      label: `${run.branch} (pull request unknown)`,
      number: null,
    };
  if (run.pull_request)
    return {
      key: run.pull_request.key,
      label:
        run.pull_request.number !== null
          ? `#${run.pull_request.number}`
          : (run.branch ?? "pull request"),
      number: run.pull_request.number,
    };
  if (run.branch)
    return { key: `branch:${run.branch}`, label: run.branch, number: null };
  return { key: "none", label: "No branch", number: null };
}

/** A flag in words: "fixer round 2 on #405", "84 calls, 4× a typical…". */
export function usageFlagText(flag: UsageRunFlag) {
  switch (flag.kind) {
    case "round":
      return `fixer round ${flag.round} on ${flag.item}`;
    case "calls":
      return `${flag.calls} calls, ${flag.multiple}× a typical ${(
        flag.role ? usageRoleLabel(flag.role) : "unknown-role"
      ).toLowerCase()} run`;
    default:
      return `context ${flag.percent}% full`;
  }
}

/**
 * A log run that counts a World run's work: the same harness on the same
 * connection and runtime generation, of the same agent and pane or ones it
 * no longer knows (a stale pane), going at the same time. The service joins
 * the two itself when it can tie the agent to the run; this catches the rest.
 */
function sameWork(world: UsageAnalyticsReadRow, log: UsageAnalyticsReadRow) {
  const a = world.identity;
  const b = log.identity;
  return (
    log.run?.source === "session-log" &&
    log.run.harness === world.run?.harness &&
    !!a &&
    !!b &&
    a.connection_id === b.connection_id &&
    a.connection_generation === b.connection_generation &&
    (b.agent_id === null || b.agent_id === a.agent_id) &&
    (b.pane_id === null || b.pane_id === a.pane_id) &&
    world.run.spans.some(([from, to]) =>
      log.run!.spans.some(([start, end]) => start <= to && from <= end),
    )
  );
}

function median(values: readonly number[]) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2
    ? sorted[mid]!
    : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** A row with its run: one star of the week. */
export type UsageRunRow = UsageAnalyticsRow & {
  dimension: string;
  run: UsageAnalyticsRun;
};

/**
 * The rows with each run's item, fixer round, flags and live state. World's
 * measurement alone is a run of its own (a harness whose logs World cannot
 * read, or an agent whose log has no run yet); it is `counted_in` a log run
 * World could not join it to that plainly counts the same work.
 */
function usageDeriveRuns(
  rows: readonly UsageAnalyticsReadRow[],
  observedAt: number,
): UsageAnalyticsRow[] {
  const out = rows.map((row): UsageAnalyticsRow => {
    const { run, ...rest } = row;
    if (!run) return rest;
    const counted =
      run.source === "world" &&
      row.dimension !== null &&
      usageReadsTokens(run.harness)
        ? rows.find((other) => sameWork(row, other))
        : undefined;
    const context_percent =
      run.context?.window_tokens && run.context.window_tokens > 0
        ? Math.min(
            100,
            Math.round(
              (100 * run.context.used_tokens) / run.context.window_tokens,
            ),
          )
        : null;
    return {
      ...rest,
      run: {
        ...run,
        item: usageItem(run, row.key),
        round: null,
        flags: [],
        live: run.context !== null || observedAt - run.last_at <= USAGE_LIVE_MS,
        context_percent,
        counted_in: counted?.key ?? null,
      },
    };
  });
  const runs = usageRunList(out);
  // Fixer rounds per item, oldest first.
  const fixers = new Map<string, UsageAnalyticsRun[]>();
  for (const { run } of runs)
    if (run.role === "fixer" && run.item.key !== "none")
      fixers.set(run.item.key, [...(fixers.get(run.item.key) ?? []), run]);
  for (const list of fixers.values()) {
    list.sort((a, b) => a.first_at - b.first_at);
    list.forEach((run, index) => {
      run.round = index + 1;
      if (index > 0)
        run.flags.push({
          kind: "round",
          round: index + 1,
          item: run.item.label,
        });
    });
  }
  // Calls against the typical run of the same role and harness.
  const byKind = new Map<string, number[]>();
  const kind = (run: UsageAnalyticsRun) => `${run.harness}:${run.role ?? ""}`;
  for (const { run } of runs)
    if (run.calls !== null)
      byKind.set(kind(run), [...(byKind.get(kind(run)) ?? []), run.calls]);
  for (const { run } of runs) {
    const calls = byKind.get(kind(run));
    const typical = calls && calls.length >= 3 ? median(calls) : null;
    if (
      typical &&
      run.calls !== null &&
      run.calls >= USAGE_CALLS_MULTIPLE * typical &&
      run.calls >= USAGE_CALLS_MIN
    )
      run.flags.push({
        kind: "calls",
        calls: run.calls,
        typical,
        multiple: Math.round(run.calls / typical),
        role: run.role,
      });
    if (
      run.context_percent !== null &&
      run.context_percent >= USAGE_CONTEXT_FULL * 100
    )
      run.flags.push({ kind: "context", percent: run.context_percent });
  }
  return out;
}

/** The read's runs, leaving out World measurements a log run counts. */
export function usageRunList(
  rows: readonly UsageAnalyticsRow[],
): UsageRunRow[] {
  return rows.filter(
    (row): row is UsageRunRow =>
      !!row.run && row.dimension !== null && row.run.counted_in === null,
  );
}

/** A run's numbers, saying plainly what its harness does not expose. */
export function usageRunFacts(row: UsageRunRow) {
  const { run } = row;
  if (run.source === "world")
    return [
      row.active_ms.value === null
        ? "at work unknown"
        : `at work ${usageDuration(row.active_ms.value)}`,
      row.waiting_on_you_ms.value
        ? `waited on you ${usageDuration(row.waiting_on_you_ms.value)}`
        : null,
      usageReadsTokens(run.harness)
        ? "tokens unknown: no log run joined"
        : "tokens and cost not available for this harness",
    ]
      .filter(Boolean)
      .join(" · ");
  return [
    `${usageCount(row.total_tokens.value)} tokens`,
    run.calls === null ? null : `${run.calls} calls`,
    `largest prompt ${usageCount(run.max_prompt_tokens)}`,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** The run in an agent's pane, its newest when several match. */
export function usageRunForPane(
  runs: readonly UsageRunRow[],
  target: { connectionId: string; generation: number; paneId: string },
) {
  let best: UsageRunRow | null = null;
  for (const row of runs)
    if (
      row.identity?.connection_id === target.connectionId &&
      row.identity.connection_generation === target.generation &&
      row.identity.pane_id === target.paneId &&
      (!best || row.run.last_at > best.run.last_at)
    )
      best = row;
  return best;
}

// ── Runs at once ────────────────────────────────────────────────────────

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
function usageRunsAtOnce(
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

// ── Totals by role and by item ──────────────────────────────────────────

const known = (rows: readonly UsageRunRow[]) =>
  rows.flatMap((row) =>
    row.total_tokens.value === null ? [] : [row.total_tokens.value],
  );
const sum = (values: readonly number[]) =>
  values.length ? values.reduce((a, b) => a + b, 0) : null;

/** @internal Exported for its tests. */
export function usageByRole(runs: readonly UsageRunRow[]): UsageRoleTotal[] {
  return ROLE_ORDER.flatMap((role) => {
    const list = runs.filter((row) => row.run.role === role);
    if (!list.length) return [];
    const tokens = known(list);
    return [
      {
        role,
        runs: list.length,
        tokens: sum(tokens),
        per_run: median(tokens),
        calls_per_run: median(
          list.flatMap((row) =>
            row.run.calls === null ? [] : [row.run.calls],
          ),
        ),
      },
    ];
  });
}

/** @internal Exported for its tests. */
export function usageByItem(
  runs: readonly UsageRunRow[],
  timeOf: UsageRunTime = () => ({ value: null, coverage: "unknown" }),
): UsageItemTotal[] {
  const items = new Map<string, UsageRunRow[]>();
  for (const row of runs)
    items.set(row.run.item.key, [...(items.get(row.run.item.key) ?? []), row]);
  return [...items.values()]
    .map((list) => ({
      item: list[0]!.run.item,
      runs: list.length,
      tokens: sum(known(list)),
      time_ms: usageSumMetric(list.map(timeOf)).value,
      harnesses: usageHarnessSplit(list, timeOf),
      run_keys: [...list]
        .sort((a, b) => b.run.first_at - a.run.first_at)
        .map((row) => row.key),
      roles: ROLE_ORDER.flatMap((role) => {
        const count = list.filter((r) => r.run.role === role).length;
        return count ? [{ role, runs: count }] : [];
      }),
      fixer_rounds: list.filter((r) => r.run.role === "fixer").length,
      live: list.some((r) => r.run.live),
    }))
    .sort(
      (a, b) =>
        Number(a.item.key === "none") - Number(b.item.key === "none") ||
        (b.tokens ?? -1) - (a.tokens ?? -1) ||
        a.item.label.localeCompare(b.item.label),
    );
}

/** Runs on now per harness. */
export function usageLiveByHarness(runs: readonly UsageRunRow[]) {
  const live = new Map<string, number>();
  for (const { run } of runs)
    if (run.live) live.set(run.harness, (live.get(run.harness) ?? 0) + 1);
  return live;
}

// ── How far back the logs were read ─────────────────────────────────────

/**
 * Each harness's reach over every host's last read: logs read and unread
 * add up, `since` is the latest (every log after it was read everywhere),
 * and the walk counts as listed only when every host listed all its logs.
 * @internal Exported for its test; `usageDerive` publishes it.
 */
export function usageReach(sources: readonly UsageSource[]): UsageReach[] {
  const reach = new Map<string, UsageReach>();
  for (const source of sources) {
    // A host that read the harness without saying how far back (an older
    // host) leaves its reach unknown, never complete.
    const unreported =
      !source.logs &&
      (source.state === "available" || source.state === "partial");
    if (!source.logs && !unreported) continue;
    const total = reach.get(source.harness) ?? {
      harness: source.harness,
      read: 0,
      skipped: 0,
      since: null,
      listed: true,
      unreported: 0,
    };
    reach.set(source.harness, total);
    if (!source.logs) {
      total.unreported++;
      continue;
    }
    total.read += source.logs.read;
    total.skipped += source.logs.skipped;
    if (source.logs.since !== null)
      total.since = Math.max(total.since ?? 0, source.logs.since);
    total.listed &&= source.logs.listed;
  }
  return [...reach.values()].sort((a, b) => a.harness.localeCompare(b.harness));
}

/**
 * One harness's reach in words, the same for every view and the CLI:
 * "Claude: newest 64 logs read, back to <time>; 600 older ones this week
 * not read". `time` formats an instant for the reader.
 */
export function usageReachText(
  reach: UsageReach,
  time: (at: number) => string,
) {
  const name = usageHarnessName(reach.harness);
  const logs = (n: number) => `${n} ${n === 1 ? "log" : "logs"}`;
  const unlisted = reach.listed ? "" : "; more were not even listed";
  const unsaid = reach.unreported
    ? `; ${reach.unreported === 1 ? "1 host" : `${reach.unreported} hosts`} did not say how far back`
    : "";
  if (!reach.skipped && !reach.read && reach.unreported)
    return `${name}: how far back the logs were read is not known${unlisted}`;
  if (!reach.skipped && !reach.read)
    return `${name}: no logs this week${unlisted}${unsaid}`;
  if (!reach.skipped)
    return `${name}: all ${logs(reach.read)} this week read${unlisted}${unsaid}`;
  const back = reach.since === null ? "" : `, back to ${time(reach.since)}`;
  return `${name}: newest ${logs(reach.read)} read${back}; ${reach.skipped} older this week not read${unlisted}${unsaid}`;
}

const wholeNumber = new Intl.NumberFormat("en-US");

/** Every log of the harness this week was listed and read on every host. */
export const usageReachComplete = (reach: UsageReach) =>
  !reach.skipped && reach.listed && !reach.unreported;

/**
 * The week's reach in one line, the same for every view and the CLI:
 * "Every log this week read (Claude 1,048 · Codex 1,281)", or what was not
 * read: "Claude logs before Tue 14:01 not read". Null without a reach.
 */
export function usageReachLine(
  reach: readonly UsageReach[],
  time: (at: number) => string,
): { complete: boolean; text: string } | null {
  if (!reach.length) return null;
  const gaps = reach.filter((r) => !usageReachComplete(r));
  if (!gaps.length)
    return {
      complete: true,
      text: `Every log this week read (${reach
        .map(
          (r) => `${usageHarnessName(r.harness)} ${wholeNumber.format(r.read)}`,
        )
        .join(" · ")})`,
    };
  return {
    complete: false,
    text: gaps
      .map((r) => {
        const name = usageHarnessName(r.harness);
        if (r.skipped)
          return r.since === null
            ? `${name}: ${wholeNumber.format(r.skipped)} logs not read`
            : `${name} logs before ${time(r.since)} not read`;
        if (!r.listed) return `${name} logs not all listed`;
        return `${name}: how far back is not known`;
      })
      .join(" · "),
  };
}

// ── The read ────────────────────────────────────────────────────────────

/**
 * A read with World's derivations: every limit window's pace, and on a read
 * grouped by run each run's item, round, flags and live state, runs at
 * once, and totals by role and by item. The service makes it once; a
 * fixture makes it the same way.
 */
export function usageDerive(
  read: WorldUsageAnalyticsRead,
): WorldUsageAnalytics {
  const { groups, ...rest } = read;
  const rows = usageDeriveRuns(read.rows, read.observed_at);
  let runs: UsageRunsSummary | null = null;
  if (read.group_by === "run") {
    const list = usageRunList(rows);
    const reach = usageReach(read.sources);
    const timeOf = usageRunTimes(rows);
    runs = {
      reach,
      count: list.length,
      total_tokens: usageSumMetric(list.map((row) => row.total_tokens)),
      week: usageWeek(
        list,
        read.window,
        reach,
        timeOf,
        read.limits.flatMap((limit) =>
          limit.state === "available" || limit.state === "stale"
            ? [limit.harness]
            : [],
        ),
      ),
      at_once: usageRunsAtOnce(
        list.map((row) => row.run),
        read.observed_at,
        read.window.from,
      ),
      by_role: usageByRole(list),
      by_item: usageByItem(list, timeOf).slice(0, 64),
      groups: usageRunGroups(list, groups, read.window.from, timeOf),
    };
  }
  return {
    ...rest,
    rows,
    paces: usagePaces(read.limits, read.observed_at),
    runs,
  };
}

// ── One agent's usage, by its agent IDs ─────────────────────────────────

/**
 * The rows of a read grouped by agent that are one of `ids` (the agent IDs
 * a resident was counted under, shared/apartments.ts).
 */
export function usageAgentRows(
  data: WorldUsageAnalytics,
  ids: readonly string[],
): UsageAnalyticsRow[] {
  const wanted = new Set(ids);
  return data.group_by === "agent"
    ? data.rows.filter(
        (row) => row.dimension !== null && wanted.has(row.dimension),
      )
    : [];
}

/** Several rows' metrics as one (token kinds are not summed). */
export function usageSumRows(
  rows: readonly UsageAnalyticsMetrics[],
): UsageAnalyticsMetrics {
  const of = (
    key: Exclude<keyof UsageAnalyticsMetrics, "tokens" | "observed_ms">,
  ) => usageSumMetric(rows.map((row) => row[key]));
  return {
    active_ms: of("active_ms"),
    waiting_on_you_ms: of("waiting_on_you_ms"),
    observed_ms: rows.reduce((t, row) => t + row.observed_ms, 0),
    tokens: null,
    total_tokens: of("total_tokens"),
    reported_cost_usd: of("reported_cost_usd"),
    estimated_cost_usd: of("estimated_cost_usd"),
    prs_opened: of("prs_opened"),
    prs_merged: of("prs_merged"),
  };
}

/**
 * Why World has no usage for a resident (#1101): World counts only agents
 * it watched at work and keeps which runs they were in memory until the
 * census finds them, so one found in its harness's history (ended before
 * World saw it, run outside it, or left before a World restart) has none;
 * nor do records from before World kept usage. Otherwise nothing of it was
 * counted this week.
 */
export function residentUsageGap(resident: {
  move_out?: string;
  usage_agent_ids?: readonly string[];
}) {
  if (resident.usage_agent_ids?.length) return "nothing recorded this week";
  return resident.move_out === "found"
    ? "found in its history, World kept no usage for it"
    : "World did not record it while it ran";
}

/**
 * For each resident, how many others were counted under one of its usage
 * agent IDs. Usage counts a core terminal's program as one agent, so the
 * runs that follow each other in one shell terminal share a row (#1101).
 */
export function residentUsageSharing(
  residents: readonly { id: string; usage_agent_ids?: readonly string[] }[],
): Map<string, number> {
  const holders = new Map<string, Set<string>>();
  for (const resident of residents)
    for (const id of resident.usage_agent_ids ?? []) {
      let set = holders.get(id);
      if (!set) holders.set(id, (set = new Set()));
      set.add(resident.id);
    }
  const sharing = new Map<string, number>();
  for (const resident of residents) {
    const others = new Set<string>();
    for (const id of resident.usage_agent_ids ?? [])
      for (const other of holders.get(id) ?? [])
        if (other !== resident.id) others.add(other);
    if (others.size) sharing.set(resident.id, others.size);
  }
  return sharing;
}

/**
 * One agent's week in words: time at work, waiting on you, and tokens, or
 * that its harness's tokens are not available. Null `metrics` (no row this
 * week) is "usage unknown", with `why` when known. `shared` other runs
 * counted with it are named, since the numbers include theirs.
 */
export function usageAgentFacts(
  metrics: UsageAnalyticsMetrics | null,
  harness: string | null,
  why?: string | null,
  shared = 0,
) {
  if (!metrics)
    return why ? `Usage unknown: ${why}` : "This week: usage unknown";
  const { active_ms: active, waiting_on_you_ms: waiting } = metrics;
  const tokens = metrics.total_tokens;
  const alongside = shared
    ? `, with ${shared} other run${shared === 1 ? "" : "s"} in its terminal`
    : "";
  return `This week${alongside}: ${[
    active.value === null
      ? "at work unknown"
      : `at work ${usageDuration(active.value)}`,
    waiting.value === null
      ? "waiting on you unknown"
      : `waited on you ${usageDuration(waiting.value)}`,
    harness && !usageReadsTokens(harness)
      ? "tokens and cost not available for this harness"
      : tokens.value === null
        ? "tokens unknown"
        : `${usageCount(tokens.value)} tokens`,
  ].join(" · ")}`;
}
