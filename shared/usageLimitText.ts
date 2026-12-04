import type { UsageLimit, UsageLimitSource } from "./usage";
import { usageHarnessName } from "./usageDerived";

const LIMIT_SOURCE_NAMES: Record<UsageLimitSource, string> = {
  "codex-session-log": "Codex session log",
  "codex-account": "Codex account",
  "claude-status-line": "Claude status line",
  "claude-transcript": "Claude transcript",
  "claude-account": "Claude account",
};

/** Where a limit reading came from, in words: "Claude account". */
export const usageLimitSourceName = (source: UsageLimitSource | null) =>
  source ? (LIMIT_SOURCE_NAMES[source] ?? source) : "";

/** True for the service's reason when a harness's login must sign in again. */
export const usageLimitNeedsSignIn = (reason: string | null | undefined) =>
  reason?.startsWith("Needs a sign-in") ?? false;

/**
 * One host's limit for one harness in a line: where its numbers came from
 * and when, or why there are none ("needs a sign-in …").
 */
export function usageLimitText(
  limit: UsageLimit,
  time: (at: number) => string,
): string {
  const head = `Limits ${usageHarnessName(limit.harness)} on ${limit.connection_id}`;
  if (limit.state === "unsupported")
    return `${head}: not available: ${limit.reason ?? "no source"}`;
  if (limit.state === "missing" || limit.observed_at === null)
    return `${head}: ${limit.reason ?? "no reading yet"}`;
  const levels = limit.reached
    ? ["limit reached"]
    : limit.windows.map(
        (w) => `${w.window_minutes} min ${Math.round(w.used_percent)}% used`,
      );
  return `${head}: ${[...levels, `${limit.state === "stale" ? "stale, " : ""}from ${usageLimitSourceName(limit.source)} at ${time(limit.observed_at)}`].join(", ")}${limit.reason ? `; ${limit.reason}` : ""}`;
}
