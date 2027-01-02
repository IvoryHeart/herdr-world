import type { PublishedDeskColumn } from "../../../../shared/deskPublication";
import { publishDeskColumns } from "../../../../shared/deskPublication";
import { withNames } from "../../../../shared/worldNames";
import { withStatuses } from "../../../../shared/agentStatus";
import { hostAuthority, withFacts } from "../../../../shared/worldFacts";
import { topologyCoverage } from "../../../../server/src/world/snapshot-records";
import type { WorldRuntimeConnection } from "../runtimeStore";
import { readWorldObject, type WorldObject } from "../worldObject";

type Rows = {
  workspaces: Record<string, unknown>[];
  tabs: Record<string, unknown>[];
  panes: Record<string, unknown>[];
  agents: Record<string, unknown>[];
};

const namedLists = new WeakMap<readonly object[], object[]>();

/**
 * Fixture connections as the service publishes them in `world.snapshot`
 * (server/src/world/snapshot-records.ts, server/src/world/snapshot.ts). The
 * browser derives no fact, so a fixture that stands in for World's
 * publication gets its names, statuses, terminal facts, coverage and host
 * authority here, by the service's own rules (shared/worldNames.ts,
 * shared/agentStatus.ts, shared/worldFacts.ts). The same fixture list gives
 * the same published list, as readWorldObject caches by list.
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

type Lifecycle = Record<string, unknown>;

/** World's authority over a fixture host, from its wire or replica fields. */
function authorityOf(connection: Lifecycle) {
  const wire = "snapshot_generation" in connection;
  return hostAuthority({
    state: String(connection.state ?? "ready"),
    actionable: connection.actionable !== false,
    stale: connection.stale === true,
    generation: Number(connection.generation ?? 0),
    snapshot_generation: (wire
      ? connection.snapshot_generation
      : connection.snapshotGeneration) as number | null,
    ...(connection.runtime === "herdr-core"
      ? { runtime: "herdr-core" as const }
      : {}),
    // When World tries again and why it is down (#1869).
    ...(typeof connection.retry_at === "number"
      ? { retry_at: connection.retry_at }
      : {}),
    ...(typeof connection.error === "string"
      ? { error: { message: connection.error } }
      : {}),
  });
}

/** The service's coverage of a fixture snapshot, in the fixture's shape. */
function coverageOf(rows: Rows, wire: boolean) {
  const coverage = topologyCoverage(
    rows.workspaces,
    rows.tabs,
    rows.panes,
    rows.workspaces,
    rows.agents ?? [],
  );
  if (wire) return coverage;
  return {
    workspaces: coverage.workspaces,
    tabs: coverage.tabs,
    panes: coverage.panes,
    agentPanes: coverage.agent_panes,
    status: coverage.status,
    atWork: coverage.at_work,
    byWorkspace: coverage.by_workspace.map((room) => ({
      workspaceId: room.workspace_id,
      tabs: room.tabs,
      panes: room.panes,
      agentPanes: room.agent_panes,
      status: room.status,
    })),
  };
}

/** One fixture connection as World publishes it. */
export function publishedConnection<
  Connection extends Pick<WorldRuntimeConnection, "snapshot">,
>(connection: Connection): Connection {
  const snapshot = connection.snapshot;
  const host = connection as unknown as Lifecycle;
  const wire = "snapshot_generation" in host;
  const rows = snapshot as unknown as Rows | null;
  const facts = rows ? withFacts(withStatuses(withNames(rows))) : null;
  const id = String(host.connection_id ?? host.connectionId ?? "fixture");
  const generation = Number(host.generation ?? 0);
  const columns = Array.isArray(host.desk_columns)
    ? (host.desk_columns as PublishedDeskColumn[])
    : facts
      ? publishDeskColumns(
          [
            {
              connection_id: id,
              label: String(host.label ?? id),
              is_default: host.is_default === true || host.isDefault === true,
              generation,
              snapshot_generation: Number(
                host.snapshot_generation ??
                  host.snapshotGeneration ??
                  generation,
              ),
              state: String(host.state ?? "ready"),
              stale: host.stale === true,
              snapshot: facts,
            },
          ],
          [],
          undefined,
          undefined,
          0,
        )
      : [];
  const deskColumns = Object.fromEntries(
    columns.map((row) => [row.pane_id, row]),
  );

  return {
    ...connection,
    // The service derives authority from the host's lifecycle on every
    // publication, so a fixture that changes a host's state changes it too.
    authority: authorityOf(host),
    ...(wire ? { desk_columns: columns } : { deskColumns }),
    ...(rows
      ? {
          snapshot: {
            ...rows,
            ...(rows.workspaces && !("coverage" in rows && rows.coverage)
              ? { coverage: coverageOf(rows, wire) }
              : {}),
            ...facts,
          },
        }
      : {}),
  };
}

/** readWorldObject over fixture connections as World publishes them. */
export function publishedWorldObject(
  connections: readonly WorldRuntimeConnection[],
  selectedConnectionId: string | null = null,
): WorldObject {
  return readWorldObject(publishedNames(connections), selectedConnectionId);
}
