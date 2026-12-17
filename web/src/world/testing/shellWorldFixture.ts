import { __storeTesting, type State } from "../../store";
import { worldRuntimeStore, type WorldRuntimeState } from "../runtimeStore";
import { publishedConnection } from "./publishedNames";

/**
 * A synthetic World publication for App fixtures with fake runtime rows.
 * Publish only explicit fixture edits: replica-to-store projection must not
 * feed back into another publication. Both stores receive the same edit.
 */
export function shellWorldFixture() {
  const originalGet = worldRuntimeStore.get;
  const originalSubscribe = worldRuntimeStore.subscribe;
  const listeners = new Set<() => void>();
  let published: WorldRuntimeState = {
    status: "ready",
    revision: 0,
    observedAt: 0,
    error: null,
    connections: [],
  };
  worldRuntimeStore.get = () => published;
  worldRuntimeStore.subscribe = (listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };
  return {
    replaceState(next: State) {
      const connection = publishedConnection({
        connectionId: next.activeConnectionId!,
        label: "Fixture host",
        source: "test",
        isDefault: true,
        state: "ready" as const,
        generation: next.serverRuntimeGeneration!,
        snapshotGeneration: next.serverRuntimeGeneration,
        stale: false,
        actionable: true,
        snapshot: {
          workspaces: next.workspaces,
          tabs: next.tabs,
          panes: next.panes,
          agents: [],
          layouts: next.layout ? [next.layout] : [],
          navigation: {
            mode: next.navigationMode,
            tabMoveSupported: next.tabMoveSupported,
          },
        },
      });
      // Explicit names are already-published fixture values (including the
      // pane switcher's deliberately different raw labels). Keep those names.
      const names = <T extends { name?: string }>(rows: T[], source: T[]) =>
        rows.map((row, i) =>
          source[i]?.name ? { ...row, name: source[i]!.name } : row,
        );
      connection.snapshot.workspaces = names(
        connection.snapshot.workspaces,
        next.workspaces,
      );
      connection.snapshot.tabs = names(connection.snapshot.tabs, next.tabs);
      connection.snapshot.panes = names(connection.snapshot.panes, next.panes);
      published = {
        ...published,
        revision: published.revision + 1,
        connections:
          next.activeConnectionId && next.serverRuntimeGeneration !== null
            ? [connection]
            : [],
      };
      __storeTesting.replaceState(next);
      for (const listener of listeners) listener();
    },
    restore() {
      worldRuntimeStore.get = originalGet;
      worldRuntimeStore.subscribe = originalSubscribe;
    },
  };
}
