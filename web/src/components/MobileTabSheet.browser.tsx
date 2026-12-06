import { createRoot } from "react-dom/client";
import { __storeTesting, store } from "../store";
import type { Tab, Workspace } from "../types";
import { MobileTabSheet } from "./MobileTabSheet";
import "../styles/tokens.css";
import "../styles/base.css";
document.documentElement.dataset.layout = "mobile";

const workspace: Workspace = {
  workspace_id: "studio",
  number: 1,
  label: "Old studio label",
  name: "Studio",
  focused: true,
  pane_count: 0,
  tab_count: 1,
  active_tab_id: "one",
  agent_status: "idle",
};
const tab: Tab = {
  tab_id: "one",
  workspace_id: "studio",
  number: 1,
  label: "Old tab label",
  name: "One",
  focused: true,
  pane_count: 0,
  agent_status: "idle",
};
__storeTesting.replaceState({
  ...store.get(),
  activeConnectionId: "alpha",
  serverRuntimeGeneration: 7,
  workspaces: [workspace],
  tabs: [tab],
  panes: [],
});

const events: string[] = [];
const host = document.createElement("main");
document.body.append(host);
createRoot(host).render(
  <MobileTabSheet
    open
    windows={[
      {
        id: "alpha-window",
        tab: { connectionId: "alpha", runtimeGeneration: 7, tabId: "one" },
        label: "One · Alpha",
        active: false,
        minimized: true,
        onSelect: () => events.push("restore:alpha"),
      },
      {
        id: "beta-window",
        tab: { connectionId: "beta", runtimeGeneration: 7, tabId: "one" },
        label: "One · Beta",
        active: false,
        minimized: true,
        onSelect: () => events.push("restore:beta"),
      },
    ]}
    onClose={() => events.push("close")}
    onShowSession={() => events.push("show")}
    onSelectTab={(id) => {
      events.push(`resume:${id}`);
      events.push(`focus:${id}`);
      return Promise.resolve();
    }}
  />,
);

setTimeout(() => {
  const button = document.querySelector<HTMLButtonElement>(
    ".mobile-tab-sheet-focus",
  );
  button?.click();
  setTimeout(() => {
    const rows = [
      ...document.querySelectorAll<HTMLButtonElement>(
        ".mobile-tab-sheet-focus",
      ),
    ];
    const minimized = rows.every((row) =>
      row.textContent?.includes("Minimized"),
    );
    rows[1]?.click();
    void fetch("/result", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        touchRows: rows.every(
          (row) => row.getBoundingClientRect().height >= 44,
        ),
        flatRows: rows.every(
          (row) => getComputedStyle(row).borderTopWidth === "0px",
        ),
        button: Boolean(button),
        events,
        rows: rows.length,
        minimized,
        // Each row's own action, so a failure names what it shows (#1750).
        rowActions: [
          ...document.querySelectorAll(".mobile-tab-sheet-close"),
        ].map((action) => action.getAttribute("aria-label")),
        hasNew: !!document.querySelector(".mobile-tab-sheet-new"),
      }),
    });
  }, 50);
}, 50);
