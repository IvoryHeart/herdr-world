import type {
  UsageLimit,
  UsageRunRole,
  UsageSource,
  UsageTokens,
} from "./usage";
import type { UsagePriceStatus } from "./usagePrices";

export const USAGE_ANALYTICS_GROUPS = [
  "agent",
  "project",
  "room",
  "day",
  "run",
] as const;
export type UsageAnalyticsGroup = (typeof USAGE_ANALYTICS_GROUPS)[number];
export type UsageAnalyticsQuery = {
  window?: "today" | "7d";
  group_by?: UsageAnalyticsGroup;
  connection_id?: string;
  connection_generation?: number;
  /** One host's connections, every generation: a Town section's read. */
  connection_ids?: string[];
  pane_id?: string;
  workspace_id?: string;
  project_id?: string;
};
/** A known subtotal, never a claim of complete provider or lifetime coverage. */
export type UsageMetric = {
  value: number | null;
  coverage: "observed" | "partial" | "unknown";
};
export type UsageAnalyticsMetrics = {
  active_ms: UsageMetric;
  waiting_on_you_ms: UsageMetric;
  observed_ms: number;
  tokens: UsageTokens | null;
  total_tokens: UsageMetric;
  reported_cost_usd: UsageMetric;
  estimated_cost_usd: UsageMetric;
  /**
   * Usage rows whose model has no price: `estimated_cost_usd` covers the
   * priced rows only, and every reader says "some models unpriced" (#1918).
   * Absent from older services.
   */
  unpriced_records?: number;
  prs_opened: UsageMetric;
  prs_merged: UsageMetric;
};
export type UsageAnalyticsIdentity = {
  connection_id: string;
  connection_generation: number;
  agent_id: string | null;
  pane_id: string | null;
  workspace_id: string | null;
  project_id: string | null;
};
/**
 * One run (a harness session) in `group_by: "run"`: what it is, how hard it
 * worked and when. Numbers only; the role is a fixed word, never prompt text.
 */
export type UsageAnalyticsRunRead = {
  /**
   * `session-log`: the harness's own session log, with World's measured
   * activity joined in; `world`: World's measurement alone (time at work,
   * waiting), so calls, tokens and cost are not available for it.
   */
  source: "session-log" | "world";
  harness: string;
  /** Models it used, most tokens first. */
  models: string[];
  /** The role its first prompt names; null when it names none. */
  role: UsageRunRole | null;
  /** The checkout branch the harness recorded; null when unknown. */
  branch: string | null;
  /**
   * Its pull request: only from a work link its own agent session
   * validated. A branch alone never names one (it carries no repository).
   */
  pull_request: { key: string; number: number | null } | null;
  /**
   * How `pull_request` was found; `ambiguous` when a catalogue pull request
   * has its branch but no validated link proves it, so none is named.
   */
  attribution: "link" | "ambiguous" | "none";
  /** API responses, each counted once; null for World's measurement alone. */
  calls: number | null;
  first_at: number;
  last_at: number;
  /** The largest single prompt; null from a service that did not read it. */
  max_prompt_tokens: number | null;
  /**
   * When it was going: responses at most ten minutes apart, joined with the
   * spans World saw its agent working. Sorted, bounded [from, to] pairs.
   */
  spans: [number, number][];
  /** Its pane's current context, when it is running in a pane now. */
  context: { used_tokens: number; window_tokens: number | null } | null;
};

/**
 * What a run worked on: its validated pull request, else its branch, else
 * none. `key` groups runs on one item; an ambiguous run joins none.
 */
export type UsageItem = {
  key: string;
  /** "#42", a branch name, or "No branch". */
  label: string;
  number: number | null;
};

/** What may be waste in a run, with its numbers (shared/usageDerived.ts). */
export type UsageRunFlag =
  /** The second or later fixer run on one item. */
  | { kind: "round"; round: number; item: string }
  /** Calls at least `multiple` times the typical run of its role and harness. */
  | {
      kind: "calls";
      calls: number;
      typical: number;
      multiple: number;
      role: UsageRunRole | null;
    }
  /** Its context nearly full. */
  | { kind: "context"; percent: number };

/**
 * A run as the read gives it: what was read, and what World derives from
 * it once for every view and the CLI (shared/usageDerived.ts).
 */
export type UsageAnalyticsRun = UsageAnalyticsRunRead & {
  item: UsageItem;
  /** Its fixer round on its item, counting from the first fixer run. */
  round: number | null;
  flags: UsageRunFlag[];
  /** It answered within the last ten minutes, or runs in a pane now. */
  live: boolean;
  /** How full its context is, 0–100; null when not running or unknown. */
  context_percent: number | null;
  /**
   * World's measurement alone whose work a log run plainly counts (the
   * log run's key): views and totals of runs leave it out.
   */
  counted_in: string | null;
};
type UsageRowOf<R> = UsageAnalyticsMetrics & {
  key: string;
  /** Null is the explicit unattributed bucket, including for project/agent. */
  dimension: string | null;
  identity: UsageAnalyticsIdentity | null;
  /** Present on `group_by: "run"` rows with a run. */
  run?: R;
};
export type UsageAnalyticsRow = UsageRowOf<UsageAnalyticsRun>;
/** A row before World's derivations (shared/usageDerived.ts). */
export type UsageAnalyticsReadRow = UsageRowOf<UsageAnalyticsRunRead>;

