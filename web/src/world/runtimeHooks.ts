import { useSyncExternalStore } from "react";
import type { Pane } from "../types";
import { worldRuntimeStore, type WorldRuntimeConnection } from "./runtimeStore";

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

/** A pane's published name: its own row's, else World's row for its terminal. */
export function worldPaneName(
  panes: readonly Pane[] | undefined,
  pane: Pick<Pane, "terminal_id" | "name">,
): string | undefined {
  return (
    pane.name ??
    panes?.find((row) => row.terminal_id === pane.terminal_id)?.name
  );
}
