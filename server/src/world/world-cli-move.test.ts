import { expect, test } from "bun:test";
import { WorldCommandRefused } from "./commands";
import { moveDesk } from "./world-cli-move";
import type { WorldCliDeps } from "./world-cli";
import type { WorldSnapshotResult } from "./snapshot";

function fixture(runtime?: "herdr-core") {
  const writes: unknown[] = [];
  const snapshot = {
    revision: 8,
    connections: [
      {
        connection_id: "box",
        generation: 3,
        snapshot_generation: 3,
        state: "ready",
        stale: false,
        actionable: true,
        runtime,
        snapshot: {
          workspaces: [
            { workspace_id: "garden", name: "garden" },
            { workspace_id: "recipes", name: "recipes" },
          ],
          panes: [
            {
              pane_id: "p1",
              terminal_id: "t1",
              tab_id: "desk",
              workspace_id: "garden",
              name: "Builder",
              agent: "synthetic",
            },
          ],
        },
      },
    ],
  } as unknown as WorldSnapshotResult;
  const deps = {
    snapshot: async () => snapshot,
    appearance: async (request: unknown) => {
      writes.push(request);
      return {
        command: {
          state: "sent",
          result: {
            status: "moved",
            workspace_id: "recipes",
            tab_id: "new-desk",
            panes: [{ previous: "p1", current: "new-pane" }],
          },
        },
      };
    },
  } as unknown as WorldCliDeps;
  return { snapshot, deps, writes };
}
for (const runtime of [undefined, "herdr-core"] as const) {
  test(`moves agent and plain-terminal desks through placement (${runtime ?? "TUI"})`, async () => {
    const f = fixture(runtime);
    const moved = await moveDesk(
      f.deps,
      "agent",
      { target: "Builder", destination: "recipes", allow_close_room: true },
      { label: "test", verified: false },
    );
    expect(moved.address).toMatchObject({
      connection_id: "box",
      connection_generation: 3,
      tab_id: "new-desk",
    });
    expect(f.writes[0]).toEqual({
      entity: {
        kind: "tab",
        connection_id: "box",
        generation: 3,
        tab_id: "desk",
      },
      field: "placement",
      expected: "garden",
      value: "recipes",
      options: { allow_close_room: true },
    });
    delete f.snapshot.connections[0]!.snapshot!.panes[0]!.agent;
    await moveDesk(
      f.deps,
      "pane",
      { target: "box#3/pane:p1", destination: "box#3/room:recipes" },
      { label: "test", verified: false },
    );
    expect(f.writes).toHaveLength(2);
  });
}
test("refuses changed generation, changed source, stale host, ambiguity and foreign destinations without dispatch", async () => {
  const f = fixture();
  const actor = { label: "test", verified: false };
  await expect(
    moveDesk(
      f.deps,
      "agent",
      { target: "box#2/pane:p1", destination: "recipes" },
      actor,
    ),
  ).rejects.toThrow("reconnected");
  await expect(
    moveDesk(
      f.deps,
      "agent",
      { target: "p1", destination: "recipes", expected_room: "old" },
      actor,
    ),
  ).rejects.toThrow("changed rooms");
  f.snapshot.connections.push({
    ...f.snapshot.connections[0]!,
    connection_id: "other",
  });
  await expect(
    moveDesk(f.deps, "agent", { target: "p1", destination: "recipes" }, actor),
  ).rejects.toThrow("Ambiguous");
  await expect(
    moveDesk(
      f.deps,
      "agent",
      { target: "box#3/pane:p1", destination: "other#3/room:recipes" },
      actor,
    ),
  ).rejects.toThrow("own computer and runtime");
  f.snapshot.connections[0]!.stale = true;
  await expect(
    moveDesk(
      f.deps,
      "agent",
      { target: "box#3/pane:p1", destination: "recipes" },
      actor,
    ),
  ).rejects.toThrow("offline or stale");
  expect(f.writes).toHaveLength(0);
});
test("a room's last desk is refused with the flag that confirms it, whichever runtime says so", async () => {
  // The TUI's own words (desk-move.ts), then herdr-core's (town-move.ts). The
  // Herdr app's view asks "Close the room?" when it reads the flag.
  for (const [message, told] of [
    [
      "This is the room's last desk; moving it closes the room.",
      "This is the room's last desk; moving it closes the room. Use --allow-close-room to confirm.",
    ],
    [
      "Moving the last desk closes its room; use --allow-close-room to confirm.",
      "Moving the last desk closes its room; use --allow-close-room to confirm.",
    ],
  ] as const) {
    const result = { status: "refused", reason: "room_would_close", message };
    for (const appearance of [
      async () => {
        throw new WorldCommandRefused(message, result);
      },
      async () => ({
        command: { state: "refused", detail: message, result },
      }),
    ]) {
      const f = fixture();
      f.deps.appearance = appearance as never;
      await expect(
        moveDesk(
          f.deps,
          "agent",
          { target: "p1", destination: "recipes" },
          { label: "test", verified: false },
        ),
      ).rejects.toMatchObject({ code: "refused", message: told, result });
    }
  }
});

test("unknown native outcomes are explicit and dispatch is never replayed", async () => {
  const f = fixture();
  let sends = 0;
  f.deps.appearance = async () => {
    sends++;
    return {
      command: { state: "uncertain", detail: "reply lost" } as never,
      change: undefined,
    };
  };
  expect(
    await moveDesk(
      f.deps,
      "agent",
      { target: "p1", destination: "recipes" },
      { label: "test", verified: false },
    ),
  ).toMatchObject({ status: "unknown" });
  expect(sends).toBe(1);
});

test("me requires current caller proof and cannot select a replacement after reconnect", async () => {
  const f = fixture();
  await expect(
    moveDesk(
      f.deps,
      "pane",
      { target: "me", destination: "recipes" },
      { label: "test", verified: false },
    ),
  ).rejects.toThrow("verified");
  await expect(
    moveDesk(
      f.deps,
      "pane",
      { target: "me", destination: "recipes" },
      {
        label: "test",
        verified: true,
        connection_id: "box",
        connection_generation: 2,
        pane_id: "p1",
        terminal_id: "t1",
      },
    ),
  ).rejects.toThrow();
  expect(f.writes).toHaveLength(0);
});