/** Building is worker and fixer runs; checking is reviewer and checker runs. */
export type UsageWork = "building" | "checking" | "other";

type UsagePaceVerdict =
  /** The harness refused work: the limit is used up until it resets. */
  | "reached"
  /** At this pace it runs out before it resets. */
  | "early"
  /** At this pace most of it is used by the reset. */
  | "on-track"
  /** At this pace a fair share is left unused at the reset. */
  | "unused"
  /** Too little of the window has passed to tell. */
  | "too-soon"
  /** Too old, or no reset time: no pace is claimed. */
  | "unknown";

/** One limit window's pace on one host, judged when the read was made. */
export type UsagePace = {
  folder?: UsageLimit["folder"];
  connection_id: string;
  connection_generation: number;
  harness: UsageLimit["harness"];
  observed_at: number;
  /** The window's length; null for a refusal that names none. */
  window_minutes: number | null;
  /** Percent used when last seen; null for a refusal. */
  used_percent: number | null;
  resets_at: number | null;
  /** Where even use would be at the read: the share of the window passed. */
  even_percent: number | null;
  verdict: UsagePaceVerdict;
  /** Percent used by the reset at the pace so far. */
  projected_percent: number | null;
  /** When it runs out at the pace so far, for `early`. */
  runs_out_at: number | null;
};

/** Runs going at the busiest moment, split by work. */
export type UsageWorkCounts = Record<UsageWork, number>;

/**
 * Runs at once: per harness, the most runs going at one moment of each of
 * the last 24 hours (ending with the read's hour), and of the whole window.
 * `all` is the same over every harness's spans together: the most runs
 * going at one moment, never a sum of each harness's own busiest moment.
 */
export type UsageRunsAtOnce = {
  hours: {
    start: number;
    harnesses: Record<string, UsageWorkCounts>;
    /** Every harness together; null when no run was going that hour. */
    all: UsageWorkCounts | null;
  }[];
  /** Harnesses with any run in the read, Claude and Codex first. */
  harnesses: string[];
  /** The busiest of the 24 hours per harness. */
  day_peaks: Record<string, { count: number; start: number }>;
  /** The busiest hour of the whole window per harness. */
  week_peaks: Record<string, { count: number; start: number }>;
  /** The busiest of the 24 hours and of the whole window, every harness together. */
  day_peak_all: { count: number; start: number } | null;
  week_peak_all: { count: number; start: number } | null;
  /** The tallest stack of the 24 hours, every harness together. */
  max: number;
};

export type UsageRoleTotal = {
  role: UsageRunRole | null;
  runs: number;
  /** Sum over runs with known tokens; null when none is known. */
  tokens: number | null;
  /** The typical (median) run's tokens. */
  per_run: number | null;
  calls_per_run: number | null;
};

export type UsageItemTotal = {
  item: UsageItem;
  runs: number;
  tokens: number | null;
  /** Its runs' time at work, in milliseconds; null when none was measured. */
  time_ms: number | null;
  /** Its runs' tokens and time split by harness. */
  harnesses: UsageHarnessTokens[];
  /** Its runs' row keys, newest first. */
  run_keys: string[];
  roles: { role: UsageRunRole | null; runs: number }[];
  /** Fixer runs on it; more than one is a review loop worth a look. */
  fixer_rounds: number;
  live: boolean;
};

/** The groupings a run read also gives: This week's groups of runs. */
export const USAGE_RUN_GROUPINGS = ["day", "agent", "project", "room"] as const;
export type UsageRunGrouping = (typeof USAGE_RUN_GROUPINGS)[number];

/**
 * One group of a run read's runs. Its metrics are the service's read grouped
 * the same way (every fact of the group, pull request events included), so
 * they can count more than its runs' rows; `runs` are the row keys of the
 * runs that join it, by the run's identity (by day: the UTC day it began).
 * Only groups with a run are listed; days in order, the rest heaviest first.
 */
export type UsageRunGroup = UsageAnalyticsMetrics & {
  key: string;
  /** Null is the unattributed group. */
  dimension: string | null;
  identity: UsageAnalyticsIdentity | null;
  /** How many runs join it; `runs` may list fewer (transport limit). */
  count: number;
  /** Its runs' tokens and time at work added up (unknown, never 0, when none was read). */
  run_tokens: UsageMetric;
  run_time: UsageMetric;
  runs: string[];
  /** Its runs' tokens and time at work split by harness. */
  harnesses: UsageHarnessTokens[];
};

