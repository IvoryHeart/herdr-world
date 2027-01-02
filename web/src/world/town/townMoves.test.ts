import { afterEach, expect, spyOn, test } from "bun:test";
import { bridge } from "../../api";
import type { OfficeDesk, OfficeRoom } from "../herdrOfficeProjection";
import {
  worldRuntimeStore,
  type WorldRuntimeConnection,
  type WorldRuntimeState,
} from "../runtimeStore";
import {
  requestBuildingRoomOrder,
  requestDeskReorder,
  requestRoomOrder,
  townMoveNotice,
  townMoveResult,
} from "./townMoves";

const pane = (tab: string, n: number) => ({
  terminal_id: `term-${n}`,
  pane_id: `p${n}`,
  tab_id: tab,
});

test("a move confirmed back reads as not moved and springs home", () => {
  const outcome = {
    status: "failed" as const,
    message: "Moving the desk failed: rejected The desk was moved back.",
    rolled_back: true,
    topology: [pane("t1", 1), pane("t1", 2)],
  };
  expect(townMoveResult(outcome)).toBe("returned");
  expect(townMoveNotice("Desk", outcome, "t1")).toStartWith("Desk not moved:");
});

test("a partial move says how many panes left, never that nothing moved", () => {
  const outcome = {
    status: "failed" as const,
    message: "Some panes could not be moved back.",
    rolled_back: false,
    topology_known: true,
    topology: [pane("t1", 1), pane("t9", 2), pane("t9", 3)],
  };
  expect(townMoveResult(outcome)).toBe("uncertain");
  const notice = townMoveNotice("Desk", outcome, "t1");
  expect(notice).toContain("only partly moved: 2 of 3 panes");
  expect(notice).not.toContain("not moved");
});

test("unknown pane locations ask the user to check both rooms", () => {
  const outcome = {
    status: "failed" as const,
    message: "Where its panes are now could not be read.",
    rolled_back: false,
    topology_known: false,
    topology: [],
  };
  expect(townMoveResult(outcome)).toBe("uncertain");
  const notice = townMoveNotice("Desk", outcome, "t1", "Target");
  expect(notice).toStartWith("Unknown where Desk is now:");
  expect(notice).toContain("Check both rooms");
});

// Town's order verbs send World `order` commands (world-one-object 9.2):
// the order rules are shared/worldOrder.test.ts's, the service's checks and
// Herdr moves server/src/service/world-order.test.ts's.

const restores: Array<{ mockRestore(): void }> = [];
afterEach(() => {
  for (const each of restores.splice(0)) each.mockRestore();
});

/** Synthetic hosts as World publishes them: rooms and room w1's desks. */
const host = (connectionId: string, generation: number, rooms: string[]) =>
  ({
    connectionId,
    generation,
    actionable: true,
    stale: false,
    snapshot: {
      workspaces: rooms.map((workspace_id, index) => ({
        workspace_id,
        number: index + 1,
      })),
      tabs: ["t1", "t2", "t3"].map((tab_id, index) => ({
        tab_id,
        workspace_id: rooms[0],
        number: index + 1,
      })),
      panes: [],
    },
  }) as unknown as WorldRuntimeConnection;

/**
 * World with these hosts; every `world.command` is recorded and answered by
 * `answer` (by default: observed as asked).
 */
function world(
  hosts: WorldRuntimeConnection[],
  answer: (command: Record<string, unknown>) => Promise<unknown> = async (
    command,
  ) => ({ ...command, state: "observed", observed: command.value }),
) {
  const commands: Record<string, unknown>[] = [];
  restores.push(
    spyOn(worldRuntimeStore, "get").mockReturnValue({
      status: "ready",
      connections: hosts,
    } as unknown as WorldRuntimeState),
    spyOn(bridge, "call").mockImplementation((async (
      method: string,
      params: Record<string, unknown>,
    ) => {
      if (method !== "world.command") throw new Error(method);
      commands.push(params);
      return answer(params);
    }) as typeof bridge.call),
  );
  return commands;
}

const order = (ids: string[]) => JSON.stringify(ids);

const desk = (tab: string, roomKey = "room", connectionId = "local") =>
  ({
    key: tab,
    roomKey,
    tabRef: { connectionId, generation: 3, nativeId: tab },
  }) as unknown as OfficeDesk;

