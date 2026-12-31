/**
 * A World view scene from real office projections of synthetic runtimes:
 * one machine per entry, its rooms' agents in the given states. Shared by
 * the scene, target and label tests.
 */

import type { HostGrouping } from "../../../../../shared/hostGrouping";
import { createOfficeProjector } from "../../herdrOfficeProjection";
import type { WorldRuntimeConnection } from "../../runtimeStore";
import { createTownBuildings } from "../../spatial/hostGroups";
import {
  ISLES_PRESENTATION_BOUNDS,
  islandInputs,
  layoutIslands,
} from "../../spatial/islands";
import { createTownLookResolver } from "../../spatial/look";
import { readPublishedHosts } from "../../spatial/publishedHosts";
import { readWorldObject } from "../../worldObject";
import {
  type IslesSceneInput,
  islesPublishedCounts,
  islesScene,
} from "../../isles/islesModel";
import {
  worldPreviewAsks,
  worldPreviewConnections,
  worldPreviewGrouping,
  worldPreviewHostRecords,
  worldPreviewNeedsYou,
} from "../../scale/previewFixture";
import { NO_NEEDS_YOU, type WorldNeedsYou } from "../../worldNeedsYou";
import { islesSceneConnection } from "./islesScaleFixture";

export type Machine = {
  name: string;
  rooms: string[][];
  stale?: boolean;
  /** The published runtime's state; the machine's follows unless given. */
  runtime?: string;
  host?: string;
  /** The reach World publishes for its building (`shared/hostGrouping.ts`). */
  reach?: "live" | "reading" | "unavailable" | "offline";
};

function groupingOf(
  connections: readonly WorldRuntimeConnection[],
  perRuntime = false,
  machines: readonly Machine[] = [],
): HostGrouping {
  const groups = connections.map((connection, index) => {
    const machine = index === 0 ? "local" : `ssh:${connection.label}`;
    const reach = machines[index]?.reach;
    return {
      key: perRuntime ? `runtime:${connection.connectionId}` : machine,
      host: machine,
      label: connection.label,
      members: [
        {
          connection_id: connection.connectionId,
          runtime: "herdr" as const,
          label: connection.label,
        },
      ],
      ...(reach
        ? {
            reach: {
              connection_id: connection.connectionId,
              generation: 1,
              route: "command" as const,
              state: reach,
            },
          }
        : {}),
    };
  });
  return {
    grouping: perRuntime ? "runtime" : "machine",
    hosts: groups.map(({ host, label, members }) => ({
      key: host,
      label,
      members,
    })),
    groups,
    endpoints: [],
  };
}

function published(
  connections: readonly WorldRuntimeConnection[],
  machines: readonly Machine[],
  extra: Record<string, unknown>[] = [],
) {
  return [
    ...connections.map((connection, index) => {
      const machine = machines[index]!;
      const runtime = machine.runtime ?? "ready";
      return {
        host_id: index === 0 ? "local" : `ssh:${connection.label}`,
        type: index === 0 ? "local" : "ssh",
        label: connection.label,
        connection_ids: [connection.connectionId],
        state:
          machine.host ??
          (runtime === "ready"
            ? "ready"
            : runtime === "absent"
              ? "empty"
              : "degraded"),
        runtimes: [
          {
            connection_id: connection.connectionId,
            kind: "herdr",
            version: "0.0.0",
            installed: runtime !== "absent",
            state: runtime,
            generation: 1,
            ...(runtime === "error" ? { error: { message: "refused" } } : {}),
            stale: runtime !== "ready",
            actionable: runtime === "ready",
          },
        ],
        installable_runtimes: [],
      };
    }),
    ...extra,
  ];
}

export function sceneOf(
  machines: readonly Machine[],
  options: Partial<IslesSceneInput> & {
    extraHosts?: Record<string, unknown>[];
    perRuntime?: boolean;
  } = {},
) {
  const connections = machines.map((machine, index) =>
    islesSceneConnection(machine.name, machine.rooms, {
      isDefault: index === 0,
      stale: machine.stale,
    }),
  );
  return sceneFrom(
    connections,
    groupingOf(connections, options.perRuntime, machines),
    published(connections, machines, options.extraHosts),
    NO_NEEDS_YOU,
    options,
  );
}

/**
 * The `?scene=world-preview` scene the screens are captured from
 * (scale/previewFixture.ts): its five hosts, their grouping, published
 * machines and who needs you, as the app builds it.
 */
export function previewScene() {
  const connections = worldPreviewConnections(0);
  return sceneFrom(
    connections,
    worldPreviewGrouping(),
    worldPreviewHostRecords(),
    worldPreviewNeedsYou(connections, worldPreviewAsks(0)),
  );
}

function sceneFrom(
  connections: WorldRuntimeConnection[],
  grouping: HostGrouping,
  hostRecords: unknown[],
  needsYou: WorldNeedsYou,
  options: Partial<IslesSceneInput> = {},
) {
  const world = readWorldObject(connections, connections[0]!.connectionId);
  const office = createTownBuildings()(
    createOfficeProjector(ISLES_PRESENTATION_BOUNDS)(world, 0, null),
    grouping,
  );
  const hosts = readPublishedHosts(hostRecords);
  const layout = layoutIslands(islandInputs(office, grouping, hosts));
  const look = createTownLookResolver(() => ({}));
  const scene = islesScene({
    office,
    layout,
    grouping,
    hosts,
    colors: {},
    asking: new Set(),
    held: new Set(),
    pinnedDesks: new Set(),
    quiet: new Set(),
    look: (agent) => look(agent, agent.key),
    published: islesPublishedCounts(world.hosts, needsYou),
    ...options,
  });
  return { scene, office, layout, connections, world, grouping };
}
