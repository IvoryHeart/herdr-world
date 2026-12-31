import { expect, test } from "bun:test";
import { publishDeskColumns } from "./deskPublication";
import { deskReviewStop, DESK_IDLE_WINDOW_MS } from "./deskState";

test("publishes the whole routing rule: questions, receipts, reviewed idle stops, pins and expiry", () => {
  const now = 100_000_000;
  const panes = [
    { pane_id: "shell", terminal_id: "shell", tab_id: "shell", status: "idle" },
    {
      pane_id: "blocked",
      status: "blocked",
      desk_receipt: { ended_at: new Date(now - 5000).toISOString() },
    },
    {
      pane_id: "working",
      status: "working",
      desk_receipt: { started_at: new Date(now - 3000).toISOString() },
    },
    {
      pane_id: "recent",
      status: "idle",
      desk_receipt: { ended_at: new Date(now - 2000).toISOString() },
    },
    { pane_id: "reviewed", status: "idle" },
    { pane_id: "quiet", status: "idle" },
    { pane_id: "pinned", status: "idle" },
  ].map((pane) => ({
    terminal_id: pane.pane_id,
    tab_id: pane.pane_id,
    agent: pane.pane_id === "shell" ? undefined : "synthetic",
    workspace_id: "room",
    ...pane,
  }));
  const connection = {
    connection_id: "box",
    label: "Box",
    is_default: true,
    generation: 2,
    stale: false,
    state: "ready",
    snapshot_generation: 2,
    snapshot: { workspaces: [{ workspace_id: "room" }], panes },
  };
  const records = [
    {
      connection_id: "box",
      connection_generation: 2,
      terminal_id: "reviewed",
      agent_session_fingerprint: null,
      reviewed_stop: deskReviewStop("stop", undefined),
      observed_stop_id: "stop",
      stopped_at: 1,
      opened_at: null,
    },
  ];
  const needs = {
    count: 1,
    by_connection: {},
    entries: [
      {
        kind: "ask" as const,
        ask_id: "q",
        at: now - 4000,
        connection_id: "box",
        pane_id: "shell",
      },
    ],
  };
  const pins = { rooms: [], tabs: { "box:pinned": { rank: null } } };
  const rows = publishDeskColumns([connection], records, needs, pins, now);
  const lane = (column: string) =>
    rows.filter((r) => r.column === column).map((r) => r.pane_id);
  expect(lane("needs")).toEqual(["blocked", "shell"]);
  expect(lane("review")).toEqual(["recent", "reviewed"]);
  expect(rows.find((r) => r.pane_id === "reviewed")?.reviewed).toBeTrue();
  expect(lane("working")).toEqual(["working"]);
  expect(lane("quiet")).toEqual(["pinned", "quiet"]);
  expect(rows.find((r) => r.pane_id === "working")?.since).toBe(now - 3000);
  const expired = publishDeskColumns(
    [connection],
    records,
    needs,
    pins,
    now + DESK_IDLE_WINDOW_MS + 1,
  );
  expect(expired.find((r) => r.pane_id === "recent")?.column).toBe("quiet");
  connection.stale = true;
  expect(publishDeskColumns([connection], records, needs, pins, now)).toEqual(
    [],
  );
});
