import { withNames } from "../../../../shared/worldNames";
import { withStatuses } from "../../../../shared/agentStatus";
import type { WorldRuntimeConnection } from "../runtimeStore";
import { buildWorldObject, type WorldObject } from "../worldObject";

type Rows = {
  workspaces: Record<string, unknown>[];
  tabs: Record<string, unknown>[];
  panes: Record<string, unknown>[];
  agents: Record<string, unknown>[];
};

const namedLists = new WeakMap<readonly object[], object[]>();

/**
 * Fixture connections named the way the service names `world.snapshot`
 * (server/src/world/snapshot-records.ts). The browser never names a row or
 * maps a status itself, so a fixture that stands in for World's publication
 * names its rows and gives them their status here, by the service's own
 * rules (shared/worldNames.ts, shared/agentStatus.ts). The same
 * fixture list gives the same named list, as buildWorldObject caches by list.
 */
export function publishedNames<
  Connection extends Pick<WorldRuntimeConnection, "snapshot">,
>(connections: readonly Connection[]): Connection[] {
  const known = namedLists.get(connections);
  if (known) return known as Connection[];
  const named = connections.map(publishedConnection);
  namedLists.set(connections, named);
  return named;
}

/** One fixture connection named as World publishes it. */
export function publishedConnection<
  Connection extends Pick<WorldRuntimeConnection, "snapshot">,
>(connection: Connection): Connection {
  const snapshot = connection.snapshot;
  return snapshot
    ? {
        ...connection,
        snapshot: {
          ...snapshot,
          ...withStatuses(withNames(snapshot as unknown as Rows)),
        },
      }
    : connection;
}

/** buildWorldObject over fixture connections named as World publishes them. */
export function publishedWorldObject(
  connections: readonly WorldRuntimeConnection[],
  selectedConnectionId: string | null = null,
): WorldObject {
  return buildWorldObject(publishedNames(connections), selectedConnectionId);
}
