import { expect, spyOn, test } from "bun:test";
import { Window } from "happy-dom";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as storeModule from "../store";
import type { Pane, Tab } from "../types";
import { worldRuntimeStore } from "../world/runtimeStore";
import {
  AgentContextMenu,
  AgentRow,
  nestedAgentPaneIds,
} from "./WorkspaceAgentRows";

function pane(overrides: Partial<Pane> = {}): Pane {
  return {
    pane_id: "w1:p1",
    terminal_id: "term1",
    workspace_id: "w1",
    tab_id: "t1",
    focused: false,
    cwd: "/projects/Alice",
    agent: "claude",
    agent_status: "working",
    status: "working",
    revision: 1,
    ...overrides,
  };
}

function tab(label: string, tabId = "t1", workspaceId = "w1"): Tab {
  return {
    tab_id: tabId,
    workspace_id: workspaceId,
    number: 1,
    label,
    name: label,
    focused: false,
    pane_count: 1,
    agent_status: "working",
  };
}

function renderRow(
  target: Pane,
  tabs: Tab[] = [],
  overrides: Partial<Parameters<typeof AgentRow>[0]> = {},
) {
  const state = { ...storeModule.store.get(), tabs };
  const selector = spyOn(storeModule, "useStoreSelector").mockImplementation(
    (select) => select(state),
  );
  try {
    return renderToStaticMarkup(
      createElement(AgentRow, {
        pane: target,
        selected: false,
        showPaneId: false,
        onOpenMenu() {},
        ...overrides,
      }),
    );
  } finally {
    selector.mockRestore();
  }
}

const parserWindow = new Window({
  settings: {
    disableJavaScriptEvaluation: true,
    disableJavaScriptFileLoading: true,
    disableCSSFileLoading: true,
  },
});

function title(markup: string): string {
  const document = new parserWindow.DOMParser().parseFromString(
    markup,
    "text/html",
  );
  const label = document.querySelector(".agent-title-label");
  if (!label) throw new Error("Agent title label is missing");
  return label.textContent;
}

test("agent titles preserve escaped names and nested pane IDs as text", () => {
  const name = `<review> & "quoted" 'work'`;
  expect(title(renderRow(pane({ name })))).toBe(`${name} · Alice`);
  expect(title(renderRow(pane({ name }), [], { showPaneId: true }))).toBe(
    `${name} · Alice · p1`,
  );
});

test("nested rows show World's published name, never the runtime fields", () => {
  // The service named this agent scout; Herdr's own fields and the tab
  // label are not names Spaces reads.
  const named = pane({ name: "scout", agent_name: "other", cwd: "/p/project" });
  expect(title(renderRow(named, [tab("Implementation")]))).toBe(
    "scout · project",
  );
  // An unnamed claude: World published its harness.
  const unnamed = pane({ name: "claude", cwd: "/p/project" });
  expect(title(renderRow(unnamed, [tab("Implementation")]))).toBe(
    "claude · project",
  );
  expect(title(renderRow(pane({ name: "Alice" })))).toBe("Alice");
  expect(
    title(
      renderRow(pane({ name: "Planning", foreground_cwd: "C:\\p\\Infra\\" })),
    ),
  ).toBe("Planning · Infra");
});

test("a row World has not named reads Agent, never a derived name", () => {
  expect(title(renderRow(pane({ agent_name: "otter" }), [tab("Desk")]))).toBe(
    "Agent · Alice",
  );
  expect(title(renderRow(pane({ cwd: undefined, agent: undefined })))).toBe(
    "Terminal",
  );
});

test("only agents with actual icons lose their redundant harness text", () => {
  for (const agent of [
    "claude",
    "Claude Code.exe",
    "pi-coding-agent",
    "github_copilot",
    "qoderclicn",
  ]) {
    expect(title(renderRow(pane({ agent, name: "Alice" })))).toBe("Alice");
  }
  for (const agent of ["custom-agent", "omp", "droid", "hermes"]) {
    expect(title(renderRow(pane({ agent, name: "Alice" })))).toBe(
      `Alice · ${agent}`,
    );
    expect(title(renderRow(pane({ agent, name: agent, cwd: undefined })))).toBe(
      agent,
    );
  }
});

test("pane IDs appear only for same-tab agents or ambiguous workspace titles", () => {
  const nameOf = (row: Pane) => row.name ?? "Agent";
  const first = pane({ name: "Alice" });
  const second = pane({ pane_id: "w1:p2", tab_id: "t2", name: "Infra" });
  expect(nestedAgentPaneIds([first, second], nameOf)).toEqual(new Set());
  expect(nestedAgentPaneIds([first], nameOf)).toEqual(new Set());
  expect(nestedAgentPaneIds([], nameOf)).toEqual(new Set());
  const both = new Set([first.pane_id, second.pane_id]);
  expect(
    nestedAgentPaneIds(
      [first, { ...second, tab_id: "t1", cwd: "/other" }],
      nameOf,
    ),
  ).toEqual(both);
  const twin = { ...second, name: "Alice" };
  expect(nestedAgentPaneIds([first, twin], nameOf)).toEqual(both);
  expect(
    nestedAgentPaneIds([first, { ...twin, cwd: "/elsewhere/Bob" }], nameOf),
  ).toEqual(new Set());
  expect(
    nestedAgentPaneIds([first, { ...twin, agent: "custom-agent" }], nameOf),
  ).toEqual(new Set());
  const ids = nestedAgentPaneIds([first, twin], nameOf);
  expect(
    title(renderRow(first, [], { showPaneId: ids.has(first.pane_id) })),
  ).toBe("Alice · p1");
  expect(
    title(renderRow(twin, [], { showPaneId: ids.has(twin.pane_id) })),
  ).toBe("Alice · p2");
});

