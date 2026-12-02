import { describe, expect, test } from "bun:test";
import {
  appShouldHandleGlobalShortcut,
  focusExplicitSpacesTab,
  terminalPresentationTarget,
} from "../App";
import { adjacentTabId } from "../tabShortcuts";
import {
  activateWorldNodeHost,
  chooseWorldSelectedConnection,
  dispatchWorldInspectorRequest,
  fitVisualInspectorArrangementGeometry,
  focusWorldNode,
  hasValidSelectedConnection,
  moveDockedInspectorGeometry,
  parseWorldView,
  reconcileObservedInspectors,
  selectedHostStatusLabel,
  shouldRecordVisualInspectorGeometry,
  retainWorldFloatingTerminals,
  upsertWorldFloatingTerminal,
  worldIntentInitialView,
  worldIntentViews,
  worldInspectorContext,
  worldNodeForInspectorConversation,
  worldNodeForInspectorPaneFocus,
  worldNodeForWorkspaceSurfaceSelection,
  worldSelectionIsCurrent,
  worldSnapshotPriorityForNode,
  worldViewFromPath,
  visualInspectorArrangementStage,
  visualGridArrangementStage,
  visualInspectorTerminalActive,
} from "./WorldFoundationApp";
import { resolveTerminalWindowArrangement } from "./terminalWindowArrangement";
import { publishedWorldObject as readWorldObject } from "./testing/publishedNames";
import { worldNodeOpenView } from "./worldInspectorSelection";
import { worldPathNeedsCanonical } from "./worldViewRouting";
import {
  reconcileWorldInspectorConversation,
  launchedWorldLeaf,
  retainWorldInspectorConversations,
  upsertWorldInspectorConversation,
  worldInspectorForNode,
  worldInspectorWindowId,
  worldInspectorWindowIdForNode,
  type WorldInspectorConversation,
} from "./worldTerminalPresentation";

function inspectorConversation(index: number): WorldInspectorConversation {
  return {
    nodeId: `node-${index}`,
    connectionId: "local",
    runtimeGeneration: 4,
    resourceIdentity: `resource-${index}`,
    workspaceId: "studio",
    tabId: `tab-${index}`,
    paneId: `pane-${index}`,
    terminalId: `terminal-${index}`,
    label: `Agent ${index}`,
    hostLabel: "Local",
    spaceLabel: "Studio",
    context: {
      kind: "agent",
      label: `Agent ${index}`,
      stateLabel: "Working",
      locationLabel: "Studio · Local",
    },
    availableViews: ["terminal", "files", "changes", "history"],
    view: "terminal",
    dock: "right",
    expanded: false,
    size: 520,
  };
}

describe("independent multi-host Inspector leases", () => {
  test("unchanged observations preserve both pending and settled focus without rerendering", () => {
    const observed = inspectorConversation(1);
    for (const focusPending of [true, false]) {
      const current = {
        ...observed,
        focusPending,
        focusedListAdmissionAt: 10,
      };
      expect(reconcileWorldInspectorConversation(current, observed)).toBe(
        current,
      );
      for (const replacement of [
        { paneId: "replacement-pane" },
        { terminalId: "replacement-terminal" },
        { runtimeGeneration: current.runtimeGeneration + 1 },
      ]) {
        expect(
          reconcileWorldInspectorConversation(current, {
            ...observed,
            ...replacement,
          }).focusPending,
        ).toBeUndefined();
      }
    }
  });

  test("observations preserve opening focus intent and focus-neutral previews", () => {
    const intent = { focus: () => false, cancel() {} };
    const current = { ...inspectorConversation(1), chatFocusIntent: intent };
    const observed = {
      ...current,
      agentSessionFingerprint: "new-session",
      chatFocusIntent: undefined,
    };
    expect(
      reconcileWorldInspectorConversation(current, observed).chatFocusIntent,
    ).toBe(intent);
    expect(
      reconcileWorldInspectorConversation(
        { ...current, chatFocusIntent: null },
        observed,
      ).chatFocusIntent,
    ).toBeNull();
  });
  test("pending file intent survives observations only for its original agent binding", () => {
    const fileIntent = { path: "/project/reference/main.ts", line: 12 };
    const current = {
      ...inspectorConversation(1),
      agentSessionFingerprint: "first",
      fileIntent,
    };
    expect(
      reconcileWorldInspectorConversation(current, {
        ...current,
        fileIntent: undefined,
      }).fileIntent,
    ).toBe(fileIntent);
    for (const change of [
      { paneId: "sibling" },
      { terminalId: "replacement" },
      { agentSessionFingerprint: "second" },
      { runtimeGeneration: current.runtimeGeneration + 1 },
    ]) {
      expect(
        reconcileWorldInspectorConversation(current, {
          ...current,
          ...change,
          fileIntent: undefined,
        }).fileIntent,
      ).toBeUndefined();
    }
  });
  test("retains both hosts and removes only a replaced generation, preserving resource tabs and geometry", () => {
    const alpha = {
      ...inspectorConversation(1),
      connectionId: "alpha",
      runtimeGeneration: 7,
      view: "files" as const,
    };
    const beta = {
      ...inspectorConversation(1),
      connectionId: "beta",
      runtimeGeneration: 3,
      view: "history" as const,
      size: 610,
    };
    // The existing single-lease helper must evolve to admit the catalogue of live owners.
    // Reflect supplies that proposed boundary without weakening production types to make RED compile.
    const reconcile = (
      leases: Array<{ connectionId: string; runtimeGeneration: number }>,
    ) =>
      Reflect.apply(retainWorldInspectorConversations, undefined, [
        [alpha, beta],
        leases,
      ]) as WorldInspectorConversation[];
    expect(
      reconcile([
        { connectionId: "alpha", runtimeGeneration: 7 },
        { connectionId: "beta", runtimeGeneration: 3 },
      ]),
    ).toEqual([alpha, beta]);
    expect(
      reconcile([
        { connectionId: "alpha", runtimeGeneration: 8 },
        { connectionId: "beta", runtimeGeneration: 3 },
      ]),
    ).toEqual([beta]);
    expect(reconcile([])).toEqual([]);
  });
});

