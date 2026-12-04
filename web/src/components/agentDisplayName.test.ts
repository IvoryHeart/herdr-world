import { expect, test } from "bun:test";
import type { Pane, Tab, Workspace } from "../types";
import type { PublishedHost } from "../world/publishedRows";
import { publishedTabName } from "../world/publishedRows";
import { inspectorAgentContext } from "./agentDisplayName";

const room: Workspace = {
  workspace_id: "w1",
  number: 1,
  // The runtime's own label; World published another name for the room.
  label: "w1",
  label_derived_from: "folder",
  name: "Storefront",
  focused: true,
  pane_count: 1,
  tab_count: 1,
  agent_status: "working",
};
const pane: Pane = {
  pane_id: "w1:p1",
  terminal_id: "terminal-1",
  workspace_id: "w1",
  tab_id: "w1:t1",
  focused: true,
  agent: "claude",
  // The runtime's raw word; World published `working`.
  agent_status: "busy",
  status: "working",
  revision: 1,
};
const host = (stale: boolean): PublishedHost => ({
  connectionId: "core",
  stale,
  snapshot: { workspaces: [room], tabs: [], panes: [pane] },
});

test("the Inspector shows World's room name and status, unknown on a stale host as Town does", () => {
  expect(inspectorAgentContext(pane, host(false), "otter")).toMatchObject({
    label: "otter",
    locationLabel: "Storefront",
    statusTone: "working",
    stateLabel: "working",
  });
  expect(inspectorAgentContext(pane, host(true), "otter")).toMatchObject({
    locationLabel: "Storefront",
    statusTone: "unknown",
    stateLabel: "unknown",
  });
  // A row without a published status reads World's row for its terminal.
  const raw: Pane = { ...pane, status: undefined };
  expect(inspectorAgentContext(raw, host(false), "otter")?.statusTone).toBe(
    "working",
  );
  // No host World publishes: no room name and no status.
  expect(inspectorAgentContext(raw, undefined, undefined)).toMatchObject({
    label: "Agent",
    locationLabel: "Workspace",
    statusTone: "unknown",
  });
});

test("the pane map's tab prefix is World's published tab name, none when it gives none", () => {
  const tabs: Pick<Tab, "tab_id" | "name">[] = [
    { tab_id: "w1:t1", name: "Review round" },
    { tab_id: "w1:t2" },
  ];
  expect(publishedTabName(tabs, "w1:t1")).toBe("Review round");
  expect(publishedTabName(tabs, "w1:t2")).toBeUndefined();
});
