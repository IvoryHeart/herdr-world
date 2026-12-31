import { useCallback, useSyncExternalStore } from "react";
import type { Pane } from "../types";
import type { WorldAgentStatus } from "../../../shared/agentStatus";
import type { UsagePriceStatus } from "../../../shared/usagePrices";
import type { UsagePingStatus } from "../../../shared/usagePing";
import { worldRuntimeStore, type WorldRuntimeConnection } from "./runtimeStore";
import {
  publishedHost,
  publishedPaneStatus,
  publishedRoomName,
} from "./publishedRows";
export { worldPaneName } from "./publishedRows";

/**
 * A herdr-core connection as World last observed it, or null for any other
 * connection (a Herdr one re-renders nothing here). Windows of core agents
 * read their rooms and terminals from it: core has no Herdr session.
 */
export function useCoreRuntimeConnection(
  connectionId: string,
): WorldRuntimeConnection | null {
  const select = () =>
    worldRuntimeStore
      .get()
      .connections.find(
        (connection) =>
          connection.connectionId === connectionId &&
          connection.runtime === "herdr-core",
      ) ?? null;
  return useSyncExternalStore(worldRuntimeStore.subscribe, select, select);
}

/**
 * A connection's panes as World publishes them, each with its one `name`
 * (shared/worldNames.ts). Views that hold a runtime's own pane rows (Spaces)
 * read names here instead of naming panes themselves.
 */
export function useWorldPanes(
  connectionId: string | null | undefined,
): readonly Pane[] | undefined {
  const select = () =>
    connectionId
      ? worldRuntimeStore
          .get()
          .connections.find(
            (connection) => connection.connectionId === connectionId,
          )?.snapshot?.panes
      : undefined;
  return useSyncExternalStore(worldRuntimeStore.subscribe, select, select);
}

/** A connection as World publishes it (its rows and whether it is stale). */
export function useWorldPublishedHost(
  connectionId: string | null | undefined,
): WorldRuntimeConnection | undefined {
  const select = () =>
    publishedHost(worldRuntimeStore.get().connections, connectionId);
  return useSyncExternalStore(worldRuntimeStore.subscribe, select, select);
}

/** A room's name as World publishes it on its connection (publishedRows.ts). */
export function useWorldRoomName(
  connectionId: string | null | undefined,
  workspaceId: string,
): string | undefined {
  const select = () =>
    publishedRoomName(
      publishedHost(worldRuntimeStore.get().connections, connectionId),
      workspaceId,
    );
  return useSyncExternalStore(worldRuntimeStore.subscribe, select, select);
}

/**
 * A pane's status as World publishes it; `unknown` on a stale host, as Town
 * shows it (publishedRows.ts).
 */
export function useWorldPaneStatus(
  connectionId: string | null | undefined,
  pane: Pick<Pane, "terminal_id" | "status">,
): WorldAgentStatus {
  const select = () =>
    publishedPaneStatus(
      publishedHost(worldRuntimeStore.get().connections, connectionId),
      pane,
    );
  return useSyncExternalStore(worldRuntimeStore.subscribe, select, select);
}

/** Published names for room references from catalogs; never reuse their runtime labels. */
export function useWorldRoomNames() {
  const select = () => worldRuntimeStore.get().connections;
  const connections = useSyncExternalStore(
    worldRuntimeStore.subscribe,
    select,
    select,
  );
  return useCallback(
    (ref: {
      connection_id: string;
      workspace_id: string;
      runtime_generation?: number;
    }) => {
      const host = publishedHost(connections, ref.connection_id);
      return ref.runtime_generation === undefined ||
        host?.generation === ref.runtime_generation
        ? publishedRoomName(host, ref.workspace_id)
        : undefined;
    },
    [connections],
  );
}

/**
 * What World estimates cost with now (#1890): one published status that
 * City hall, Settings and the CLI all show.
 */
export function useWorldUsagePrices(): UsagePriceStatus | undefined {
  const select = () => worldRuntimeStore.get().usagePrices;
  return useSyncExternalStore(worldRuntimeStore.subscribe, select, select);
}

/**
 * The opt-in usage ping (#1936): one published status that the Settings
 * card, Settings → Privacy and the CLI all show.
 */
export function useWorldUsagePing(): UsagePingStatus | undefined {
  const select = () => worldRuntimeStore.get().usagePing;
  return useSyncExternalStore(worldRuntimeStore.subscribe, select, select);
}