describe("World view preference", () => {
  test("resumes Spaces before a next-tab shortcut focuses its target", () => {
    const events: string[] = [];
    const target = adjacentTabId(
      [
        { tab_id: "one", number: 1 },
        { tab_id: "two", number: 2 },
      ],
      "one",
      "next",
    );
    expect(target).toBe("two");
    focusExplicitSpacesTab(
      target!,
      (id) => events.push(`resume:${id}`),
      (id) => {
        events.push(`focus:${id}`);
      },
    );
    expect(events).toEqual(["resume:two", "focus:two"]);
  });
  test("rejects arrangement geometry writes during a temporary maximize", () => {
    expect(shouldRecordVisualInspectorGeometry("tile", "tile", false)).toBe(
      false,
    );
    expect(shouldRecordVisualInspectorGeometry("other", "tile", false)).toBe(
      true,
    );
    expect(shouldRecordVisualInspectorGeometry("tile", null, true)).toBe(false);
    expect(shouldRecordVisualInspectorGeometry("tile", null, false)).toBe(true);
  });
  test("keeps arranged Inspector title controls in the measured visual stage", () => {
    const stage = visualInspectorArrangementStage({
      left: 16,
      top: 60,
      width: 1000,
      height: 700,
    });
    expect(stage).toEqual({
      left: 24,
      top: 68,
      width: 984,
      height: 684,
    });
    expect(
      fitVisualInspectorArrangementGeometry(
        { left: 2000, top: 2000, width: 500, height: 900 },
        stage,
      ),
    ).toEqual({ left: 508, top: 696, width: 500, height: 684 });
  });
  test("Grid tiles fit the same width reserved for visual scrolling", () => {
    const stage = { left: 0, top: 0, width: 1000, height: 300 };
    const gridStage = visualGridArrangementStage(stage);
    expect(gridStage.width).toBe(968);
    const result = resolveTerminalWindowArrangement(
      "grid",
      gridStage,
      [0, 1, 2, 3].map((index) => ({
        id: `window-${index}`,
        minWidth: 220,
        minHeight: 160,
      })),
      null,
    );
    expect(result.available).toBe(true);
    if (!result.available) return;
    const tiles = result.placements.map(({ geometry }) =>
      fitVisualInspectorArrangementGeometry(geometry, gridStage),
    );
    expect(tiles[0]!.left + tiles[0]!.width).toBeLessThanOrEqual(
      tiles[1]!.left,
    );
    expect(tiles[2]!.left + tiles[2]!.width).toBeLessThanOrEqual(
      tiles[3]!.left,
    );
  });
  test("detaches an arranged docked Inspector beyond visual overscan", () => {
    const docked = "docked";
    expect(
      visualInspectorTerminalActive(
        docked,
        docked,
        false,
        true,
        new Set(["other"]),
      ),
    ).toBe(false);
    expect(
      visualInspectorTerminalActive(
        docked,
        docked,
        false,
        true,
        new Set([docked]),
      ),
    ).toBe(true);
    expect(
      visualInspectorTerminalActive(docked, docked, false, false, new Set()),
    ).toBe(true);
  });
  test("moves a docked Inspector without allowing it to leave the World stage", () => {
    const geometry = { left: 600, top: 40, width: 320, height: 420 };
    expect(
      moveDockedInspectorGeometry(geometry, -180, 90, {
        width: 1000,
        height: 700,
      }),
    ).toEqual({ left: 420, top: 130, width: 320, height: 420 });
    expect(
      moveDockedInspectorGeometry(geometry, 400, -100, {
        width: 1000,
        height: 700,
      }),
    ).toEqual({ left: 680, top: 0, width: 320, height: 420 });
  });

  test("admits only canonical native views; retired views map to their successors", () => {
    expect(parseWorldView("office")).toBe("town");
    expect(parseWorldView("tree")).toBe("board");
    expect(parseWorldView("graph")).toBe("board");
    expect(parseWorldView("board")).toBe("board");
    expect(parseWorldView("spaces")).toBe("spaces");
    expect(parseWorldView("desk")).toBe("desk");
    expect(parseWorldView("code")).toBe("code");
    expect(parseWorldView("town")).toBe("town");
    expect(parseWorldView("legacy-world")).toBe("town");
    expect(parseWorldView(null)).toBe("town");
  });

  test("inherited object names are unknown views, not prototypes (review)", () => {
    for (const name of [
      "constructor",
      "toString",
      "__proto__",
      "hasOwnProperty",
    ]) {
      expect(parseWorldView(name)).toBe("town");
      expect(worldViewFromPath(`/${name}`)).toBe("town");
      expect(worldPathNeedsCanonical(`/${name}`)).toBe(true);
    }
    expect(worldPathNeedsCanonical("/town")).toBe(false);
  });

  test("maps canonical paths without accepting arbitrary routes", () => {
    expect(worldViewFromPath("/")).toBe("town");
    expect(worldViewFromPath("/town")).toBe("town");
    expect(worldViewFromPath("/desk")).toBe("desk");
    expect(worldViewFromPath("/spaces")).toBe("spaces");
    expect(worldViewFromPath("/board")).toBe("board");
    expect(worldViewFromPath("/code")).toBe("code");
    expect(worldViewFromPath("/office")).toBe("town");
    expect(worldViewFromPath("/tree")).toBe("board");
    expect(worldViewFromPath("/graph")).toBe("board");
    expect(worldViewFromPath("/other")).toBe("town");
  });

  test("the root, retired and unknown addresses are replaced by the canonical one", () => {
    for (const path of ["/", "/office", "/graph", "/tree", "/other"])
      expect(worldPathNeedsCanonical(path)).toBe(true);
    for (const path of ["/town", "/board", "/desk", "/code", "/spaces"])
      expect(worldPathNeedsCanonical(path)).toBe(false);
  });

  test("resolves each current top-tab owner independently of ambient focus with colliding IDs", () => {
    const snapshot = (label: string) => ({
      workspaces: [
        {
          workspace_id: "shared",
          number: 1,
          label: "Shared",
          focused: true,
          pane_count: 1,
          tab_count: 1,
          agent_status: "working",
        },
      ],
      tabs: [
        {
          tab_id: "same-tab",
          workspace_id: "shared",
          number: 1,
          label,
          focused: true,
          pane_count: 1,
          agent_status: "working",
        },
      ],
      panes: [
        {
          pane_id: "same-pane",
          terminal_id: "same-terminal",
          workspace_id: "shared",
          tab_id: "same-tab",
          focused: true,
          agent: label,
          agent_status: "working",
          revision: 1,
        },
      ],
      agents: [],
    });
    const world = readWorldObject(
      [
        {
          connectionId: "host-a",
          label: "Host A",
          source: "saved-profile",
          isDefault: true,
          state: "ready",
          generation: 4,
          snapshotGeneration: 4,
          stale: false,
          actionable: true,
          snapshot: snapshot("Agent A"),
        },
        {
          connectionId: "host-b",
          label: "Host B",
          source: "saved-profile",
          isDefault: false,
          state: "ready",
          generation: 9,
          snapshotGeneration: 9,
          stale: false,
          actionable: true,
          snapshot: snapshot("Agent B"),
        },
      ],
      "host-b",
    );

    expect(
      worldNodeForWorkspaceSurfaceSelection(world, {
        connectionId: "host-a",
        runtimeGeneration: 4,
        workspaceId: "shared",
        paneId: "same-pane",
      })?.connectionId,
    ).toBe("host-a");
    expect(
      worldNodeForWorkspaceSurfaceSelection(world, {
        connectionId: "host-b",
        runtimeGeneration: 9,
        workspaceId: "shared",
        paneId: "same-pane",
      })?.connectionId,
    ).toBe("host-b");
  });

  test("qualifies snapshot priority by the selected workspace and pane", () => {
    const world = readWorldObject(
      [
        {
          connectionId: "host-a",
          label: "Host A",
          source: "saved-profile",
          isDefault: true,
          state: "ready",
          generation: 4,
          snapshotGeneration: 4,
          stale: false,
          actionable: true,
          snapshot: {
            workspaces: [
              {
                workspace_id: "workspace-512",
                number: 513,
                label: "Selected",
                focused: false,
                pane_count: 1,
                tab_count: 1,
                agent_status: "working",
              },
            ],
            tabs: [],
            panes: [
              {
                pane_id: "pane-4096",
                terminal_id: "terminal-4096",
                workspace_id: "workspace-512",
                tab_id: "tab-2048",
                focused: false,
                agent: "codex",
                agent_status: "working",
                revision: 1,
              },
            ],
            agents: [],
          },
        },
      ],
      "host-a",
    );

    expect(worldSnapshotPriorityForNode(world.spaces[0]!)).toEqual({
      connectionId: "host-a",
      workspaceId: "workspace-512",
    });
    expect(worldSnapshotPriorityForNode(world.leaves[0]!)).toEqual({
      connectionId: "host-a",
      workspaceId: "workspace-512",
      paneId: "pane-4096",
      terminalId: "terminal-4096",
    });
  });

  test("does not implicitly activate another host while opening a World node", async () => {
    const space = readWorldObject(
      [
        {
          connectionId: "host-b",
          label: "Host B",
          source: "saved-profile",
          isDefault: false,
          state: "ready",
          generation: 7,
          snapshotGeneration: 7,
          stale: false,
          actionable: true,
          snapshot: {
            workspaces: [
              {
                workspace_id: "shared",
                number: 1,
                label: "Shared",
                focused: false,
                pane_count: 0,
                tab_count: 0,
                agent_status: "idle",
              },
            ],
            tabs: [],
            panes: [],
            agents: [],
          },
        },
      ],
      "host-a",
    ).spaces[0];
    let activeConnectionId = "host-a";
    let selectCalls = 0;
    let refreshCalls = 0;
    let focusCalls = 0;
    const focusStore = {
      get: () => ({
        activeConnectionId,
        serverRuntimeGeneration: 7,
        connections: [
          {
            id: "host-b",
            state: "ready",
            generation: 7,
          },
        ],
      }),
      selectConnection: (connectionId: string) => {
        void connectionId;
        selectCalls += 1;
        return true;
      },
      refresh: async () => {
        refreshCalls += 1;
      },
      focusQualifiedTarget: async () => {
        focusCalls += 1;
        return true;
      },
    };

    await focusWorldNode(space, focusStore);
    activeConnectionId = "host-c";
    await focusWorldNode(space, focusStore);
    expect(selectCalls).toBe(0);
    expect(refreshCalls).toBe(0);
    expect(focusCalls).toBe(2);
  });

  test("activates a ready observed host only through the explicit host action", async () => {
    const space = readWorldObject(
      [
        {
          connectionId: "host-b",
          label: "Host B",
          source: "saved-profile",
          isDefault: false,
          state: "ready",
          generation: 7,
          snapshotGeneration: 7,
          stale: false,
          actionable: true,
          snapshot: {
            workspaces: [
              {
                workspace_id: "shared",
                number: 1,
                label: "Shared",
                focused: false,
                pane_count: 0,
                tab_count: 0,
                agent_status: "idle",
              },
            ],
            tabs: [],
            panes: [],
            agents: [],
          },
        },
      ],
      "host-a",
    ).spaces[0];
    let activeConnectionId = "host-a";
    let refreshCalls = 0;
    const focusStore = {
      get: () => ({
        activeConnectionId,
        serverRuntimeGeneration: activeConnectionId === "host-b" ? 7 : null,
        connections: [{ id: "host-b", state: "ready", generation: 7 }],
      }),
      selectConnection: (connectionId: string) => {
        activeConnectionId = connectionId;
        return true;
      },
      refresh: async () => {
        refreshCalls += 1;
      },
      focusQualifiedTarget: async () => true,
    };

    await activateWorldNodeHost(space, focusStore);

    expect(activeConnectionId).toBe("host-b");
    expect(refreshCalls).toBe(1);
  });

  test("requires the selected connection to belong to the managed catalogue", () => {
    expect(
      hasValidSelectedConnection("host-a", [
        { id: "host-a" },
        { id: "host-b" },
      ]),
    ).toBe(true);
    expect(hasValidSelectedConnection("missing", [{ id: "host-a" }])).toBe(
      false,
    );
    expect(hasValidSelectedConnection("startup-default", [])).toBe(false);
  });

  test("does not describe a reconnecting selected profile as active", () => {
    expect(selectedHostStatusLabel(null)).toBe("No host selected");
    expect(
      selectedHostStatusLabel({
        label: "Remote",
        hostState: "reconnecting",
      }),
    ).toBe("Remote · Reconnecting");
    expect(
      selectedHostStatusLabel({ label: "Local", hostState: "active" }),
    ).toBe("Local · Active");
  });

  test("keeps a selected entity on its observed generation after reconnect", () => {
    const generation = (value: number, label: string) =>
      readWorldObject(
        [
          {
            connectionId: "host-a",
            label: "Host A",
            source: "saved-profile" as const,
            isDefault: true,
            state: "ready" as const,
            generation: value,
            snapshotGeneration: value,
            stale: false,
            actionable: true,
            snapshot: {
              workspaces: [
                {
                  workspace_id: "shared",
                  number: 1,
                  label,
                  focused: true,
                  pane_count: 0,
                  tab_count: 0,
                  agent_status: "idle",
                },
              ],
              tabs: [],
              panes: [],
              agents: [],
            },
          },
        ],
        "host-a",
      );
    const original = generation(11, "Original");
    const replacement = generation(12, "Replacement");
    const selection = original.spaces[0];
    const replacementNode = replacement.nodeById.get(selection.id);

    expect(worldSelectionIsCurrent(selection, replacementNode)).toBe(false);
    expect(selection).toMatchObject({
      label: "Original",
      generation: 11,
    });
    expect(replacementNode).toMatchObject({
      label: "Replacement",
      generation: 12,
    });
  });

  test("a started herdr-core terminal is the launched leaf once World shows it (#1075)", () => {
    // Core leaves are never actionable: World watches them. The launcher's
    // receipt must still find the new shell, or its window never opens.
    const core = (stale: boolean) =>
      readWorldObject(
        [
          {
            connectionId: "core",
            label: "Core host",
            source: "saved-profile",
            runtime: "herdr-core",
            isDefault: false,
            state: "ready",
            generation: 5,
            snapshotGeneration: 5,
            stale,
            actionable: true,
            snapshot: {
              workspaces: [
                {
                  workspace_id: "core-room",
                  number: 1,
                  label: "Core room",
                  focused: true,
                  pane_count: 1,
                  tab_count: 1,
                  agent_status: "unknown",
                },
              ],
              tabs: [
                {
                  tab_id: "core-tab",
                  workspace_id: "core-room",
                  number: 1,
                  label: "Shell",
                  focused: true,
                  pane_count: 1,
                  agent_status: "unknown",
                },
              ],
              panes: [
                {
                  pane_id: "t9",
                  terminal_id: "t9",
                  workspace_id: "core-room",
                  tab_id: "core-tab",
                  focused: true,
                  agent_status: "unknown",
                  runtime: "herdr-core",
                  revision: 1,
                },
              ],
              agents: [],
            },
          },
        ],
        "core",
      );
    const receipt = {
      connectionId: "core",
      runtimeGeneration: 5,
      terminalId: "t9",
    };
    const world = core(false);
    const shell = world.leaves.find((leaf) => leaf.terminalId === "t9")!;
    expect(shell.actionable).toBe(false);
    expect(shell.coreControl).toBe(true);
    expect(launchedWorldLeaf(world, receipt)).toBe(shell);
    expect(
      launchedWorldLeaf(world, { ...receipt, runtimeGeneration: 6 }),
    ).toBeUndefined();
    // A stale core snapshot opens nothing.
    expect(launchedWorldLeaf(core(true), receipt)).toBeUndefined();
  });

  test("defaults intent to Terminal while admitting explicit resource requests", () => {
    const world = readWorldObject(
      [
        {
          connectionId: "host-a",
          label: "Host A",
          source: "saved-profile",
          isDefault: true,
          state: "ready",
          generation: 11,
          snapshotGeneration: 11,
          stale: false,
          actionable: true,
          snapshot: {
            workspaces: [
              {
                workspace_id: "shared",
                number: 1,
                label: "Shared",
                focused: true,
                pane_count: 2,
                tab_count: 1,
                agent_status: "working",
              },
            ],
            tabs: [
              {
                tab_id: "tab-a",
                workspace_id: "shared",
                number: 1,
                label: "Work",
                focused: true,
                pane_count: 2,
                agent_status: "working",
              },
            ],
            panes: [
              {
                pane_id: "agent-pane",
                terminal_id: "agent-terminal",
                workspace_id: "shared",
                tab_id: "tab-a",
                focused: true,
                agent: "codex",
                agent_status: "working",
                revision: 1,
              },
              {
                pane_id: "shell-pane",
                terminal_id: "shell-terminal",
                workspace_id: "shared",
                tab_id: "tab-a",
                focused: false,
                agent_status: "unknown",
                revision: 1,
              },
            ],
            agents: [],
          },
        },
      ],
      "host-a",
    );
    const agent = world.leaves.find(({ kind }) => kind === "agent")!;
    const receipt = {
      connectionId: agent.connectionId,
      runtimeGeneration: agent.generation,
      terminalId: agent.terminalId,
    };
    expect(launchedWorldLeaf(world, receipt)).toBe(agent);
    expect(
      launchedWorldLeaf(world, {
        ...receipt,
        runtimeGeneration: receipt.runtimeGeneration + 1,
      }),
    ).toBeUndefined();
    const terminal = world.leaves.find(({ kind }) => kind === "terminal")!;

    expect(worldIntentViews(world.hosts[0])).toEqual([]);
    expect(worldIntentViews(world.spaces[0])).toEqual(["files", "changes"]);
    expect(worldIntentViews(agent)).toEqual([
      "terminal",
      "files",
      "changes",
      "history",
    ]);
    expect(worldIntentViews(terminal)).toEqual([
      "terminal",
      "files",
      "changes",
    ]);
    expect(worldIntentInitialView(agent, null)).toBe("terminal");
    expect(worldIntentInitialView(agent, "changes")).toBe("changes");
    expect(worldIntentInitialView(terminal, "history")).toBe("terminal");
    // This chooses the opening intent; the window checks actual Chat availability.
    // A shell opens Terminal and a workspace opens Files.
    expect(worldNodeOpenView(agent, "chat")).toBe("history");
    expect(worldNodeOpenView(agent, "terminal")).toBe("terminal");
    for (const harness of [
      "claude-code",
      "Claude",
      "pi-agent",
      "pi-coding-agent",
      " Pi-Coding-Agent ",
      "antigravity",
      "antigravity-cli",
      "antigravity cli",
      "muse-code",
      "muse code",
      "kimi-code",
      "kimi code",
      "grok-build",
      "grok build",
    ]) {
      const alias = { ...agent, pane: { ...agent.pane, agent: harness } };
      expect(worldNodeOpenView(alias, "chat")).toBe("history");
      expect(worldNodeOpenView(alias, "terminal")).toBe("terminal");
    }
    expect(worldNodeOpenView(terminal, "chat")).toBe("terminal");
    expect(
      worldNodeOpenView(
        { ...agent, pane: { ...agent.pane, agent: "gemini" } },
        "chat",
      ),
    ).toBe("history");
    const opening = worldInspectorForNode(
      { ...agent, agentSessionFingerprint: "reported-session" },
      "history",
      worldIntentViews(agent),
      worldInspectorContext(agent)!,
      { dock: "right", expanded: false, size: 520 },
    );
    expect(opening).toMatchObject({ view: "terminal", awaitChatSession: true });
    expect(worldNodeOpenView(world.spaces[0], "chat")).toBe("files");
    expect(worldNodeOpenView(world.hosts[0], "chat")).toBeNull();
    // The window's heading is its desk's name, as its tab shows (#1599).
    expect(worldInspectorContext(agent)).toMatchObject({
      kind: "agent",
      label: "Work",
      stateLabel: "working",
      locationLabel: "Shared · Host A",
      agent: "codex",
    });
    expect(
      worldInspectorContext({ ...agent, name: "scout" } as typeof agent),
    ).toMatchObject({ label: "scout", agent: "codex" });
    expect(worldInspectorContext(world.hosts[0])).toBeNull();
  });

  test("restores a valid last host before the default or current profile", () => {
    const connections = [{ id: "host-a" }, { id: "host-b" }];
    expect(
      chooseWorldSelectedConnection({
        activeConnectionId: "host-a",
        defaultConnectionId: "host-a",
        storedConnectionId: "host-b",
        connections,
      }),
    ).toBe("host-b");
    expect(
      chooseWorldSelectedConnection({
        activeConnectionId: "missing",
        defaultConnectionId: "host-a",
        storedConnectionId: "removed",
        connections,
      }),
    ).toBe("host-a");
    expect(
      chooseWorldSelectedConnection({
        activeConnectionId: "host-b",
        defaultConnectionId: "missing",
        storedConnectionId: null,
        connections,
      }),
    ).toBe("host-b");
    expect(
      chooseWorldSelectedConnection({
        activeConnectionId: "missing",
        defaultConnectionId: "missing",
        storedConnectionId: null,
        connections,
      }),
    ).toBeNull();
  });

  test("does not report a successful focus after its host lease changes", async () => {
    const space = readWorldObject(
      [
        {
          connectionId: "host-b",
          label: "Host B",
          source: "saved-profile",
          isDefault: false,
          state: "ready",
          generation: 7,
          snapshotGeneration: 7,
          stale: false,
          actionable: true,
          snapshot: {
            workspaces: [
              {
                workspace_id: "shared",
                number: 1,
                label: "Shared",
                focused: false,
                pane_count: 0,
                tab_count: 0,
                agent_status: "idle",
              },
            ],
            tabs: [],
            panes: [],
            agents: [],
          },
        },
      ],
      "host-b",
    ).spaces[0];
    let activeConnectionId = "host-b";
    let ownerGeneration = 7;
    let focusTarget: unknown;
    const focusStore = {
      get: () => ({
        activeConnectionId,
        serverRuntimeGeneration: 7,
        connections: [
          { id: "host-b", state: "ready", generation: ownerGeneration },
        ],
      }),
      selectConnection: () => true,
      refresh: async () => undefined,
      focusQualifiedTarget: async (target: unknown) => {
        focusTarget = target;
        activeConnectionId = "host-a";
        ownerGeneration = 8;
        return true;
      },
    };

    await expect(focusWorldNode(space, focusStore)).rejects.toThrow(
      "The selected host changed while it was opening",
    );
    expect(focusTarget).toEqual({
      connectionId: "host-b",
      runtimeGeneration: 7,
      workspaceId: "shared",
      paneId: null,
    });
  });

  test("dispatches an Inspector request only for the exact selected host lease", async () => {
    const node = readWorldObject(
      [
        {
          connectionId: "host-a",
          label: "Host A",
          source: "saved-profile",
          isDefault: true,
          state: "ready",
          generation: 11,
          snapshotGeneration: 11,
          stale: false,
          actionable: true,
          snapshot: {
            workspaces: [
              {
                workspace_id: "shared",
                number: 1,
                label: "Shared",
                focused: true,
                pane_count: 1,
                tab_count: 1,
                agent_status: "working",
              },
            ],
            tabs: [
              {
                tab_id: "tab-a",
                workspace_id: "shared",
                number: 1,
                label: "Agent",
                focused: true,
                pane_count: 1,
                agent_status: "working",
              },
            ],
            panes: [
              {
                pane_id: "pane-a",
                terminal_id: "terminal-a",
                workspace_id: "shared",
                tab_id: "tab-a",
                focused: true,
                agent: "codex",
                agent_status: "working",
                revision: 1,
              },
            ],
            agents: [],
          },
        },
      ],
      "host-a",
    ).leaves[0];
    const requests: Event[] = [];
    const focusStore = {
      get: () => ({
        activeConnectionId: "host-a",
        connectionGeneration: 23,
        serverRuntimeGeneration: 11,
        connections: [{ id: "host-a", state: "ready", generation: 11 }],
      }),
      selectConnection: () => true,
      refresh: async () => undefined,
      focusQualifiedTarget: async () => true,
    };
    const target = {
      dispatchEvent: (event: Event) => {
        requests.push(event);
        return true;
      },
    };

    await dispatchWorldInspectorRequest(node, "history", focusStore, target);

    expect(requests).toHaveLength(1);
    expect((requests[0] as CustomEvent).detail).toEqual({
      connectionId: "host-a",
      generation: 23,
      workspaceId: "shared",
      view: "history",
      originPaneId: "pane-a",
      availableViews: ["terminal", "files", "changes", "history"],
    });

    await expect(
      dispatchWorldInspectorRequest(
        node,
        "history",
        { ...focusStore, focusQualifiedTarget: async () => false },
        target,
      ),
    ).rejects.toThrow("The selected item could not be focused");
    expect(requests).toHaveLength(1);
  });

  test("admits Inspector identity only after focus and immediately before its resource request", async () => {
    const node = readWorldObject(
      [
        {
          connectionId: "host-a",
          label: "Host A",
          source: "saved-profile",
          isDefault: true,
          state: "ready",
          generation: 11,
          snapshotGeneration: 11,
          stale: false,
          actionable: true,
          snapshot: {
            workspaces: [
              {
                workspace_id: "shared",
                number: 1,
                label: "Shared",
                focused: true,
                pane_count: 0,
                tab_count: 0,
                agent_status: "idle",
              },
            ],
            tabs: [],
            panes: [],
            agents: [],
          },
        },
      ],
      "host-a",
    ).spaces[0];
    const focus = Promise.withResolvers<void>();
    const order: string[] = [];
    const focusStore = {
      get: () => ({
        activeConnectionId: "host-a",
        connectionGeneration: 23,
        serverRuntimeGeneration: 11,
        connections: [{ id: "host-a", state: "ready", generation: 11 }],
      }),
      selectConnection: () => true,
      refresh: async () => undefined,
      focusQualifiedTarget: async () => {
        await focus.promise;
        return true;
      },
    };
    const opening = dispatchWorldInspectorRequest(
      node,
      "files",
      focusStore,
      {
        dispatchEvent: () => {
          order.push("resource");
          return true;
        },
      },
      () => order.push("identity"),
    );

    await Promise.resolve();
    expect(order).toEqual([]);
    focus.resolve();
    await opening;
    expect(order).toEqual(["identity", "resource"]);
  });

  test("gives one presentation exclusive ownership of the selected terminal", () => {
    expect(terminalPresentationTarget(true, null, false)).toBe("spaces");
    expect(
      terminalPresentationTarget(
        false,
        {
          open: true,
          view: "terminal",
          originPaneId: "pane-a",
        },
        false,
      ),
    ).toBe("inspector");
    expect(
      terminalPresentationTarget(
        true,
        {
          open: true,
          view: "terminal",
          originPaneId: "pane-a",
        },
        false,
      ),
    ).toBe("spaces");
    expect(
      terminalPresentationTarget(
        false,
        {
          open: true,
          view: "files",
          originPaneId: "pane-a",
        },
        false,
      ),
    ).toBeNull();
    expect(
      terminalPresentationTarget(
        false,
        {
          open: true,
          view: "terminal",
        },
        false,
      ),
    ).toBeNull();
    expect(
      terminalPresentationTarget(
        true,
        {
          open: true,
          view: "terminal",
          originPaneId: "pane-a",
        },
        true,
      ),
    ).toBe("spaces");
  });

  test("admits additional floating terminals while focusing an existing conversation", () => {
    const terminals = Array.from({ length: 5 }, (_, index) => ({
      nodeId: `node-${index}`,
      connectionId: "local",
      runtimeGeneration: 1,
      paneId: `pane-${index}`,
      terminalId: `terminal-${index}`,
      label: `Terminal ${index}`,
      hostLabel: "Local",
      spaceLabel: "Studio",
    }));
    expect(
      upsertWorldFloatingTerminal(terminals, {
        ...terminals[0]!,
        label: "Focused",
      }),
    ).toEqual({
      terminals: [
        ...terminals.slice(1),
        { ...terminals[0]!, label: "Focused" },
      ],
      admitted: true,
    });
    expect(
      upsertWorldFloatingTerminal(terminals, {
        ...terminals[0]!,
        nodeId: "node-new",
        paneId: "pane-new",
        terminalId: "terminal-new",
      }),
    ).toEqual({
      terminals: [
        ...terminals,
        {
          ...terminals[0]!,
          nodeId: "node-new",
          paneId: "pane-new",
          terminalId: "terminal-new",
        },
      ],
      admitted: true,
    });
  });

  test("keys conversations by connection, runtime generation, and terminal identity", () => {
    const local = {
      nodeId: "local-node",
      connectionId: "local",
      runtimeGeneration: 4,
      paneId: "shared-pane",
      terminalId: "shared-terminal",
      label: "Local",
      hostLabel: "Local",
      spaceLabel: "Studio",
    };
    const remote = {
      ...local,
      nodeId: "remote-node",
      connectionId: "remote",
      label: "Remote",
      hostLabel: "Remote",
    };
    const replacement = { ...local, nodeId: "new-node", runtimeGeneration: 5 };

    expect(upsertWorldFloatingTerminal([local], remote).terminals).toEqual([
      local,
      remote,
    ]);
    expect(upsertWorldFloatingTerminal([local], replacement).terminals).toEqual(
      [local, replacement],
    );
    expect(
      upsertWorldFloatingTerminal([local], { ...local, label: "Focused" })
        .terminals,
    ).toEqual([{ ...local, label: "Focused" }]);
  });

  test("retires conversations outside the exact active runtime lease", () => {
    const conversations = [
      {
        nodeId: "local-current",
        connectionId: "local",
        runtimeGeneration: 4,
        paneId: "pane-a",
        terminalId: "terminal-a",
        label: "Current",
        hostLabel: "Local",
        spaceLabel: "Studio",
      },
      {
        nodeId: "local-old",
        connectionId: "local",
        runtimeGeneration: 3,
        paneId: "pane-b",
        terminalId: "terminal-b",
        label: "Old",
        hostLabel: "Local",
        spaceLabel: "Studio",
      },
      {
        nodeId: "remote",
        connectionId: "remote",
        runtimeGeneration: 8,
        paneId: "pane-c",
        terminalId: "terminal-c",
        label: "Remote",
        hostLabel: "Remote",
        spaceLabel: "Review",
      },
    ];

    expect(
      retainWorldFloatingTerminals(conversations, {
        connectionId: "local",
        runtimeGeneration: 4,
      }),
    ).toEqual([conversations[0]]);
    expect(retainWorldFloatingTerminals(conversations, null)).toEqual([]);
  });

  test("admits more than five independently stateful floating Inspector conversations", () => {
    const conversations = Array.from({ length: 5 }, (_, index) =>
      inspectorConversation(index),
    );
    expect(
      upsertWorldInspectorConversation(conversations, {
        ...conversations[0]!,
        view: "files",
      }),
    ).toEqual({
      conversations: [
        ...conversations.slice(1),
        { ...conversations[0]!, view: "files" },
      ],
      admitted: true,
    });
    expect(
      upsertWorldInspectorConversation(conversations, inspectorConversation(6)),
    ).toEqual({
      conversations: [...conversations, inspectorConversation(6)],
      admitted: true,
    });
  });

  test("uses one generation-qualified tab window while sibling pane context changes", () => {
    const first = inspectorConversation(0);
    const sibling = {
      ...first,
      nodeId: "sibling-node",
      paneId: "sibling-pane",
      terminalId: "sibling-terminal",
      resourceIdentity: "sibling-session",
      label: "Sibling",
    };
    const otherTab = { ...sibling, tabId: "other-tab" };

    expect(worldInspectorWindowId(first)).toBe(worldInspectorWindowId(sibling));
    expect(worldInspectorWindowId(first)).not.toBe(
      worldInspectorWindowId(otherTab),
    );
    expect(
      worldInspectorWindowId({ ...sibling, runtimeGeneration: 5 }),
    ).not.toBe(worldInspectorWindowId(first));
    expect(upsertWorldInspectorConversation([first], sibling)).toEqual({
      conversations: [sibling],
      admitted: true,
    });
    expect(
      reconcileWorldInspectorConversation(first, {
        ...sibling,
        view: "terminal",
      }).view,
    ).toBe("terminal");
    expect(
      reconcileWorldInspectorConversation(
        { ...first, focusedListAdmissionAt: 123 },
        sibling,
      ).focusedListAdmissionAt,
    ).toBe(123);
    expect(
      reconcileWorldInspectorConversation(
        { ...first, view: "files" },
        { ...sibling, view: "terminal" },
      ).view,
    ).toBe("files");
    expect(
      reconcileWorldInspectorConversation(
        { ...first, view: "changes" },
        { ...sibling, view: "terminal" },
      ).view,
    ).toBe("changes");
  });

  test("reselects only a live sibling from the exact tab and lease", () => {
    const connection = {
      connectionId: "host-a",
      label: "Example Host",
      source: "saved-profile" as const,
      isDefault: true,
      state: "ready" as const,
      generation: 4,
      snapshotGeneration: 4,
      stale: false,
      actionable: true,
      snapshot: {
        workspaces: [
          {
            workspace_id: "workspace-a",
            number: 1,
            label: "Workspace",
            focused: true,
            pane_count: 3,
            tab_count: 2,
            agent_status: "working",
          },
        ],
        tabs: [
          {
            tab_id: "tab-a",
            workspace_id: "workspace-a",
            number: 1,
            label: "First",
            focused: true,
            pane_count: 2,
            agent_status: "working",
          },
          {
            tab_id: "tab-b",
            workspace_id: "workspace-a",
            number: 2,
            label: "Second",
            focused: false,
            pane_count: 1,
            agent_status: "idle",
          },
        ],
        panes: [
          {
            pane_id: "pane-a",
            terminal_id: "terminal-a",
            workspace_id: "workspace-a",
            tab_id: "tab-a",
            focused: true,
            agent_status: "working",
            revision: 1,
          },
          {
            pane_id: "pane-b",
            terminal_id: "terminal-b",
            workspace_id: "workspace-a",
            tab_id: "tab-a",
            focused: false,
            agent_status: "idle",
            revision: 1,
          },
          {
            pane_id: "pane-c",
            terminal_id: "terminal-c",
            workspace_id: "workspace-a",
            tab_id: "tab-b",
            focused: false,
            agent_status: "idle",
            revision: 1,
          },
        ],
        agents: [],
      },
    };
    const world = readWorldObject([connection], "host-a");
    const firstNode = world.leaves.find((leaf) => leaf.nativeId === "pane-a")!;
    const sibling = world.leaves.find((leaf) => leaf.nativeId === "pane-b")!;
    const conversation = worldInspectorForNode(
      firstNode,
      "terminal",
      ["terminal", "files", "changes"],
      worldInspectorContext(firstNode)!,
      { dock: "right", expanded: false, size: 520 },
    )!;

    expect(worldInspectorWindowIdForNode(firstNode)).toBe(
      worldInspectorWindowIdForNode(sibling),
    );
    expect(worldNodeForInspectorConversation(world, conversation)?.id).toBe(
      firstNode.id,
    );
    expect(
      worldNodeForInspectorPaneFocus(world, conversation, "pane-b")?.id,
    ).toBe(sibling.id);
    expect(
      worldNodeForInspectorPaneFocus(world, conversation, "pane-c"),
    ).toBeNull();
    expect(
      worldNodeForInspectorPaneFocus(
        world,
        { ...conversation, runtimeGeneration: 5 },
        "pane-b",
      ),
    ).toBeNull();
    const afterClose = readWorldObject(
      [
        {
          ...connection,
          snapshot: {
            ...connection.snapshot,
            panes: connection.snapshot.panes.filter(
              (pane) => pane.pane_id !== "pane-a",
            ),
          },
        },
      ],
      "host-a",
    );
    expect(
      worldNodeForInspectorConversation(afterClose, conversation)?.nativeId,
    ).toBe("pane-b");
    expect(
      worldNodeForInspectorPaneFocus(afterClose, conversation, "pane-a"),
    ).toBeNull();
    const moved = readWorldObject(
      [
        {
          ...connection,
          snapshot: {
            ...connection.snapshot,
            panes: connection.snapshot.panes
              .filter((pane) => pane.pane_id !== "pane-b")
              .map((pane) => ({ ...pane, tab_id: "tab-b" })),
          },
        },
      ],
      "host-a",
    );
    expect(worldNodeForInspectorConversation(moved, conversation)).toBeNull();
    const reconnected = readWorldObject(
      [
        {
          ...connection,
          generation: 5,
          snapshotGeneration: 5,
        },
      ],
      "host-a",
    );
    expect(
      worldNodeForInspectorConversation(reconnected, conversation),
    ).toBeNull();
  });

  test("retires whole Inspectors outside their exact runtime lease", () => {
    const current = inspectorConversation(0);
    const old = { ...inspectorConversation(1), runtimeGeneration: 3 };
    expect(
      retainWorldInspectorConversations([current, old], {
        connectionId: "local",
        runtimeGeneration: 4,
      }),
    ).toEqual([current]);
  });

  test("refreshes retained Inspector identity and resets a replaced agent session", () => {
    const current = {
      ...inspectorConversation(0),
      resourceIdentity: "session-a",
      label: "Old agent",
      paneId: "old-pane",
      view: "history" as const,
      dock: "bottom" as const,
      expanded: true,
      size: 640,
    };
    const observed: WorldInspectorConversation = {
      ...inspectorConversation(0),
      resourceIdentity: "session-b",
      label: "New agent",
      paneId: "new-pane",
      context: {
        kind: "agent" as const,
        label: "New agent",
        stateLabel: "Working",
        locationLabel: "Studio · Local",
        taskSummary: "New session",
      },
      availableViews: ["terminal", "files", "changes"],
      view: "terminal" as const,
    };

    expect(reconcileWorldInspectorConversation(current, observed)).toEqual({
      ...observed,
      dock: "bottom",
      expanded: true,
      size: 640,
    });
  });

  test("resets Inspector resource state when a pane-only agent session is replaced", () => {
    const first = {
      connectionId: "local",
      label: "Local",
      source: "startup-config" as const,
      isDefault: true,
      state: "ready" as const,
      generation: 4,
      snapshotGeneration: 4,
      stale: false,
      actionable: true,
      snapshot: {
        workspaces: [
          {
            workspace_id: "workspace",
            number: 1,
            label: "Workspace",
            focused: true,
            pane_count: 1,
            tab_count: 1,
            agent_status: "working" as const,
          },
        ],
        tabs: [
          {
            tab_id: "tab",
            workspace_id: "workspace",
            number: 1,
            label: "Tab",
            focused: true,
            pane_count: 1,
            agent_status: "working" as const,
          },
        ],
        panes: [
          {
            pane_id: "pane",
            terminal_id: "terminal",
            workspace_id: "workspace",
            tab_id: "tab",
            focused: true,
            agent: "codex",
            agent_status: "working" as const,
            revision: 1,
            agent_session: {
              source: "herdr:codex",
              agent: "codex",
              kind: "id",
              value: "first-pane-session",
            },
          },
        ],
        agents: [],
      },
    };
    const second = {
      ...first,
      snapshot: {
        ...first.snapshot,
        panes: [
          {
            ...first.snapshot.panes[0],
            agent_session: {
              source: "herdr:codex",
              agent: "codex",
              kind: "id",
              value: "second-pane-session",
            },
          },
        ],
      },
    };
    const context = {
      kind: "agent" as const,
      label: "Codex",
      stateLabel: "Working",
      locationLabel: "Workspace · Local",
    };
    const preferences = { dock: "right" as const, expanded: false, size: 520 };
    const availableViews = ["terminal", "files", "changes"] as const;
    const firstNode = readWorldObject([first], "local").leaves[0]!;
    const secondNode = readWorldObject([second], "local").leaves[0]!;
    const current = worldInspectorForNode(
      firstNode,
      "changes",
      [...availableViews],
      context,
      preferences,
    )!;
    const observed = worldInspectorForNode(
      secondNode,
      "terminal",
      [...availableViews],
      context,
      preferences,
    )!;

    expect(firstNode.agentSessionIdentity).toBeUndefined();
    expect(secondNode.agentSessionIdentity).toBeUndefined();
    expect(firstNode.agentSessionFingerprint).not.toBe(
      secondNode.agentSessionFingerprint,
    );
    expect(current.resourceIdentity).not.toBe(observed.resourceIdentity);
    expect(reconcileWorldInspectorConversation(current, observed).view).toBe(
      "terminal",
    );
  });

  test("refreshes Inspector metadata without discarding same-session resource state", () => {
    const current = {
      ...inspectorConversation(0),
      resourceIdentity: "session-a",
      label: "Old label",
      view: "files" as const,
    };
    const observed = {
      ...inspectorConversation(0),
      resourceIdentity: "session-a",
      label: "New label",
      context: {
        ...inspectorConversation(0).context,
        label: "New label",
        taskSummary: "Updated task",
      },
      view: "terminal" as const,
    };

    expect(reconcileWorldInspectorConversation(current, observed)).toEqual({
      ...observed,
      view: "files",
    });
  });

  test("does not dispatch Inspector work after a generation replacement", async () => {
    const node = readWorldObject(
      [
        {
          connectionId: "host-a",
          label: "Host A",
          source: "saved-profile",
          isDefault: true,
          state: "ready",
          generation: 11,
          snapshotGeneration: 11,
          stale: false,
          actionable: true,
          snapshot: {
            workspaces: [
              {
                workspace_id: "shared",
                number: 1,
                label: "Shared",
                focused: true,
                pane_count: 0,
                tab_count: 0,
                agent_status: "idle",
              },
            ],
            tabs: [],
            panes: [],
            agents: [],
          },
        },
      ],
      "host-a",
    ).spaces[0];
    let generation = 11;
    const requests: Event[] = [];
    const focusStore = {
      get: () => ({
        activeConnectionId: "host-a",
        connectionGeneration: 23,
        serverRuntimeGeneration: generation,
        connections: [{ id: "host-a", state: "ready", generation }],
      }),
      selectConnection: () => true,
      refresh: async () => undefined,
      focusQualifiedTarget: async () => {
        generation = 12;
        return true;
      },
    };
    const target = {
      dispatchEvent: (event: Event) => {
        requests.push(event);
        return true;
      },
    };

    await expect(
      dispatchWorldInspectorRequest(node, "files", focusStore, target, () =>
        requests.push(new Event("identity")),
      ),
    ).rejects.toThrow("The selected host changed while it was opening");
    expect(requests).toHaveLength(0);
  });

  test("suppresses App global shortcuts while Spaces is hidden", () => {
    const keyboardEvent = {
      defaultPrevented: false,
      isComposing: false,
      keyCode: 84,
    } as KeyboardEvent;
    expect(appShouldHandleGlobalShortcut(false, keyboardEvent)).toBe(false);
    expect(appShouldHandleGlobalShortcut(true, keyboardEvent)).toBe(true);
  });
});

