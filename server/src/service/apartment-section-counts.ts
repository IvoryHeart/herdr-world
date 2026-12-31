import type { WorldApartmentCounts } from "../../../shared/apartmentBlocks";
import type { TownSectionCounts } from "../../../shared/townSections";

export const NO_COUNTS: TownSectionCounts = new Map();

/**
 * The Apartments' count per host for its section, under the connection the
 * host's residents are read through.
 */
export function apartmentSectionCounts(
  grouping: {
    hosts: readonly {
      key: string;
      members: readonly { connection_id: string }[];
    }[];
  },
  connections: readonly {
    connection_id: string;
    stale?: boolean;
    generation?: number;
  }[],
  perHost: {
    at: number;
    counts: Record<string, WorldApartmentCounts>;
    names?: Record<string, string[]>;
  } | null,
): TownSectionCounts {
  const counts = new Map<
    string,
    {
      generation: number | null;
      as_of: number | null;
      count: number;
      names?: string[];
    }
  >();
  if (!perHost) return counts;
  const current = new Map(
    connections.map((each) => [each.connection_id, each]),
  );
  for (const host of grouping.hosts) {
    const counted = perHost.counts[host.key];
    if (!counted) continue;
    const ids = host.members.map((member) => member.connection_id);
    const id =
      ids.find((each) => current.has(each) && !current.get(each)?.stale) ??
      ids[0];
    if (id === undefined) continue;
    counts.set(id, {
      generation: current.get(id)?.generation ?? null,
      // Read while the first census still reads a long history.
      as_of: counted.reading ? null : perHost.at,
      count: counted.total,
      ...(perHost.names?.[host.key] ? { names: perHost.names[host.key] } : {}),
    });
  }
  return counts;
}
