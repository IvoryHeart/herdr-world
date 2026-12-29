import type { UsagePriceStatus } from "./usagePrices";

/** Disjoint categories; reasoning is already included in output. */
export type UsageTokens = {
  input: number;
  cache_read: number;
  cache_write: number;
  output: number;
  reasoning: number;
};
export type UsageState =
  "available" | "partial" | "missing" | "stale" | "unavailable";
export type UsageTarget = {
  connection_id: string;
  connection_generation: number;
  workspace_id: string | null;
  tab_id: string | null;
  pane_id: string | null;
};
export type UsageEntity = UsageTarget & {
  id: string;
  kind: "usage";
  connector: "harness-log";
  harness: string;
  model: string;
  day: string;
  tokens: UsageTokens;
  total_tokens: number;
  responses: number;
  first_at: number;
  last_at: number;
  observation_span_ms: number;
  estimated_cost_usd: number | null;
  /** A numeric cost explicitly persisted by the harness, never an invoice. */
  reported_cost_usd?: number | null;
  price_table_version: string | null;
  state: UsageState;
  /**
   * The run (one harness session) this row belongs to: an opaque ID, equal
   * across its days and models on one transcript host. Absent from older
   * services.
   */
  run_id?: string;
  /**
   * When the run was going that day: sorted [from, to] spans joining its
   * responses at most ten minutes apart (bounded).
   */
  spans?: [number, number][];
  /** The largest single prompt (input plus cached tokens) of the row. */
  max_prompt_tokens?: number;
  /** The role the run's first prompt names, from a fixed vocabulary. */
  role?: UsageRunRole | null;
  /** The checkout branch the harness recorded for the run. */
  branch?: string | null;
};
/** Roles a run's first prompt can name; anything else is unknown (null). */
export const USAGE_RUN_ROLES = [
  "worker",
  "fixer",
  "reviewer",
  "checker",
  "scout",
] as const;
export type UsageRunRole = (typeof USAGE_RUN_ROLES)[number];
/**
 * How far back one read of a harness's logs reached in the seven-day window.
 * The reader opens a bounded number of logs, newest first; `since` is the
 * time after which every log was read (null when none was left unread), and
 * `listed` is false when the directory walk itself was cut short.
 */
export type UsageLogReach = {
  read: number;
  skipped: number;
  since: number | null;
  listed: boolean;
};
export type UsageSource = {
  connection_id: string;
  connection_generation: number;
  harness: string;
  state: UsageState | "unsupported";
  checked_at: number;
  last_success_at: number | null;
  refreshing: boolean;
  /** The last read's reach; absent from older hosts and harnesses without logs. */
  logs?: UsageLogReach;
};
export type UsageTotal = {
  tokens: UsageTokens;
  total_tokens: number;
  estimated_cost_usd: number | null;
  unpriced_records: number;
  records: number;
};
export type UsageRollup = UsageTotal &
  UsageTarget & {
    level: "host" | "workspace" | "tab" | "pane";
    /** Host usage without a current room, computed before detail limits. */
    unattributed?: UsageTotal;
  };
export type UsageSummary = {
  total: UsageTotal;
  unattributed: UsageTotal;
  rollups: UsageRollup[];
};
export type WorldUsageSnapshot = {
  version: 1;
  incarnation: string;
  observed_at: number;
  window: { kind: "today" | "7d"; from: number; until: number };
  retention_days: 7;
  truncated: boolean;
  /** Detail rows/rollups omitted for transport; summary totals are unaffected. */
  details_truncated?: boolean;
  price_table_version?: string | null;
  /**
   * What the estimates were priced with (shared/usagePrices.ts). Absent
   * from older services.
   */
  prices?: UsagePriceStatus;
  /** Today's projection from this same read, supplied with a seven-day read. */
  today?: UsageSummary;
  entities: UsageEntity[];
  sources: UsageSource[];
  total: UsageTotal;
  unattributed: UsageTotal;
  rollups: UsageRollup[];
  /** Subscription limits per host and harness, independent of `window`. */
  limits: UsageLimit[];
  /**
   * How full each attributed agent's context is, independent of `window`.
   * Absent from older services.
   */
  contexts?: UsageContext[];
  /**
   * Each host's agents at work by harness, as World published them in its
   * snapshot (shared/agentStatus.ts `publishedAtWork`); a stale host has
   * none. Absent from older services.
   */
  at_work?: UsageAtWork[];
  telemetry: {
    role: "comparison";
    included_in_totals: false;
    window_seconds: number | null;
    state: "available" | "degraded" | "unavailable";
    observed_at: number;
    total_tokens: number;
  };
};