test("observation reconciliation preserves concurrently admitted and explicitly changed Inspectors", () => {
  const old = inspectorConversation(1);
  const added = inspectorConversation(2);
  const refreshed = { ...old, label: "Refreshed" };
  expect(reconcileObservedInspectors([old, added], [old], [refreshed])).toEqual(
    [refreshed, added],
  );
  const explicit = { ...old, view: "files" as const };
  expect(reconcileObservedInspectors([explicit, added], [old], [])).toEqual([
    explicit,
    added,
  ]);
  expect(reconcileObservedInspectors([old, added], [old], [])).toEqual([added]);
});

test("presentation retention follows exact catalogue owners regardless of host readiness", () => {
  const alpha = { ...inspectorConversation(1), connectionId: "alpha" };
  const beta = { ...inspectorConversation(2), connectionId: "beta" };
  const owners = [
    { connectionId: "alpha", runtimeGeneration: 4, state: "failed" },
    { connectionId: "beta", runtimeGeneration: 4, state: "ready" },
  ];
  const retained = retainWorldInspectorConversations([alpha, beta], owners);
  expect(retained[0]).toBe(alpha);
  expect(retained[1]).toBe(beta);
  expect(retainWorldInspectorConversations(retained, owners.slice(1))).toEqual([
    beta,
  ]);
});

