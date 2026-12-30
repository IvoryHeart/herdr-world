import type { HostGrouping } from "./hostGrouping";
import type { WorldUsageSnapshot } from "./usage";

/** The latest generation of a connection in this usage read. */
export function usageGeneration(
  snapshot: WorldUsageSnapshot,
  connectionId: string,
) {
  let generation: number | null = null;
  for (const source of snapshot.sources)
    if (
      source.connection_id === connectionId &&
      (generation === null || source.connection_generation > generation)
    )
      generation = source.connection_generation;
  return generation;
}

/** Only the requested generation can supply a current reading. */
export function usageConnectionState(
  snapshot: WorldUsageSnapshot,
  id: string,
  generation: number,
) {
  let refreshing = false;
  for (const source of snapshot.sources) {
    if (
      source.connection_id !== id ||
      source.connection_generation !== generation
    )
      continue;
    if (source.state === "available" || source.state === "partial")
      return "ready";
    refreshing ||= source.refreshing;
  }
  return refreshing ? "loading" : "no-data";
}

/**
 * World deduplicates shared logs before assigning each row to one runtime.
 * Its host rollups survive detail clipping. Combine just those rollups, in
 * the published machine order, even when Town draws separate buildings.
 */
export function usageComputers(
  snapshot: WorldUsageSnapshot,
  grouping: HostGrouping,
) {
  return grouping.hosts.flatMap(({ key, label, members }) => {
    let ready = false,
      loading = false,
      missing = false;
    let tokens = 0,
      records = 0,
      cost = 0,
      priced = false,
      unpriced = false;
    for (const { connection_id: id } of members) {
      const generation = usageGeneration(snapshot, id);
      if (generation === null) continue;
      const state = usageConnectionState(snapshot, id, generation);
      if (state !== "ready") {
        loading ||= state === "loading";
        missing ||= state === "no-data";
        continue;
      }
      ready = true;
      const total = snapshot.rollups.find(
        (row) =>
          row.level === "host" &&
          row.connection_id === id &&
          row.connection_generation === generation,
      );
      if (!total?.records) {
        loading ||= snapshot.sources.some(
          (source) =>
            source.connection_id === id &&
            source.connection_generation === generation &&
            source.refreshing,
        );
        continue;
      }
      records += total.records;
      tokens += total.total_tokens;
      // A host's estimate covers its priced rows; any unpriced row is said.
      if (total.unpriced_records > 0) unpriced = true;
      if (total.estimated_cost_usd !== null) {
        priced = true;
        cost += total.estimated_cost_usd;
      }
    }
    if (!ready && !loading && !missing) return [];
    return [
      {
        id: key,
        label,
        tokens,
        records,
        costUsd: records && priced ? cost : null,
        /** Some models had no price: the estimate leaves their rows out. */
        unpriced,
        loading: !records && loading,
        missing: !records && missing && !loading,
        partial: records > 0 && (loading || missing),
      },
    ];
  });
}
