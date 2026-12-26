import { harnessName } from "./harnessLabels";
import type { UsageLimit, UsageLimitSource } from "./usage";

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

/**
 * A limit's reason as every view and the CLI show it: the service's sentence,
 * led by "Needs a sign-in:" when the service published `needs_sign_in`.
 * Null when the service gave neither.
 */
export function usageLimitReason(
  limit: Pick<UsageLimit, "reason" | "needs_sign_in">,
): string | null {
  if (!limit.needs_sign_in) return limit.reason;
  return limit.reason ? `Needs a sign-in: ${limit.reason}` : "Needs a sign-in.";
}

/**
 * One host's limit for one harness in a line: where its numbers came from
 * and when, or why there are none ("needs a sign-in …").
 */
export function usageLimitText(
  limit: UsageLimit,
  time: (at: number) => string,
): string {
  const head = `Limits ${usageLimitName(limit)} on ${limit.connection_id}`;
  const reason = usageLimitReason(limit);
  if (limit.state === "unsupported")
    return `${head}: not available: ${reason ?? "no source"}`;
  if (limit.state === "missing" || limit.observed_at === null)
    return `${head}: ${reason ?? "no reading yet"}`;
  const levels = limit.reached
    ? ["limit reached"]
    : limit.windows.map(
        (w) => `${w.window_minutes} min ${Math.round(w.used_percent)}% used`,
      );
  return `${head}: ${[...levels, `${limit.state === "stale" ? "stale, " : ""}from ${usageLimitSourceName(limit.source)} at ${time(limit.observed_at)}`].join(", ")}${reason ? `; ${reason}` : ""}`;
}

export function usageLimitName(limit: UsageLimit) {
  return (
    harnessName(limit.harness) +
    (limit.folder ? " · " + limit.folder.label : "")
  );
}