test("a reported session alone cannot select Chat; manual views and replacements stay fenced", () => {
  const waiting = { ...inspectorConversation(0), awaitChatSession: true };
  const arrived = {
    ...waiting,
    view: "history" as const,
    resourceIdentity: "session",
    agentSessionFingerprint: "session",
  };
  expect(reconcileWorldInspectorConversation(waiting, arrived)).toMatchObject({
    view: "terminal",
    awaitChatSession: true,
  });
  expect(
    reconcileWorldInspectorConversation(
      { ...waiting, view: "files", awaitChatSession: false },
      arrived,
    ).view,
  ).toBe("files");
  // A replacement terminal is observed as the factory opens it: Terminal.
  const replaced = reconcileWorldInspectorConversation(waiting, {
    ...arrived,
    view: "terminal",
    terminalId: "replacement",
  });
  expect(replaced).toMatchObject({ view: "terminal", awaitChatSession: false });
  expect(
    reconcileWorldInspectorConversation(replaced, {
      ...arrived,
      terminalId: "replacement",
      resourceIdentity: "next",
    }).view,
  ).toBe("terminal");
});

test("an opening window's manual view resets when its session, terminal or harness is replaced", () => {
  const leaf = (patch: Record<string, unknown>, session?: string) =>
    readWorldObject(
      [
        {
          connectionId: "local",
          label: "Local",
          source: "startup-config",
          isDefault: true,
          state: "ready",
          generation: 4,
          snapshotGeneration: 4,
          stale: false,
          actionable: true,
          snapshot: {
            workspaces: [
              {
                workspace_id: "room",
                number: 1,
                label: "Room",
                focused: true,
                pane_count: 1,
                tab_count: 1,
                agent_status: "idle",
              },
            ],
            tabs: [
              {
                tab_id: "tab",
                workspace_id: "room",
                number: 1,
                label: "Agent",
                focused: true,
                pane_count: 1,
                agent_status: "idle",
              },
            ],
            panes: [
              {
                pane_id: "pane",
                workspace_id: "room",
                tab_id: "tab",
                terminal_id: "terminal-a",
                focused: true,
                agent: "claude",
                agent_status: "idle",
                revision: 1,
                ...(session
                  ? {
                      agent_session: {
                        source: "herdr:claude",
                        agent: "claude",
                        kind: "id",
                        value: session,
                      },
                    }
                  : {}),
                ...patch,
              },
            ],
            agents: [],
          },
        },
      ] as Parameters<typeof readWorldObject>[0],
      "local",
    ).leaves[0]!;
  const open = (node: ReturnType<typeof leaf>, view: "terminal" | "history") =>
    worldInspectorForNode(
      node,
      view,
      worldIntentViews(node),
      worldInspectorContext(node)!,
      { dock: "right", expanded: false, size: 520 },
    )!;
  for (const session of [undefined, "session-a"]) {
    const opened = open(leaf({}, session), "history");
    expect([opened.view, opened.awaitChatSession]).toEqual(["terminal", true]);
    for (const view of ["files", "history"] as const) {
      // The owner's choice landed before (`false`) or after (no flag) the
      // Chat read; either way a replacement opens on its own view.
      for (const awaitChatSession of [false, undefined]) {
        const manual = { ...opened, view, awaitChatSession };
        const replacements = [
          leaf({ terminal_id: "terminal-b" }, session),
          leaf({ agent: "codex" }, session),
          ...(session ? [leaf({}, "session-b")] : []),
        ];
        for (const replacement of replacements) {
          const observed = open(replacement, "terminal");
          expect(observed.resourceIdentity).not.toBe(manual.resourceIdentity);
          expect(
            reconcileWorldInspectorConversation(manual, observed).view,
          ).toBe("terminal");
        }
      }
      if (session) continue;
      // The same choice still survives the session's first arrival.
      const arrival = open(leaf({}, "session-a"), "terminal");
      expect(
        reconcileWorldInspectorConversation(
          { ...opened, view, awaitChatSession: false },
          arrival,
        ).view,
      ).toBe(view);
    }
  }
});
