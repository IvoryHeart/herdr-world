import type { HostShare } from "../../../shared/hostShare";
import type { WorldObject } from "./worldObject";
import { inPublishedOrder, type HostGroupOf } from "../worldHosts";
import { NO_NEEDS_YOU, type WorldNeedsYou } from "./worldNeedsYou";

/** A connection's published host, its machine (worldHosts.ts `hostGroupOf`). */
export type DeskHostGroupOf = HostGroupOf;

type Elsewhere = {
  /** The host's key: its machine (worldHosts.ts). */
  key: string;
  /** The group's runtimes that have agents here, in published order. */
  connectionIds: string[];
  label: string;
  /** Set when the host is a shared container. */
  share?: HostShare;
  stale: boolean;
  /** World's published questions and blocked agents on the group's runtimes. */
  needs: number;
  done: number;
  working: number;
};

/**
 * Desk's own host label: the one host (a machine's runtimes count once,
 * whatever "Group runtimes" says), else "N hosts".
 */
export function deskHostLabel(
  world: WorldObject,
  groupOf: DeskHostGroupOf,
): string | undefined {
  const groups = new Map(
    world.hosts.map((host) => {
      const group = groupOf(host.connectionId);
      return [group?.key ?? `runtime:${host.connectionId}`, group] as const;
    }),
  );
  return groups.size === 1
    ? ([...groups.values()][0]?.label ?? world.hosts[0]?.label)
    : `${groups.size} hosts`;
}

/**
 * Read-only summaries of managed hosts other than the selected one, one per
 * published host: a machine's runtimes together, whatever "Group runtimes"
 * says. Without `groupOf` each connection is its own. What needs you there
 * is World's published count (`needs_you`); done and working are World's
 * published statuses.
 */
export function otherHostSummaries(
  world: WorldObject,
  filtered?: WorldObject,
  groupOf: DeskHostGroupOf = () => undefined,
  published: WorldNeedsYou = NO_NEEDS_YOU,
): Elsewhere[] {
  const included = filtered
    ? new Set(filtered.hosts.map((host) => host.connectionId))
    : null;
  const hosts = new Map<string, Elsewhere>();
  for (const leaf of inPublishedOrder(
    world.leaves,
    (each) => each.connectionId,
    groupOf,
  )) {
    if (
      leaf.kind !== "agent" ||
      (included ? included.has(leaf.connectionId) : leaf.selectedHost)
    )
      continue;
    const group = groupOf(leaf.connectionId);
    const key = group?.key ?? `runtime:${leaf.connectionId}`;
    const host = hosts.get(key) ?? {
      key,
      connectionIds: [],
      label: group?.label ?? leaf.hostLabel,
      ...(group?.share ? { share: group.share } : {}),
      stale: false,
      needs: 0,
      done: 0,
      working: 0,
    };
    if (!host.connectionIds.includes(leaf.connectionId)) {
      host.connectionIds.push(leaf.connectionId);
      const counts = published.byConnection[leaf.connectionId];
      host.needs += (counts?.asks ?? 0) + (counts?.blocked ?? 0);
    }
    host.stale ||= leaf.stale;
    if (leaf.status === "done") host.done += 1;
    else if (leaf.status === "working") host.working += 1;
    hosts.set(key, host);
  }
  return [...hosts.values()];
}
