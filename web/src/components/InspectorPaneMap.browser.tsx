import { clock as fixtureTime } from "../world/testing/installTestClock";
import { useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { __storeTesting, store } from "../store";
import type { Pane, Workspace } from "../types";
import { InspectorPaneMap } from "./InspectorPaneMap";
import { WorkspaceInspectorAgentIdentity } from "./WorkspaceInspectorAgentIdentity";
import { createInspectorTerminalFocuser } from "../world/inspectorTerminalFocus";
import {
  worldInspectorWindowId,
  type WorldInspectorConversation,
} from "../world/worldTerminalPresentation";
import "../styles/tokens.css";
import "../styles/base.css";
// As the built app loads them: the window's sheets after the map's own (#1845).
import "./WorkspaceInspectorFrame.css";
import "./WorkspaceInspectorHost.css";
import "../world/windows/windows.css";
import "../world/windows/WorldLayout.css";

const failures: string[] = [];
const check = (ok: boolean, message: string) => {
  if (!ok) failures.push(message);
};
const advance = () => fixtureTime.advance(20);
const workspace: Workspace = {
  workspace_id: "w1",
  number: 1,
  label: "Project",
  focused: true,
  pane_count: 4,
  tab_count: 2,
  agent_status: "idle",
  active_tab_id: "w1:t1",
};
// A review round: the author on the left, two reviewers stacked on the right.
const agents = [
  ["w1:p1", "author", "working"],
  ["w1:p2", "reviewer-a", "blocked"],
  ["w1:p3", "reviewer-b", "done"],
] as const;
const panes: Pane[] = [
  ...agents.map(([pane_id, agent_name, agent_status], index) => ({
    pane_id,
    terminal_id: `terminal-${index + 1}`,
    workspace_id: "w1",
    tab_id: "w1:t1",
    cwd: "/repo",
    focused: index === 0,
    agent: "claude",
    agent_name,
    // As World publishes it (shared/worldNames.ts).
    name: agent_name,
    agent_status,
    // World's status for it (shared/agentStatus.ts), which the map shows.
    status: agent_status,
    revision: 1,
  })),
  {
    pane_id: "w1:p4",
    terminal_id: "terminal-4",
    workspace_id: "w1",
    tab_id: "w1:t2",
    cwd: "/repo",
    focused: true,
    agent: "codex",
    name: "codex",
    agent_status: "idle",
    status: "idle" as const,
    revision: 1,
  },
];
__storeTesting.replaceState({
  ...store.get(),
  status: "connected",
  catalogueReady: true,
  activeConnectionId: "local",
  connectionGeneration: 1,
  serverRuntimeGeneration: 1,
  lastRefresh: 1,
  selectedPaneId: "w1:p1",
  workspaces: [workspace],
  tabs: ["w1:t1", "w1:t2"].map((tab_id, index) => ({
    tab_id,
    workspace_id: "w1",
    number: index + 1,
    label: index ? "Solo" : "Review round",
    focused: index === 0,
    pane_count: index ? 1 : 3,
    agent_status: "idle",
  })),
  panes,
  // As Herdr reports a tab no client shows: 10×1 cells, one pane 0 tall.
  layout: {
    workspace_id: "w1",
    tab_id: "w1:t1",
    zoomed: false,
    area: rect(0, 0, 10, 1),
    focused_pane_id: "w1:p1",
    splits: [
      {
        id: "split_0_root",
        direction: "right",
        rect: rect(0, 0, 10, 1),
        ratio: 0.5,
      },
      {
        id: "split_1_1",
        direction: "down",
        rect: rect(5, 0, 5, 1),
        ratio: 0.5,
      },
    ],
    panes: [
      { pane_id: "w1:p1", focused: true, rect: rect(0, 0, 5, 1) },
      { pane_id: "w1:p2", focused: false, rect: rect(5, 0, 5, 1) },
      { pane_id: "w1:p3", focused: false, rect: rect(5, 1, 5, 0) },
    ],
  },
});

function rect(x: number, y: number, width: number, height: number) {
  return { x, y, width, height };
}

const selections: string[] = [];
function Fixture({ tabId }: { tabId: string }) {
  const [selected, setSelected] = useState(
    tabId === "w1:t1" ? "w1:p1" : "w1:p4",
  );
  return (
    <InspectorPaneMap
      connectionId="local"
      workspaceId="w1"
      tabId={tabId}
      tabLabel="Review round"
      tabPanes={panes.filter((pane) => pane.tab_id === tabId)}
      selectedPaneId={selected}
      onSelect={(paneId) => {
        selections.push(paneId);
        setSelected(paneId);
      }}
    />
  );
}

/**
 * The glyph is first in a two-pane window's title, beside the avatar and
 * never under it, in every skin, with or without the colour button, at phone
 * and desktop widths (#1845).
 */
async function titleLayout() {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const portrait =
    "data:image/svg+xml," +
    encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="44"><rect width="32" height="44" fill="#4a7"/></svg>',
    );
  for (const skin of ["", "is-town-skin"])
    for (const width of [390, 518])
      for (const settings of [false, true]) {
        const where = `${skin || "plain"} ${width}px${settings ? " with colour" : ""}`;
        flushSync(() =>
          root.render(
            <div className={`world-managed-window ${skin}`} style={{ width }}>
              <aside className="workspace-inspector">
                <header className="workspace-inspector-head">
                  <WorkspaceInspectorAgentIdentity
                    context={{
                      kind: "agent",
                      label: "author",
                      agent: "claude",
                      stateLabel: "Working",
                      statusTone: "working",
                      locationLabel: "Project / Review round",
                      ...(skin ? { portrait } : {}),
                    }}
                    terminalColor={
                      settings
                        ? {
                            palette: [{ id: "teal", hex: "#2a9d8f" }],
                            current: { id: "teal", custom: false },
                            onColor() {},
                          }
                        : undefined
                    }
                    paneMap={
                      <InspectorPaneMap
                        connectionId="local"
                        workspaceId="w1"
                        tabId="w1:t1"
                        tabLabel="Review round"
                        tabPanes={panes.filter(
                          (pane) => pane.tab_id === "w1:t1",
                        )}
                        selectedPaneId="w1:p1"
                        onSelect={() => {}}
                      />
                    }
                    location={
                      <span className="workspace-inspector-where">
                        Project / Review round
                      </span>
                    }
                  />
                </header>
              </aside>
            </div>,
          ),
        );
        await advance();
        const glyph = host.querySelector<HTMLElement>(
          ".inspector-pane-map-glyph",
        );
        const avatar = host.querySelector<HTMLElement>(
          ".workspace-inspector-agent-avatar",
        );
        const name = host.querySelector<HTMLElement>(
          ".workspace-inspector-agent-identity > .workspace-inspector-checkout",
        );
        if (!glyph || !avatar || !name) {
          check(false, `${where}: title lost its glyph, avatar or name`);
          continue;
        }
        const g = glyph.getBoundingClientRect();
        const a = avatar.getBoundingClientRect();
        const n = name.getBoundingClientRect();
        check(
          g.width > 0 && g.right <= a.left && a.right <= n.left,
          `${where}: glyph ${Math.round(g.left)}–${Math.round(g.right)} is not before avatar ${Math.round(a.left)}–${Math.round(a.right)} and name at ${Math.round(n.left)}`,
        );
        const top = document.elementFromPoint(
          g.left + g.width / 2,
          g.top + g.height / 2,
        );
        check(
          !!top && glyph.contains(top),
          `${where}: ${top?.getAttribute("class") || top?.tagName || "nothing"} covers the glyph`,
        );
      }
  root.unmount();
  host.remove();
}

