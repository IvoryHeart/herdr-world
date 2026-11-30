import { describe, expect, test } from "bun:test";
import type { Workspace } from "./types";
import { isWorkspacePinned } from "./workspacePins";

function workspace(workspaceId: string): Workspace {
  return {
    workspace_id: workspaceId,
    number: 1,
    label: workspaceId,
    focused: false,
    pane_count: 1,
    tab_count: 1,
    agent_status: "unknown",
  };
}

describe("room pins", () => {
  test("a room is pinned exactly when World publishes its room ID", () => {
    const pinned = new Set(["w2"]);
    expect(isWorkspacePinned(pinned, workspace("w2"))).toBe(true);
    expect(isWorkspacePinned(pinned, workspace("w1"))).toBe(false);
    expect(isWorkspacePinned(new Set(), workspace("w2"))).toBe(false);
  });
});