/**
 * How far back the read reached in one harness's logs, over every host:
 * logs read and left unread in the window, the latest time after which every
 * log was read on every host (null when none was left unread), whether
 * every host listed all of its logs, and how many hosts read the harness
 * without saying how far back (an older host): with any, the reach is not
 * known to be complete.
 */
export type UsageReach = {
  harness: string;
  read: number;
  skipped: number;
  since: number | null;
  listed: boolean;
  unreported: number;
};

/**
 * One harness's share of some runs: their tokens (unknown when none was
 * read) and time at work (World's own measure; unknown when none was
 * measured), never 0 for unknown.
 */
export type UsageHarnessTokens = {
  harness: string;
  tokens: UsageMetric;
  time: UsageMetric;
  runs: number;
};

/**
 * One UTC day of the window: its runs (row keys, by the day each run
 * began), their tokens added up and split by harness (unknown when none was
 * read, never 0; a day without runs is 0 only when every log after its start
 * was read).
 */
export type UsageWeekDay = {
  /** The UTC date, YYYY-MM-DD. */
  day: string;
  from: number;
  tokens: UsageMetric;
  /** Time at work of the day's runs (0 on a day without runs). */
  time: UsageMetric;
  harnesses: UsageHarnessTokens[];
  /** How many runs began that day; `runs` may list fewer (transport limit). */
  count: number;
  runs: string[];
};

/**
 * The week's tokens and time at work by day and by harness: each harness's
 * tokens and time over the window and its share of each (null when not
 * read), and the supported harnesses with no run and no limits reading in
 * the window. Harnesses Claude and Codex first, then by name.
 */
export type UsageWeek = {
  days: UsageWeekDay[];
  harnesses: (UsageHarnessTokens & {
    share: number | null;
    time_share: number | null;
  })[];
  unused: string[];
};

/** The read's runs summed up, on `group_by: "run"` reads. */
export type UsageRunsSummary = {
  /** How far back each harness's logs were read; harnesses in name order. */
  reach: UsageReach[];
  /**
   * How many runs the window has and their tokens added up: unknown when no
   * run's tokens were read, partial when only some were (never zero).
   */
  count: number;
  total_tokens: UsageMetric;
  /** Tokens per day per harness, and each harness's tokens and share. */
  week: UsageWeek;
  at_once: UsageRunsAtOnce;
  by_role: UsageRoleTotal[];
  /** Items heaviest first, at most 64. */
  by_item: UsageItemTotal[];
  /** The runs by day, agent, project and room, with each group's facts. */
  groups: Record<UsageRunGrouping, UsageRunGroup[]>;
};
export type UsageProject = {
  id: string;
  connection_id: string;
  connection_generation: number;
  /** A checkout name, never a filesystem path. */
  label: string;
};
export type WorldUsageAnalytics = {
  version: 1;
  incarnation: string;
  observed_at: number;
  window: { kind: "today" | "7d"; from: number; until: number };
  retention_days: 7;
  group_by: UsageAnalyticsGroup;
  total: UsageAnalyticsMetrics;
  rows: UsageAnalyticsRow[];
  projects: UsageProject[];
  sources: UsageSource[];
  limits: UsageLimit[];
  /** What the estimates were priced with; absent from older services. */
  prices?: UsagePriceStatus;
  /**
   * Agents at work now by harness: World's one count (shared/agentStatus.ts
   * `publishedAtWork`), the same the Observatory's lights and boards show,
   * over the hosts the read covers.
   */
  at_work: Record<string, number>;
  /** Each limit window's pace, per host (shared/usageDerived.ts). */
  paces: UsagePace[];
  /** On `group_by: "run"` reads: runs at once, by role and by item. */
  runs: UsageRunsSummary | null;
  coverage: {
    truncated: boolean;
    activity: "partial" | "unknown";
    pull_requests: "partial" | "unknown";
    pull_request_source: {
      state:
        | "connected"
        | "not_connected"
        | "error"
        | "disabled"
        | "unavailable";
      checked_at: number | null;
      last_success_at: number | null;
      refreshing: boolean;
    };
    project_lookups_truncated: boolean;
    history: "available" | "unavailable";
    /** Status time is observed while World runs, never CPU or billable time. */
    time_basis: "observed-runtime-status";
  };
};

/** A read before World's derivations (shared/usageDerived.ts). */
export type WorldUsageAnalyticsRead = Omit<
  WorldUsageAnalytics,
  "rows" | "paces" | "runs"
> & {
  rows: UsageAnalyticsReadRow[];
  /**
   * On `group_by: "run"` reads: the same facts grouped by day, agent,
   * project and room (rows as those reads give them), which the
   * derivations join the runs to.
   */
  groups?: Record<UsageRunGrouping, UsageAnalyticsReadRow[]>;
};