async function run() {
  await titleLayout();
  const multi = document.createElement("header");
  const single = document.createElement("header");
  document.body.append(multi, single);
  flushSync(() => {
    createRoot(multi).render(<Fixture tabId="w1:t1" />);
    createRoot(single).render(<Fixture tabId="w1:t2" />);
  });
  await advance();

  check(single.childElementCount === 0, "a single-pane tab shows a glyph");
  const glyph = multi.querySelector<HTMLButtonElement>(
    ".inspector-pane-map-glyph",
  );
  check(!!glyph, "a multi-pane tab shows no glyph");
  if (!glyph) return;
  const cells = [...glyph.querySelectorAll<HTMLElement>("i")];
  check(cells.length === 3, `glyph draws ${cells.length} panes, not 3`);
  check(
    cells[0]?.style.height === "100%" &&
      cells[0]?.style.width === "50%" &&
      cells[2]?.style.top === "50%" &&
      cells[2]?.style.left === "50%",
    "glyph does not draw Herdr's real split",
  );
  check(
    cells[0]?.classList.contains("is-selected") === true &&
      cells[1]?.dataset.tone === "blocked",
    "glyph does not light the shown pane and the one that needs you",
  );
  check(
    glyph.getAttribute("aria-label") === "Panes in this tab: 3, showing author",
    `glyph label: ${glyph.getAttribute("aria-label")}`,
  );

  // A terminal handoff queued before keyboard opening must not take focus
  // from the map when its animation frame finally runs.
  const terminalHost = document.createElement("div");
  const terminalCell = document.createElement("div");
  terminalCell.className = "pane-layout-cell";
  terminalCell.dataset.paneId = "w1:p1";
  const terminalInput = document.createElement("textarea");
  terminalInput.className = "xterm-helper-textarea";
  terminalCell.append(terminalInput);
  terminalHost.append(terminalCell);
  document.body.append(terminalHost);
  const conversation = {
    nodeId: "first-agent",
    connectionId: "local",
    runtimeGeneration: 1,
    workspaceId: "w1",
    tabId: "w1:t1",
    paneId: "w1:p1",
    terminalId: "terminal-1",
    view: "terminal",
  } as WorldInspectorConversation;
  const windowId = worldInspectorWindowId(conversation);
  const focusTerminal = createInspectorTerminalFocuser(
    { current: 0 },
    { current: [conversation] },
    { current: { [windowId]: terminalHost } },
  );
  const pendingFocus: FrameRequestCallback[] = [];
  const frame = window.requestAnimationFrame;
  window.requestAnimationFrame = (callback) => {
    pendingFocus.push(callback);
    return pendingFocus.length;
  };
  try {
    focusTerminal(windowId);
  } finally {
    window.requestAnimationFrame = frame;
  }
  check(pendingFocus.length === 1, "terminal handoff did not queue its frame");
  glyph.focus();
  glyph.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
  );
  glyph.click();
  await advance();
  const map = () =>
    document.querySelector<HTMLElement>('[aria-label="Panes in this tab"]');
  check(!!map(), "one tap does not open the map");
  pendingFocus.shift()?.(performance.now());
  await advance();
  check(!!map(), "queued terminal focus closed the keyboard-opened pane map");
  check(
    document.activeElement !== terminalInput,
    "queued terminal handoff stole focus from the open pane map",
  );
  const buttons = [
    ...(map()?.querySelectorAll<HTMLButtonElement>(
      ".inspector-pane-map-cell",
    ) ?? []),
  ];
  check(
    buttons.map((button) => button.getAttribute("aria-label")).join("|") ===
      "author, working|reviewer-a, blocked|reviewer-b, done",
    `map cells: ${buttons.map((button) => button.getAttribute("aria-label"))}`,
  );
  check(
    buttons[0]?.getAttribute("aria-pressed") === "true" &&
      buttons[2]?.getAttribute("aria-pressed") === "false",
    "map does not mark the shown pane",
  );
  const bounds = buttons.map((button) => button.getBoundingClientRect());
  check(
    bounds.length === 3 &&
      bounds[1]!.left >= bounds[0]!.right - 1 &&
      bounds[2]!.top >= bounds[1]!.bottom - 1 &&
      Math.abs(bounds[1]!.left - bounds[2]!.left) < 1,
    "map cells are not laid out as the split",
  );

  buttons[2]?.click();
  await advance();
  check(
    selections.join(",") === "w1:p3",
    `tapping a pane selected ${selections.join(",") || "nothing"}`,
  );
  check(!map(), "the map stays open after switching");
  check(
    glyph.querySelectorAll("i")[2]?.classList.contains("is-selected") === true,
    "glyph does not follow the new selection",
  );

  glyph.click();
  await advance();
  map()
    ?.querySelector<HTMLButtonElement>('[data-map-pane-id="w1:p3"]')
    ?.click();
  await advance();
  check(
    selections.length === 1 && !map(),
    "tapping the shown pane switched again or left the map open",
  );

  glyph.click();
  await advance();
  document.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
  );
  await advance();
  check(!map(), "Escape does not close the map");
  focusTerminal(windowId);
  await advance();
  check(
    document.activeElement === terminalInput,
    "terminal handoff did not resume after the pane map closed",
  );
  terminalHost.remove();
}

void run()
  .catch((error) => failures.push(String(error)))
  .finally(() =>
    fetch("/result", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(failures),
    }),
  );
