import type { TownSectionCounts } from "../../../shared/townSections";
import type { UsageLimit } from "../../../shared/usage";
import { harnessName } from "../../../shared/harnessLabels";
import { usagePaces } from "../../../shared/usageDerived";

type Counted =
  TownSectionCounts extends ReadonlyMap<string, infer V> ? V : never;

/**
 * The Observatory's section counts (towns-per-host 3.2), from the account
 * limits World last read (server/src/usage/service.ts, read on demand): per
 * connection, the harnesses whose limits it has read, and as needing you
 * each harness whose limit is reached or, at its pace, runs out before it
 * resets. A connection World has not read limits for has no counts.
 */
export function observatorySectionCounts(
  read: { at: number; limits: readonly UsageLimit[] } | null,
  now: number,
): TownSectionCounts {
  const counts = new Map<string, Counted>();
  if (!read) return counts;
  const byConnection = new Map<string, UsageLimit[]>();
  for (const limit of read.limits) {
    const list = byConnection.get(limit.connection_id) ?? [];
    list.push(limit);
    byConnection.set(limit.connection_id, list);
  }
  for (const [id, limits] of byConnection) {
    const seen = limits.filter(
      (limit) => limit.state === "available" || limit.state === "stale",
    );
    const short = new Set(
      usagePaces(limits, now)
        .filter(
          (pace) => pace.verdict === "reached" || pace.verdict === "early",
        )
        .map((pace) => pace.harness),
    );
    counts.set(id, {
      generation: limits[0]!.connection_generation,
      as_of: read.at,
      count: seen.length,
      needs_you: short.size,
      names: seen.map((limit) => harnessName(limit.harness)),
    });
  }
  return counts;
}

/** What a publication compares to tell whether the Observatory's counts changed. */
export const observatoryCountsKey = (counts: TownSectionCounts) =>
  JSON.stringify(
    [...counts].map(([id, one]) => [
      id,
      one.generation,
      one.count,
      one.needs_you ?? 0,
      one.names ?? [],
    ]),
  );
