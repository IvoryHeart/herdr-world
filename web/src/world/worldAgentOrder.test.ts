import { afterEach, expect, spyOn, test } from "bun:test";
import { bridge } from "../api";
import { connectionStorageKey } from "../connectionStorage";
import { store } from "../store";
import { type WorldRuntimeState, worldRuntimeStore } from "./runtimeStore";
import {
  orderAgentsThroughWorld,
  uploadConnectionAgentOrder,
} from "./worldAgentOrder";

const restores: Array<{ mockRestore(): void }> = [];
afterEach(() => {
  for (const each of restores.splice(0)) each.mockRestore();
});

/**
 * World as this browser's replica shows it, publishing `held` as the agent
 * order; each `world.command` is recorded and answered by `answer` (by
 * default stored, and published under the next settings revision).
 */
function world(
  held: string[] | undefined,
  answer?: (command: Record<string, unknown>) => Record<string, unknown>,
) {
  let settings = { ui: held ? { agentOrder: held } : {}, revision: 3 };
  const commands: Record<string, unknown>[] = [];
  const notices: unknown[] = [];
  restores.push(
    spyOn(worldRuntimeStore, "get").mockImplementation(
      () =>
        ({
          status: "ready",
          connections: [],
          uiSettings: settings,
        }) as unknown as WorldRuntimeState,
    ),
    spyOn(bridge, "call").mockImplementation((async (
      method: string,
      params: Record<string, unknown>,
    ) => {
      if (method !== "world.command") throw new Error(method);
      commands.push(params);
      if (answer) return answer(params);
      settings = {
        ui: { agentOrder: params.value as string[] },
        revision: settings.revision + 1,
      };
      return { state: "stored" };
    }) as typeof bridge.call),
    spyOn(store, "notify").mockImplementation((notice) => {
      notices.push(notice);
    }),
  );
  return { commands, notices };
}

const command = (expected: string[] | null, value: string[]) => ({
  id: expect.any(String),
  entity: { kind: "setting", key: "agentOrder" },
  field: "value",
  expected,
  value,
});

test("a Spaces drag asks World for the whole order, keeping other connections'", async () => {
  const { commands, notices } = world(["lab/p9", "studio/p1", "studio/p2"]);
  await orderAgentsThroughWorld("studio", ["p2", "p1"]);
  expect(commands).toEqual([
    command(
      ["lab/p9", "studio/p1", "studio/p2"],
      ["lab/p9", "studio/p2", "studio/p1"],
    ),
  ]);
  expect(notices).toEqual([]);
});

test("an order World refuses is reported and not kept", async () => {
  const { commands, notices } = world(["studio/p1"], () => ({
    state: "failed",
    detail: "The agent order changed since you looked; look again.",
  }));
  await orderAgentsThroughWorld("studio", ["p2", "p1"]);
  expect(notices).toEqual([
    {
      kind: "error",
      message: "The agents were not reordered",
      detail: "The agent order changed since you looked; look again.",
    },
  ]);
  // Nothing pending: the next drag expects World's order again.
  await orderAgentsThroughWorld("studio", ["p1", "p2"]);
  expect(commands.at(-1)).toMatchObject({ expected: ["studio/p1"] });
});

test("a browser's legacy order is uploaded once unless World keeps one, then removed", async () => {
  const key = connectionStorageKey("studio", "agentOrder.v1");
  const saved = new Map([[key, '["w1:p2","gone","w1:p1"]']]);
  const storage = {
    getItem: (name: string) => saved.get(name) ?? null,
    removeItem: (name: string) => void saved.delete(name),
  };
  const live = new Set(["w1:p1", "w1:p2"]);
  // Published in part: "gone" may be a pane World left out, so the order waits.
  const waiting = world(["lab/p9"]);
  await uploadConnectionAgentOrder("studio", live, false, storage);
  expect(waiting.commands).toEqual([]);
  expect(saved.get(key)).toBe('["w1:p2","gone","w1:p1"]');
  restores.splice(0).forEach((each) => each.mockRestore());

  // Published in full: "gone" is gone.
  const { commands } = world(["lab/p9"]);
  await uploadConnectionAgentOrder("studio", live, true, storage);
  // Only panes the connection still has; the other connection's kept.
  expect(commands).toEqual([
    command(["lab/p9"], ["lab/p9", "studio/w1:p2", "studio/w1:p1"]),
  ]);
  expect(saved.has(key)).toBe(false);
  restores.splice(0).forEach((each) => each.mockRestore());

  // World already keeps this connection's order: it wins, nothing is sent.
  saved.set(key, '["w1:p1","w1:p2"]');
  const kept = world(["studio/w1:p2"]);
  await uploadConnectionAgentOrder("studio", live, false, storage);
  expect(kept.commands).toEqual([]);
  expect(saved.has(key)).toBe(false);
  restores.splice(0).forEach((each) => each.mockRestore());

  // An upload World did not store stays for the next load.
  saved.set(key, '["w1:p1"]');
  const refused = world(undefined, () => ({ state: "failed" }));
  await uploadConnectionAgentOrder("studio", live, false, storage);
  expect(refused.commands).toHaveLength(1);
  expect(saved.get(key)).toBe('["w1:p1"]');
});

test("an order stored but not yet published is the one the next drag expects", async () => {
  const { commands } = world(["studio/p1", "studio/p2"], () => ({
    state: "stored",
  }));
  await orderAgentsThroughWorld("studio", ["p2", "p1"]);
  await orderAgentsThroughWorld("studio", ["p1", "p2"]);
  expect(commands).toEqual([
    command(["studio/p1", "studio/p2"], ["studio/p2", "studio/p1"]),
    command(["studio/p2", "studio/p1"], ["studio/p1", "studio/p2"]),
  ]);
});
