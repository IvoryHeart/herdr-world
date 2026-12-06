import type { TownSectionCounts } from "../../../shared/townSections";
import type { UsageLimit } from "../../../shared/usage";
import { harnessName } from "../../../shared/harnessLabels";
import { usagePaces } from "../../../shared/usageDerived";
import { usageLimitReason } from "../../../shared/usageLimitText";

type Counted =
  TownSectionCounts extends ReadonlyMap<string, infer V> ? V : never;

/**
 * The Observatory's section counts (towns-per-host 3.2), from the account
 * limits World last read (server/src/usage/service.ts, read on demand): per
 * connection, the harnesses whose limits it has read, and as needing you
 * each harness whose limit is reached or, at its pace, runs out before it
 * resets. A connection World has not read limits for has no counts: its
 * section is live with no count, read when it opens.
 *
 * A live section also says which harnesses' limits were not read, and why
 * (runtime-federation "An unavailable section"): each harness whose limit
 * is missing or unsupported with a reason the usage service gave (a login
 * kept in the keyring, a sign-in needed), and, when none was read at all,
 * every harness, so a count of 0 never stands without its why.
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
    const notRead = observatoryNotRead(limits, seen.length === 0);
    counts.set(id, {
      generation: limits[0]!.connection_generation,
      as_of: read.at,
      count: seen.length,
      needs_you: short.size,
      ...(notRead ? { not_read: notRead } : {}),
      names: seen.map((limit) => harnessName(limit.harness)),
    });
  }
  return counts;
}

/**
 * "<Harness> limits not read: <why>." for each harness of one connection whose
 * limits World could not read and has a reason for; with `none` (nothing
 * read there) also those with no reason. Null when there is nothing to say.
 */
function observatoryNotRead(
  limits: readonly UsageLimit[],
  none: boolean,
): string | null {
  const lines = limits.flatMap((limit) => {
    if (limit.state !== "missing" && limit.state !== "unsupported") return [];
    const why = usageLimitReason(limit);
    if (!why && !none) return [];
    const sentence = why ?? "none recorded on this host yet.";
    return [
      `${harnessName(limit.harness)} limits not read: ${sentence}${/[.!?]$/u.test(sentence) ? "" : "."}`,
    ];
  });
  return lines.length ? lines.join(" ") : null;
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
      one.not_read ?? null,
    ]),
  );
