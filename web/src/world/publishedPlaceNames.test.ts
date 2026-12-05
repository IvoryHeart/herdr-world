import { terminalPlace } from "./worldTerminalPresentation";
import { taskNotificationBody } from "../store/notifications";
import { expect, test } from "bun:test";
import { tabName } from "../components/TabBar";
import {
  tabName as commandTabName,
  workspaceName as commandRoomName,
} from "../components/CommandCombobox";
import { workspaceDisplayName } from "../workspaceTreeBadges";
import { workspaceTabChips } from "../workspaceTabChips";
import { paneJumpEntries } from "../paneJump";
import { projectBoard } from "./board/boardModel";
import { publishedConnection } from "./testing/publishedNames";
import { readWorldObject } from "./worldObject";
import type { WorldRuntimeConnection } from "./runtimeStore";

const connection: WorldRuntimeConnection = publishedConnection({
  connectionId: "synthetic",
  label: "Synthetic",
  source: "saved-profile",
  isDefault: true,
  state: "ready",
  generation: 1,
  snapshotGeneration: 1,
  stale: false,
  actionable: true,
  snapshot: {
    workspaces: [
      {
        workspace_id: "room",
        number: 1,
        label: "Raw room",
        focused: true,
        pane_count: 1,
        tab_count: 1,
        agent_status: "idle",
      },
    ],
    tabs: [
      {
        tab_id: "desk",
        workspace_id: "room",
        number: 1,
        label: "1",
        focused: true,
        pane_count: 1,
        agent_status: "idle",
      },
    ],
    panes: [
      {
        pane_id: "pane",
        terminal_id: "terminal",
        workspace_id: "room",
        tab_id: "desk",
        focused: true,
        agent_status: "unknown",
        revision: 1,
      },
    ],
    agents: [],
  },
});

test("renamed rooms and tabs agree in Board, Spaces, tab menus and the command box", () => {
  for (const [roomName, deskName] of [
    ["Studio", "Scout"],
    ["Review room", "Reviewer"],
  ]) {
    // Two successive World publications; raw runtime labels deliberately stay old.
    const snapshot = {
      ...connection.snapshot!,
      panes: connection.snapshot!.panes.map((row) => ({
        ...row,
        name: deskName,
      })),
      workspaces: connection.snapshot!.workspaces.map((row) => ({
        ...row,
        name: roomName,
      })),
      tabs: connection.snapshot!.tabs.map((row) => ({
        ...row,
        name: deskName,
      })),
    };
    const board = projectBoard(readWorldObject([{ ...connection, snapshot }]));
    const room = snapshot.workspaces[0]!;
    const desk = snapshot.tabs[0]!;
    const jump = paneJumpEntries({ ...snapshot, recentPaneIds: ["pane"] });
    expect(terminalPlace("synthetic", 1, room, snapshot.panes[0]!)).toEqual({
      nodeId: '["synthetic","pane","pane"]',
      connectionId: "synthetic",
      runtimeGeneration: 1,
      workspaceId: "room",
      tabId: "desk",
      paneId: "pane",
      terminalId: "terminal",
      hostLabel: "synthetic",
      spaceLabel: roomName,
    });
    expect(
      taskNotificationBody(
        snapshot.panes[0]!,
        snapshot.workspaces,
        snapshot.tabs,
      ),
    ).toBe(`${deskName} · workspace ${roomName} · tab ${deskName}`);
    expect([
      board.workspaces[0]!.label,
      workspaceDisplayName(room),
      commandRoomName(room),
      jump[0]!.title,
    ]).toEqual(Array(4).fill(roomName));
    expect([
      board.tabs[0]!.label,
      workspaceTabChips(snapshot.tabs, snapshot.panes).get("room")![0]!.label,
      tabName(desk),
      commandTabName(desk),
      jump[0]!.tabLabel,
    ]).toEqual(Array(5).fill(deskName));
  }
});

test("unnamed rows never restore a raw runtime label or derive a numbered title", () => {
  const room = { ...connection.snapshot!.workspaces[0]!, name: undefined };
  const desk = { ...connection.snapshot!.tabs[0]!, name: undefined };
  expect(commandRoomName(room)).toBe("");
  expect(commandTabName(desk)).toBe("");
  expect(tabName(desk)).toBe("");
  expect(workspaceTabChips([desk], []).get("room")![0]!.label).toBe("");
});