test("nested details preserve names, pane IDs, full paths, default tabs and status", () => {
  const target = pane({ foreground_cwd: "/active/Alice", name: "claude" });
  const markup = renderRow(target, [tab("Tab 1")]);
  const details =
    "claude pane w1:p1, tab Tab 1, status working, /active/Alice, /projects/Alice";
  expect(markup).toContain(`title="${details}"`);
  expect(markup).toContain(`aria-label="${details}"`);
  expect(markup).toContain("agent-status-icon-dot is-working");
  expect(markup).toContain('agent-row-status">working</span>');
  expect(markup).toContain('role="treeitem"');
  expect(title(markup)).toBe("claude · Alice");
  expect(renderRow(target)).toContain("tab t1");
});

test("a row shows World's published status, never the runtime's word", () => {
  // A stale host's agent: its cached row still says working; World says unknown.
  const markup = renderRow(pane({ name: "claude", status: "unknown" }), [
    tab("Tab 1"),
  ]);
  expect(markup).toContain("status unknown");
  expect(markup).toContain("agent-status-icon-dot is-unknown");
  expect(markup).not.toContain("working");
});

// #1710 review: the menu keeps the row it opened on; it shows World's
// current status for that agent, never the status it captured.
test("an open agent menu shows World's current status, not the row it opened on", () => {
  const opened = pane({ name: "claude", status: "working" });
  const menuStatus = (stale: boolean, status: Pane["status"]) => {
    const state = { ...storeModule.store.get(), activeConnectionId: "alpha" };
    const selector = spyOn(storeModule, "useStoreSelector").mockImplementation(
      (select) => select(state),
    );
    const runtime = {
      ...worldRuntimeStore.get(),
      connections: [
        {
          connectionId: "alpha",
          stale,
          snapshot: {
            workspaces: [],
            tabs: [],
            panes: [{ ...opened, status }],
          },
        },
      ],
    } as unknown as ReturnType<typeof worldRuntimeStore.get>;
    const published = spyOn(worldRuntimeStore, "get").mockImplementation(
      () => runtime,
    );
    try {
      const markup = renderToStaticMarkup(
        createElement(AgentContextMenu, {
          state: { pane: opened, x: 0, y: 0 },
          onClose() {},
          onFocus() {},
          onExportSession() {},
          onClosePane() {},
        }),
      );
      const document = new parserWindow.DOMParser().parseFromString(
        markup,
        "text/html",
      );
      return document
        .querySelector(".context-menu-header small")
        ?.textContent.split(" · ")[0];
    } finally {
      published.mockRestore();
      selector.mockRestore();
    }
  };
  expect(menuStatus(false, "working")).toBe("working");
  // Its host goes stale while the menu is open: World's cached row still
  // carries working, and the menu reads unknown.
  expect(menuStatus(true, "working")).toBe("unknown");
  // Its agent finishes while the menu is open.
  expect(menuStatus(false, "idle")).toBe("idle");
});

test("standalone Agents rows retain their title, subtitle and details", () => {
  const markup = renderRow(pane({ name: "claude" }), [tab("Alice")], {
    variant: "standalone",
    workspaceLabel: "Workspace",
    showPaneId: true,
  });
  expect(title(markup)).toBe("Workspace · Alice · p1");
  expect(markup).toContain('class="agent-sub muted">claude · Alice</div>');
  expect(markup).toContain('title="w1:p1 · Alice · /projects/Alice"');
  expect(markup).toContain(
    'aria-label="claude pane, tab Alice, status working"',
  );
  expect(markup).toContain('role="button"');
});

test("server summaries use the source tab label instead of a matching local ID", () => {
  const markup = renderRow(pane({ name: "claude" }), [tab("Local tab")], {
    variant: "standalone",
    workspaceLabel: "Remote workspace",
    tabLabel: "Remote tab",
    serverLabel: "Remote server",
  });
  expect(title(markup)).toBe("Remote workspace · Remote tab");
  expect(markup).toContain("Remote server · claude · Alice");
  expect(markup).not.toContain("Local tab");
  expect(
    title(
      renderRow(pane(), [tab("Local tab")], {
        variant: "standalone",
        tabLabel: "",
        workspaceLabel: "Remote workspace",
      }),
    ),
  ).toBe("Remote workspace");
});
