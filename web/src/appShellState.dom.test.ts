import { expect, test } from "bun:test";
import { Window } from "happy-dom";

if (process.env.APP_SHELL_DOM_TEST !== "1") {
  test("App shell follows published navigation without rendering for finishes", async () => {
    const child = Bun.spawn([process.execPath, "test", import.meta.path], {
      env: { ...process.env, APP_SHELL_DOM_TEST: "1" },
      stdout: "pipe",
      stderr: "pipe",
    });
    const [stdout, stderr, code] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
      child.exited,
    ]);
    if (code) throw new Error(`${stdout}\n${stderr}`);
    expect(code).toBe(0);
  }, 15_000);
} else {
  test("status and activity updates leave the shell idle; shown switcher stays live", async () => {
    const browser = new Window({ url: "https://world.example.test/town" });
    for (const [key, value] of Object.entries({
      window: browser,
      document: browser.document,
      navigator: browser.navigator,
      HTMLElement: browser.HTMLElement,
      Element: browser.Element,
      Node: browser.Node,
      Event: browser.Event,
      localStorage: browser.localStorage,
      sessionStorage: browser.sessionStorage,
      requestAnimationFrame: browser.requestAnimationFrame.bind(browser),
      cancelAnimationFrame: browser.cancelAnimationFrame.bind(browser),
      IS_REACT_ACT_ENVIRONMENT: true,
    }))
      Object.defineProperty(globalThis, key, {
        value,
        configurable: true,
        writable: true,
      });
    const { act, createElement: h } = await import("react");
    const { createRoot } = await import("react-dom/client");
    const { store, __storeTesting } = await import("./store");
    const { fakeWorldAggregate } = await import(
      "./world/testing/fakeWorldAggregate"
    );
    const { useAppShellState } = await import("./appShellState");
    const { useAppTerminalPresentations } = await import("./App");
    const { useAppInspectorActions } = await import("./appInspectorActions");
    const { useWorldPaneStatus } = await import("./world/runtimeHooks");
    const { useAppShellAttention } = await import("./appShellTopology");
    const { terminalAnnotationTitle } = await import("./annotations");
    type Session =
      import("./useAllServerAgentSessions").ConnectionAgentSessions;
    let session: Session = {
      connection_id: "alpha",
      connection_generation: 1,
      workspaces: [
        {
          workspace_id: "room",
          number: 1,
          label: "Room",
          name: "Room",
          focused: true,
          pane_count: 2,
          tab_count: 2,
          active_tab_id: "tab-a",
          agent_status: "working",
        },
      ],
      tabs: ["a", "b"].map((id, index) => ({
        tab_id: `tab-${id}`,
        workspace_id: "room",
        number: index + 1,
        label: `Desk ${id}`,
        name: `Desk ${id}`,
        focused: index === 0,
        pane_count: 1,
        agent_status: "working",
      })),
      panes: ["a", "b"].map((id, index) => ({
        pane_id: `pane-${id}`,
        terminal_id: `terminal-${id}`,
        workspace_id: "room",
        tab_id: `tab-${id}`,
        focused: index === 0,
        agent: "claude",
        name: `Builder ${id}`,
        status: "working",
        agent_status: "working",
        revision: 1,
      })),
      agents: null,
    };
    session.agents = {
      agents: session.panes.map((pane, index) => ({
        ...pane,
        name: ["otter", "scout"][index],
      })),
    };
    const initial = store.get();
    __storeTesting.replaceState({
      ...initial,
      activeConnectionId: "alpha",
      serverRuntimeGeneration: 1,
      connectionGeneration: 1,
      status: "connected",
      catalogueReady: true,
      connections: [
        {
          id: "alpha",
          label: "Alpha",
          source: "test",
          state: "ready",
          generation: 1,
          is_default: true,
        },
      ],
      // Deliberately empty legacy topology: the shell must read World instead.
      workspaces: [],
      tabs: [],
      panes: [],
      lastRefresh: 0,
      recentPaneIds: ["pane-a", "pane-b"],
    });
    const world = fakeWorldAggregate(() => ({ sessions: [session] }));
    let renders = 0;
    let shell!: ReturnType<typeof useAppInspectorActions>;
    let shownStatus = "";
    let attention = false;
    let operationalShortcutsEnabled = true;
    function Status() {
      shownStatus = useWorldPaneStatus("alpha", session.panes[1]!);
      attention = useAppShellAttention(shell.tabNavigation, "room");
      return null;
    }
    function Shell() {
      renders++;
      shell = useAppInspectorActions(
        useAppTerminalPresentations(
          useAppShellState({ operationalShortcutsEnabled }),
        ),
      );
      return h(Status);
    }
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    const publish = () => act(async () => world.publish());
    try {
      await act(async () => root.render(h(Shell)));
      expect(shell.focusedWorkspace?.workspace_id).toBe("room");
      expect(shell.focusedWorkspaceTabCount).toBe(2);
      await act(async () =>
        shell.setAnnotationDraftScope(
          { kind: "workspace", connectionId: "alpha", workspaceId: "room" },
          true,
        ),
      );
      expect(shell.annotationAgentPanes.map(terminalAnnotationTitle)).toEqual([
        "otter · claude · pane-a",
        "scout · claude · pane-b",
      ]);
      const mounted = renders;
      session = {
        ...session,
        workspaces: session.workspaces.map((row) => ({
          ...row,
          agent_status: "idle",
        })),
        tabs: session.tabs.map((row) => ({ ...row, agent_status: "idle" })),
        panes: session.panes.map((row) => ({
          ...row,
          status: "done",
          agent_status: "done",
          revision: 2,
          state_change_seq: 2,
          last_activity_at: 200,
          facts: { kind: "agent", title: "Agent", last_activity_at: 200 },
        })),
        agents: {
          agents: session.panes.map((row, index) => ({
            ...row,
            name: ["otter", "scout"][index],
            agent_status: "done",
            state_change_seq: 2,
            last_activity_at: 200,
          })),
        },
      };
      await publish();
      expect(shownStatus).toBe("done");
      expect(attention).toBe(false);
      expect(renders).toBe(mounted);
      await act(async () =>
        __storeTesting.replaceState({
          ...store.get(),
          ...session,
          lastRefresh: 200,
        }),
      );
      expect(renders).toBe(mounted);

      await act(async () => shell.setPaneJumpOpen(true));
      expect(
        shell.paneJumpOptions.some((entry) => entry.agentStatus === "done"),
      ).toBe(true);
      session.panes = session.panes.map((row) => ({
        ...row,
        status: "blocked",
        agent_status: "blocked",
      }));
      await publish();
      expect(
        shell.paneJumpOptions.some((entry) => entry.agentStatus === "blocked"),
      ).toBe(true);
      expect(attention).toBe(true);
      await act(async () => shell.setPaneJumpOpen(false));

      session.workspaces = session.workspaces.map((row) => ({
        ...row,
        name: "Renamed room",
        label: "Renamed room",
        active_tab_id: "tab-b",
      }));
      session.panes = session.panes.map((row) => ({
        ...row,
        focused: row.pane_id === "pane-b",
      }));
      await publish();
      expect(shell.focusedWorkspace?.name).toBe("Renamed room");
      expect(shell.activeSpacesTabId).toBe("tab-b");
      expect(shell.s.panes.find((pane) => pane.focused)?.pane_id).toBe(
        "pane-b",
      );

      operationalShortcutsEnabled = false;
      const unselectedNavigation = {
        revision: 0,
        workspaceId: null,
        tabIds: {},
        paneIds: {},
      };
      await act(async () =>
        __storeTesting.replaceState({
          ...store.get(),
          navigationMode: "browser-local",
          browserNavigation: unselectedNavigation,
          selectedPaneId: null,
        }),
      );
      // Projecting display rows must not invent an explicit browser selection.
      // Otherwise App mounts a creation terminal in parking before Spaces opens.
      expect(shell.s.browserNavigation).toBe(unselectedNavigation);
      expect(shell.s.selectedPaneId).toBeNull();
      expect(shell.worldPresentationsForView).toEqual([]);

      await act(async () =>
        __storeTesting.replaceState({
          ...store.get(),
          navigationMode: "browser-local",
          browserNavigation: {
            revision: 1,
            workspaceId: "room",
            tabIds: { room: "tab-a" },
            paneIds: { "tab-a": "pane-a" },
          },
          selectedPaneId: "pane-a",
        }),
      );
      expect(shell.activeSpacesTabId).toBe("tab-a");
      expect(shell.s.panes.find((pane) => pane.focused)?.pane_id).toBe(
        "pane-a",
      );
      const locallySelected = renders;
      session.panes = session.panes.map((pane) => ({
        ...pane,
        revision: pane.revision + 1,
      }));
      await publish();
      expect(shell.activeSpacesTabId).toBe("tab-a");
      expect(shell.s.panes.find((pane) => pane.focused)?.pane_id).toBe(
        "pane-a",
      );
      expect(renders).toBe(locallySelected);

      expect(shell.worldPresentationsForView[0]?.label).toBe("otter · claude");
      session.agents = {
        agents: session.panes.map((pane, index) => ({
          ...pane,
          name: ["badger", "scout"][index],
        })),
      };
      await publish();
      expect(shell.annotationAgentPanes.map(terminalAnnotationTitle)).toEqual([
        "badger · claude · pane-a",
        "scout · claude · pane-b",
      ]);
      expect(shell.worldPresentationsForView[0]?.label).toBe("badger · claude");

      // Another generation's same IDs must never supply topology to this shell.
      session = { ...session, connection_generation: 2 };
      await publish();
      expect(shell.focusedWorkspace).toBeUndefined();
      expect(shell.s.panes).toEqual([]);
    } finally {
      await act(async () => root.unmount());
      world.get.mockRestore();
      world.subscribe.mockRestore();
      __storeTesting.replaceState(initial);
      await browser.happyDOM.close();
    }
  });
}
