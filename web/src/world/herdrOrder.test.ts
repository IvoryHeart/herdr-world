import { afterEach, expect, spyOn, test } from "bun:test";
import { bridge } from "../api";
import {
  herdrOrderNeighbor,
  requestTabInsert,
  requestTabReorder,
  requestTabStep,
  requestWorkspaceInsert,
  requestWorkspaceOrder,
  requestWorkspaceStep,
} from "./herdrOrder";
import {
  worldRuntimeStore,
  type WorldRuntimeConnection,
  type WorldRuntimeState,
} from "./runtimeStore";

// Synthetic host, rooms and tabs only: World publishes rooms w1–w3 (by
// Herdr's `number`, not list order) and room w1's desks t1–t3.
const connection = {
  connectionId: "remote",
  generation: 4,
  actionable: true,
  stale: false,
  snapshot: {
    workspaces: [
      { workspace_id: "w2", number: 2 },
      { workspace_id: "w1", number: 1 },
      { workspace_id: "w3", number: 3 },
    ],
    tabs: [
      { workspace_id: "w1", tab_id: "t1", number: 1 },
      { workspace_id: "w1", tab_id: "t2", number: 2 },
      { workspace_id: "w1", tab_id: "t3", number: 3 },
      { workspace_id: "w2", tab_id: "u1", number: 1 },
    ],
    panes: [],
  },
} as unknown as WorldRuntimeConnection;
const owner = { connectionId: "remote", generation: 4 };

const restores: Array<{ mockRestore(): void }> = [];
afterEach(() => {
  for (const each of restores.splice(0)) each.mockRestore();
});

/**
 * World as this browser's replica shows it; every `world.command` is
 * recorded and answered with `answer` (by default: observed as asked).
 */
function world(
  answer: (command: Record<string, unknown>) => Record<string, unknown> = (
    command,
  ) => ({ ...command, state: "observed", observed: command.value }),
) {
  const commands: Record<string, unknown>[] = [];
  restores.push(
    spyOn(worldRuntimeStore, "get").mockReturnValue({
      status: "ready",
      connections: [connection],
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

test("a step's neighbour is the next one in World's order, none at the ends", () => {
  const ids = ["w1", "w2", "w3"];
  expect(herdrOrderNeighbor(ids, "w2", -1)).toBe("w1");
  expect(herdrOrderNeighbor(ids, "w2", 1)).toBe("w3");
  expect(herdrOrderNeighbor(ids, "w1", -1)).toBeNull();
  expect(herdrOrderNeighbor(ids, "w3", 1)).toBeNull();
  expect(herdrOrderNeighbor(ids, "w9", 1)).toBeUndefined();
});

test("a room step is one order command on its own host, with spots following", async () => {
  const commands = world();
  expect(await requestWorkspaceStep(owner, "w3", -1)).toEqual({
    status: "moved",
  });
  expect(commands).toEqual([
    {
      id: expect.any(String),
      entity: { kind: "host", connection_id: "remote", generation: 4 },
      field: "order",
      expected: order(["w1", "w2", "w3"]),
      value: order(["w1", "w3", "w2"]),
      options: { spots_follow: true },
    },
  ]);
  // First already: refused without a command.
  commands.length = 0;
  expect(await requestWorkspaceStep(owner, "w1", -1)).toMatchObject({
    status: "refused",
    reason: "edge",
  });
  // A room World does not show is refused too.
  expect(await requestWorkspaceStep(owner, "w9", 1)).toMatchObject({
    status: "refused",
    reason: "changed",
  });
  expect(commands).toEqual([]);
});

test("Spaces' room drop and Town's building order send whole orders", async () => {
  const commands = world();
  // Before the room at index 0 (Herdr's insert-before).
  expect(await requestWorkspaceInsert(owner, "w3", 0)).toEqual({
    status: "moved",
  });
  // Town's order of a building's rooms leaves the others in their slots.
  expect(await requestWorkspaceOrder(owner, ["w3", "w1"])).toEqual({
    status: "moved",
  });
  // The order World shows already: nothing to send.
  expect(await requestWorkspaceOrder(owner, ["w1", "w3"])).toEqual({
    status: "moved",
  });
  expect(commands.map(({ value, options }) => [value, options])).toEqual([
    [order(["w3", "w1", "w2"]), {}],
    [order(["w3", "w2", "w1"]), {}],
  ]);
});

test("a desk's order changes on the room World shows it in", async () => {
  const commands = world();
  expect(await requestTabReorder(owner, "t1", "t3")).toEqual({
    status: "moved",
  });
  expect(await requestTabInsert(owner, "t3", 0)).toEqual({ status: "moved" });
  expect(await requestTabStep(owner, "t2", 1)).toEqual({ status: "moved" });
  expect(
    commands.map(({ entity, expected, value }) => [entity, expected, value]),
  ).toEqual(
    [
      ["t2", "t3", "t1"],
      ["t3", "t1", "t2"],
      ["t1", "t3", "t2"],
    ].map((ids) => [
      {
        kind: "room",
        connection_id: "remote",
        generation: 4,
        room_id: "w1",
      },
      order(["t1", "t2", "t3"]),
      order(ids),
    ]),
  );
  // Last already, or a desk World does not show: refused without a command.
  commands.length = 0;
  expect(await requestTabStep(owner, "t3", 1)).toMatchObject({
    status: "refused",
    reason: "edge",
  });
  expect(await requestTabStep(owner, "t9", 1)).toMatchObject({
    status: "refused",
    reason: "changed",
  });
  expect(commands).toEqual([]);
});

test("World's refusal reaches the view with its reason", async () => {
  world((command) => ({
    ...command,
    state: "refused",
    detail: "The host's rooms changed since you looked; look again and retry.",
  }));
  expect(await requestWorkspaceStep(owner, "w1", 1)).toEqual({
    status: "refused",
    reason: "world",
    message: "The host's rooms changed since you looked; look again and retry.",
  });
});

test("another generation of the host is not the one World shows", async () => {
  const commands = world();
  expect(
    await requestWorkspaceStep(
      { connectionId: "remote", generation: 5 },
      "w1",
      1,
    ),
  ).toMatchObject({ status: "refused", reason: "changed" });
  expect(commands).toEqual([]);
});
