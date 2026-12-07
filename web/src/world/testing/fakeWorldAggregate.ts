import { spyOn } from "bun:test";
import type { ConnectionAgentSessions } from "../../useAllServerAgentSessions";
import { type WorldRuntimeState, worldRuntimeStore } from "../runtimeStore";
import { publishedNames } from "./publishedNames";
import type { WorldPins } from "../../../../shared/worldPins";

const zero = { working: 0, idle: 0, blocked: 0, done: 0, unknown: 0 };

/**
 * Serves connection summaries as World's aggregate observation, the source of
 * the sidebar's All servers scope (World does not poll every connection).
 * `publish()` delivers the current `read()` result to subscribers. Rows are
 * named as the service names them (publishedNames).
 */
export function fakeWorldAggregate(
  read: () => {
    sessions: ConnectionAgentSessions[];
    error?: string | null;
    /** The pins World publishes. */
    pins?: WorldPins;
  },
) {
  const state = (): WorldRuntimeState => {
    const { sessions, error = null, pins } = read();
    return {
      ...(pins ? { pins } : {}),
      status: error ? "error" : "ready",
      revision: 1,
      observedAt: 0,
      error,
      connections: publishedNames(
        sessions.map((session) => ({
          connectionId: session.connection_id,
          label: session.connection_id,
          source: "test",
          isDefault: false,
          state: "ready",
          generation: session.connection_generation,
          snapshotGeneration: session.connection_generation,
          stale: false,
          actionable: true,
          snapshot: {
            workspaces: session.workspaces,
            tabs: session.tabs,
            panes: session.panes,
            agents:
              (session.agents as { agents?: Record<string, unknown>[] } | null)
                ?.agents ?? [],
            coverage: {
              workspaces: session.workspaces.length,
              tabs: session.tabs.length,
              panes: session.panes.length,
              agentPanes: 0,
              status: zero,
              byWorkspace: [],
            },
          },
        })),
      ),
    };
  };
  let current = state();
  const listeners = new Set<() => void>();
  const get = spyOn(worldRuntimeStore, "get").mockImplementation(() => current);
  const subscribe = spyOn(worldRuntimeStore, "subscribe").mockImplementation(
    (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  );
  return {
    get,
    subscribe,
    publish() {
      current = state();
      for (const listener of listeners) listener();
    },
  };
}
