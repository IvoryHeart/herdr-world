import { describe, expect, test } from "bun:test";
import { tabLayoutMatchesSnapshot } from "./visibleTabLayout";
import type { Pane, PaneLayout, Tab, Workspace } from "./types";

const identity = {
  connectionId: "connection-example",
  connectionGeneration: 4,
  runtimeGeneration: 8,
  workspaceId: "workspace-example",
  tabId: "tab-example",
};

function pane(paneId: string, tabId = identity.tabId): Pane {
  return {
    pane_id: paneId,
    terminal_id: `terminal-${paneId}`,
    workspace_id: identity.workspaceId,
    tab_id: tabId,
    focused: paneId === "pane-a",
    agent_status: "unknown",
    revision: 1,
  };
}

const workspace: Workspace = {
  workspace_id: identity.workspaceId,
  number: 1,
  label: "Workspace",
  focused: true,
  pane_count: 2,
  tab_count: 1,
  agent_status: "unknown",
};

const tab: Tab = {
  tab_id: identity.tabId,
  workspace_id: identity.workspaceId,
  number: 1,
  label: "Tab",
  focused: true,
  pane_count: 2,
  agent_status: "unknown",
};

const layout: PaneLayout = {
  workspace_id: identity.workspaceId,
  tab_id: identity.tabId,
  zoomed: false,
  area: { x: 0, y: 0, width: 100, height: 40 },
  focused_pane_id: "pane-a",
  panes: [
    {
      pane_id: "pane-a",
      focused: true,
      rect: { x: 0, y: 0, width: 50, height: 40 },
    },
    {
      pane_id: "pane-b",
      focused: false,
      rect: { x: 50, y: 0, width: 50, height: 40 },
    },
  ],
  splits: [],
};

const snapshot = {
  activeConnectionId: identity.connectionId,
  connectionGeneration: identity.connectionGeneration,
  serverRuntimeGeneration: identity.runtimeGeneration,
  workspaces: [workspace],
  tabs: [tab],
  panes: [pane("pane-a"), pane("pane-b")],
};

describe("visible tab layout fencing", () => {
  test("accepts exactly the current tab split", () => {
    expect(tabLayoutMatchesSnapshot(layout, identity, snapshot)).toBe(true);
  });

  test("rejects an old connection or runtime lease", () => {
    expect(
      tabLayoutMatchesSnapshot(layout, identity, {
        ...snapshot,
        connectionGeneration: 5,
      }),
    ).toBe(false);
    expect(
      tabLayoutMatchesSnapshot(layout, identity, {
        ...snapshot,
        serverRuntimeGeneration: 9,
      }),
    ).toBe(false);
    expect(
      tabLayoutMatchesSnapshot(layout, identity, {
        ...snapshot,
        activeConnectionId: "other",
      }),
    ).toBe(false);
  });

  test("rejects split, close and move races", () => {
    expect(
      tabLayoutMatchesSnapshot(layout, identity, {
        ...snapshot,
        panes: [...snapshot.panes, pane("pane-c")],
      }),
    ).toBe(false);
    expect(
      tabLayoutMatchesSnapshot(layout, identity, {
        ...snapshot,
        panes: [pane("pane-a")],
      }),
    ).toBe(false);
    expect(
      tabLayoutMatchesSnapshot(layout, identity, {
        ...snapshot,
        panes: [pane("pane-a"), pane("pane-b", "other-tab")],
      }),
    ).toBe(false);
  });

  test("rejects malformed layout replies before presenting terminals", () => {
    expect(
      tabLayoutMatchesSnapshot(
        { ...layout, panes: undefined },
        identity,
        snapshot,
      ),
    ).toBe(false);
    expect(
      tabLayoutMatchesSnapshot(
        { ...layout, area: { x: 0 } },
        identity,
        snapshot,
      ),
    ).toBe(false);
    expect(
      tabLayoutMatchesSnapshot(
        { ...layout, area: { ...layout.area, width: -1 } },
        identity,
        snapshot,
      ),
    ).toBe(false);
    expect(
      tabLayoutMatchesSnapshot(
        { ...layout, area: { ...layout.area, height: 0 } },
        identity,
        snapshot,
      ),
    ).toBe(false);
  });

  test("accepts a tab no client shows, whose panes can be 0 cells tall", () => {
    const squeezed: PaneLayout = {
      ...layout,
      area: { x: 0, y: 0, width: 10, height: 1 },
      panes: [
        { ...layout.panes[0]!, rect: { x: 0, y: 0, width: 5, height: 1 } },
        { ...layout.panes[1]!, rect: { x: 5, y: 1, width: 5, height: 0 } },
      ],
    };
    expect(tabLayoutMatchesSnapshot(squeezed, identity, snapshot)).toBe(true);
    expect(
      tabLayoutMatchesSnapshot(
        {
          ...squeezed,
          panes: [
            squeezed.panes[0]!,
            {
              ...squeezed.panes[1]!,
              rect: { x: 5, y: 1, width: 5, height: -1 },
            },
          ],
        },
        identity,
        snapshot,
      ),
    ).toBe(false);
  });

  test("rejects a tab or workspace no longer in the observed topology", () => {
    expect(
      tabLayoutMatchesSnapshot(layout, identity, { ...snapshot, tabs: [] }),
    ).toBe(false);
    expect(
      tabLayoutMatchesSnapshot(layout, identity, {
        ...snapshot,
        workspaces: [],
      }),
    ).toBe(false);
    expect(
      tabLayoutMatchesSnapshot(layout, identity, {
        ...snapshot,
        workspaces: [{ ...workspace, focused: false }],
      }),
    ).toBe(true);
  });
});