test("a desk dropped on another takes its slot through one room order command", async () => {
  const commands = world([host("local", 3, ["w1"])]);
  expect(await requestDeskReorder(desk("t1"), desk("t3"))).toEqual({
    status: "moved",
  });
  // Sent last: after every desk, hidden ones included.
  expect(await requestDeskReorder(desk("t2"), null)).toEqual({
    status: "moved",
  });
  expect(commands).toEqual(
    [
      ["t2", "t3", "t1"],
      ["t1", "t3", "t2"],
    ].map((ids) => ({
      id: expect.any(String),
      entity: {
        kind: "room",
        connection_id: "local",
        generation: 3,
        room_id: "w1",
      },
      field: "order",
      expected: order(["t1", "t2", "t3"]),
      value: order(ids),
      options: {},
    })),
  );
  // Another room's or host's desk: refused before any command.
  commands.length = 0;
  expect(
    await requestDeskReorder(desk("t1"), desk("t2", "other")),
  ).toMatchObject({ status: "refused", reason: "other_room" });
  expect(
    await requestDeskReorder(desk("t1"), desk("t2", "room", "remote")),
  ).toMatchObject({ status: "refused", reason: "other_room" });
  expect(commands).toEqual([]);
});

test("World's refusal of an old Herdr host reaches Town in plain words", async () => {
  const message =
    "This host's Herdr cannot reorder tabs. Herdr 0.7.2 or later can.";
  world([host("local", 3, ["w1"])], async (command) => ({
    ...command,
    state: "refused",
    detail: message,
  }));
  expect(await requestDeskReorder(desk("t1"), desk("t2"))).toEqual({
    status: "refused",
    reason: "world",
    message,
  });
});

const room = (workspace: string, connectionId = "local", generation = 3) =>
  ({
    key: `room:${workspace}`,
    displayLabel: workspace,
    workspaceRef: { connectionId, generation, nativeId: workspace },
  }) as unknown as OfficeRoom;

test("a building's rooms are put in reading order through one host order command", async () => {
  const commands = world([host("local", 3, ["w1", "w2", "w3", "w4"])]);
  expect(
    await requestRoomOrder([room("w4"), room("w1"), room("w2"), room("w3")]),
  ).toEqual({ status: "moved" });
  expect(commands).toEqual([
    {
      id: expect.any(String),
      entity: { kind: "host", connection_id: "local", generation: 3 },
      field: "order",
      expected: order(["w1", "w2", "w3", "w4"]),
      value: order(["w4", "w1", "w2", "w3"]),
      options: {},
    },
  ]);
  // A room World does not show is refused, with nothing sent.
  commands.length = 0;
  expect(await requestRoomOrder([room("w9"), room("w2")])).toMatchObject({
    status: "refused",
    reason: "changed",
  });
  // Another host's building: refused before any command.
  expect(
    await requestRoomOrder([room("w1"), room("w2", "remote")]),
  ).toMatchObject({ status: "refused", reason: "other_host" });
  expect(commands).toEqual([]);
});

test("a building of two runtimes orders only the TUI's rooms, each on its own connection", async () => {
  // The machine's building: Herdr TUI rooms and herdr-core rooms side by
  // side, plus a second TUI World refuses to order.
  const commands = world(
    [host("local", 3, ["w1", "w2"]), host("broken", 3, ["x1", "x2"])],
    async (command) =>
      (command.entity as { connection_id: string }).connection_id === "broken"
        ? { ...command, state: "refused", detail: "The host reconnected." }
        : { ...command, state: "observed", observed: command.value },
  );
  const ordersRooms = (each: OfficeRoom) =>
    each.workspaceRef.connectionId !== "core";
  expect(
    await requestBuildingRoomOrder(
      [room("w2"), room("c1", "core", 7), room("w1"), room("c2", "core", 7)],
      ordersRooms,
    ),
  ).toEqual({ status: "moved" });
  // herdr-core is never sent a room order.
  expect(commands.map(({ entity, value }) => [entity, value])).toEqual([
    [
      { kind: "host", connection_id: "local", generation: 3 },
      order(["w2", "w1"]),
    ],
  ]);
  // One TUI's refusal is the outcome, once every TUI's order has finished.
  commands.length = 0;
  expect(
    await requestBuildingRoomOrder(
      [room("x2", "broken"), room("x1", "broken"), room("w2"), room("w1")],
      ordersRooms,
    ),
  ).toEqual({
    status: "refused",
    reason: "world",
    message: "The host reconnected.",
  });
  expect(
    commands.map(
      ({ entity }) => (entity as { connection_id: string }).connection_id,
    ),
  ).toEqual(["broken", "local"]);
});