/** One host's agents at work by harness (`WorldUsageSnapshot.at_work`). */
export type UsageAtWork = {
  connection_id: string;
  connection_generation: number;
  at_work: Record<string, number>;
};

/**
 * One agent pane's current session: the newest response's prompt (input plus
 * cached tokens) against its model's window. Only panes with a unique current
 * session match appear; `window_tokens` is null when the model is unknown.
 */
export type UsageContext = {
  connection_id: string;
  connection_generation: number;
  workspace_id: string;
  tab_id: string;
  pane_id: string;
  harness: string;
  model: string;
  used_tokens: number;
  window_tokens: number | null;
  observed_at: number;
};

/** One subscription window: its length, how much is used and when it resets. */
export type UsageLimitWindow = {
  window_minutes: number;
  /** 0–100, as the harness reported it. */
  used_percent: number;
  /** Milliseconds since the epoch, or null when the harness gave none. */
  resets_at: number | null;
};
/**
 * A refusal: the harness was turned away because a limit is used up, until
 * `resets_at`. It says nothing about any other window's level.
 */
export type UsageLimitReached = {
  /** The refused window's length, or null when the harness did not name it. */
  window_minutes: number | null;
  /** Milliseconds since the epoch. */
  resets_at: number;
};
/** Where an observation came from on its host. */
export type UsageLimitSource =
  | "codex-session-log"
  /** Read through Codex's own login on the host (its usage endpoint). */
  | "codex-account"
  | "claude-status-line"
  | "claude-transcript"
  /** Read through Claude Code's own login on the host (its usage endpoint). */
  | "claude-account";
/**
 * The newest subscription-limit observation for one harness on one host.
 * Only numbers, window lengths and times: never account IDs, plan names,
 * credits, credentials or provider errors.
 */
export type UsageLimit = {
  folder?: { key: string; label: string };
  connection_id: string;
  connection_generation: number;
  harness: "codex" | "claude";
  /**
   * `available`: current; `stale`: older than its reset or a few hours;
   * `missing`: no observation on this host; `unsupported`: the harness keeps
   * no readable record of its limits, see `reason`.
   */
  state: "available" | "stale" | "missing" | "unsupported";
  source: UsageLimitSource | null;
  /**
   * Why the reading is not current or absent, in a sentence. When
   * `needs_sign_in` is set it says what to sign in to; views and the CLI
   * show it through `usageLimitReason` (shared/usageLimitText.ts).
   */
  reason: string | null;
  /**
   * The harness's login on this host must sign in again (or was never
   * signed in), so this host's reading is stale or missing until it does.
   * Set by the service for every harness; views and the CLI read this, never
   * the reason's words.
   */
  needs_sign_in: boolean;
  observed_at: number | null;
  /** Window levels; empty when the observation is a refusal. */
  windows: UsageLimitWindow[];
  /** Set when the newest observation is a refusal rather than a level. */
  reached: UsageLimitReached | null;
};
/** An observation older than this is stale even before its window resets. */
export const USAGE_LIMIT_STALE_MS = 3 * 60 * 60 * 1000;

/**
 * True once an observation is too old to trust, or any window (or the
 * refusal) has reset since.
 */
export function usageLimitExpired(
  observedAt: number,
  windows: readonly UsageLimitWindow[],
  now: number,
  reached: UsageLimitReached | null = null,
) {
  return (
    now - observedAt > USAGE_LIMIT_STALE_MS ||
    windows.some((w) => w.resets_at !== null && w.resets_at <= now) ||
    (reached !== null && reached.resets_at <= now)
  );
}
