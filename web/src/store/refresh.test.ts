import { expect, test } from "bun:test";
import { bridge, type ConnectionClient } from "../api";
import {
  emptyBrowserNavigation,
  selectBrowserTarget,
} from "../browserNavigation";
import { __storeTesting, emptyServerSessionState, store } from "../store";
import type { Pane, PaneLayout, Tab, Workspace } from "../types";
import type { WorldRuntimeConnection } from "../world/runtimeStore";
import { readWorldWith } from "./refresh";

/**
 * Spaces in browser-local navigation: this browser shows tab "second" while
 * its room's active tab is "first". World publishes the geometry it read;
 * the browser never reads the runtime itself.
 */
async function withPublishedHost(
  run: (fixture: {
    runtimeCalls: string[];
    publish(
      host: Partial<WorldRuntimeConnection> & { layouts?: PaneLayout[] },
    ): void;
  }) => Promise<void>,
) {
  const previous = store.get();
  const originalConnection = bridge.connection;
  const runtimeCalls: string[] = [];
  const workspace: Workspace = {
    workspace_id: "shared",
    number: 1,
    label: "Synthetic workspace",
    focused: true,
    pane_count: 2,
    tab_count: 2,
    agent_status: "idle",
  };
  const tabs: Tab[] = ["first", "second"].map((id, index) => ({
    tab_id: id,
    workspace_id: "shared",
    number: index + 1,
    label: id,
    focused: index === 0,
    pane_count: 1,
    agent_status: "idle",
  }));
  const panes: Pane[] = tabs.map((tab) => ({
    pane_id: tab.tab_id,
    terminal_id: tab.tab_id,
    workspace_id: "shared",
    tab_id: tab.tab_id,
    focused: tab.focused,
    agent_status: "idle",
    revision: 1,
  }));
  const session = {
    ...emptyServerSessionState(7),
    navigationMode: "browser-local" as const,
    workspaces: [workspace],
    tabs,
    panes,
    selectedPaneId: "second",
    browserNavigation: selectBrowserTarget(
      emptyBrowserNavigation(),
      "shared",
      "second",
      "second",
    ),
  };
  __storeTesting.replaceState({
    ...previous,
    ...session,
    status: "connected",
    catalogueReady: true,
    connectionPaused: false,
    activeConnectionId: "alpha",
    connectionGeneration: 7,
    connections: [
      {
        id: "alpha",
        label: "Synthetic alpha",
        source: "test",
        is_default: true,
        state: "ready",
        generation: 7,
      },
    ],
    sessionsByConnectionId: { alpha: session },
  });
  bridge.connection = ((
    connectionId: string = "alpha",
    generation: number = 7,
  ) =>
    ({
      connectionId,
      generation,
      serverRuntimeGeneration: generation,
      isCurrent: () => true,
      acceptsServerGeneration: (value) => value === generation,
      call: async (method) => {
        runtimeCalls.push(method);
        return {};
      },
    }) satisfies ConnectionClient) as typeof bridge.connection;
  let host: WorldRuntimeConnection = {
    connectionId: "alpha",
    label: "Synthetic alpha",
    source: "test",
    isDefault: true,
    state: "ready",
    generation: 7,
    snapshotGeneration: 7,
    stale: false,
    actionable: true,
    snapshot: null,
  };
  readWorldWith(async () => [host]);
  try {
    await run({
      runtimeCalls,
      publish: ({ layouts, ...change }) => {
        host = {
          ...host,
          ...change,
          snapshot: {
            workspaces: [workspace],
            tabs,
            panes,
            agents: [],
            coverage: undefined as never,
            navigation: { mode: "browser-local", tabMoveSupported: true },
            ...(layouts ? { layouts } : {}),
          },
        };
      },
    });
  } finally {
    readWorldWith(null);
    __storeTesting.replaceState(previous);
    bridge.connection = originalConnection;
  }
}

const layout = (id: string, width = 80): PaneLayout => ({
  workspace_id: "shared",
  tab_id: id,
  zoomed: false,
  area: { x: 0, y: 0, width, height: 24 },
  focused_pane_id: id,
  panes: [
    {
      pane_id: id,
      focused: true,
      rect: { x: 0, y: 0, width, height: 24 },
    },
  ],
  splits: [],
});

test("a browser-shown tab never takes another tab's published geometry", async () => {
  await withPublishedHost(async ({ runtimeCalls, publish }) => {
    // World publishes the room's active tab only.
    publish({ layouts: [layout("first")] });
    await store.refresh();
    expect(store.get().selectedPaneId).toBe("second");
    expect(store.get().layout?.tab_id).toBe("second");
    // A single pane World has no geometry for is drawn provisionally.
    expect(store.get().layout?.area.width).toBe(1);
    // Once World publishes the shown tab, Spaces shows that geometry.
    publish({ layouts: [layout("first"), layout("second", 120)] });
    await store.refresh();
    expect(store.get().layout).toEqual(layout("second", 120));
    // Spaces keeps no geometry of its own: when World leaves the single
    // pane's tab out again, the pane fills its tab provisionally.
    publish({ layouts: [layout("first")] });
    await store.refresh();
    expect(store.get().layout?.tab_id).toBe("second");
    expect(store.get().layout?.area.width).toBe(1);
    // The browser read no runtime: World read the host for every view.
    expect(runtimeCalls).toEqual([]);
  });
});

test("a host World publishes for another runtime generation is not shown", async () => {
  await withPublishedHost(async ({ runtimeCalls, publish }) => {
    publish({
      generation: 8,
      snapshotGeneration: 8,
      layouts: [layout("second")],
    });
    const before = store.get();
    await store.refresh();
    expect(store.get().error).toBe("World does not publish this host");
    expect(store.get().layout).toBe(before.layout);
    expect(store.get().workspaces).toBe(before.workspaces);
    expect(runtimeCalls).toEqual([]);
  });
});
