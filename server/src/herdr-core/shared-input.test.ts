import { afterEach, expect, test } from "bun:test";
import type { SharedInputCheck } from "../share/drivers/gate";
import { CoreOperationFence } from "./fence";
import type { FloatShellOwner } from "./float-shell";
import { coreInputRefusal } from "./shared-input";
import { coreWorld, until } from "./testing/core-world";

const REASON = "Dev B is driving this terminal; one driver at a time.";
const worlds: Awaited<ReturnType<typeof coreWorld>>[] = [];
afterEach(async () => {
  for (const world of worlds.splice(0)) await world.dispose();
});

/** A shared container's connection whose check answers `driver.refused`. */
async function sharedCore() {
  const asked: Parameters<SharedInputCheck>[0][] = [];
  const driver: { refused: string | null } = { refused: REASON };
  const world = await coreWorld({
    sharedInput: (input) => {
      asked.push(input);
      return driver.refused;
    },
  });
  worlds.push(world);
  await world.connectShared();
  const address = world.fake.create({
    argv: ["/usr/bin/claude"],
    pid: 52001,
    cwd: "/srv/example",
    foreground: {
      pid: 52001,
      name: "claude",
      argv: ["claude"],
      cwd: "/srv/example",
    },
  });
  const lease = world.lease("share-box");
  await until(() => Boolean(lease.runtime.core.terminal(address)));
  const sent = () =>
    world.fake.calls.filter((call) =>
      ["terminal.send", "terminal.keys"].includes(call.method),
    );
  return { world, address, lease, asked, driver, sent };
}

test("messages, answers and keys reach a shared container only from its driver's World", async () => {
  const { address, lease, asked, driver, sent } = await sharedCore();
  const fence = () => CoreOperationFence.admit(lease, address);
  const cancel = new AbortController().signal;
  const senders = [
    ["message", () => lease.runtime.send(fence(), "Hi", async () => true)],
    [
      "message",
      () =>
        lease.runtime.send(fence(), { text: "Hi", force: false }, { cancel }),
    ],
    [
      "answer",
      () => lease.runtime.send(fence(), { text: "1", force: true }, { cancel }),
    ],
    ["answer", () => lease.runtime.keys(fence(), ["enter"])],
    ["typed", () => lease.runtime.keys(fence(), ["ctrl+c"], true)],
  ] as const;
  for (const [kind, send] of senders) {
    await expect(send()).rejects.toThrow(`agent_not_ready: ${REASON}`);
    expect(asked.at(-1)).toEqual({
      connection_id: "share-box",
      generation: lease.generation,
      terminal: address,
      kind,
      agent: true,
    });
  }
  expect(sent()).toEqual([]);
  driver.refused = null;
  await lease.runtime.send(fence(), "Hi", async () => true);
  expect(sent()).toHaveLength(1);
});

test("a float shell in a shared container takes keys only from its driver's World", async () => {
  const { world, address, lease, driver } = await sharedCore();
  const owner: FloatShellOwner = { send: () => true, buffered: () => 0 };
  const opened = await world.core.floats.open(owner, {
    connectionId: "share-box",
    generation: lease.generation,
    terminal: address,
    size: { cols: 80, rows: 24 },
  });
  const type = () =>
    world.core.floats.input(
      owner,
      opened.stream,
      new TextEncoder().encode("ls\r"),
    );
  expect(type).toThrow(`Not sent: ${REASON}`);
  driver.refused = null;
  type();
  await until(() => world.fake.typed.get(opened.address) === "ls\r");
});

test("only a shared container is checked, and with no check it is refused", () => {
  const refusal = coreInputRefusal({
    shared: (id) => id === "share-box",
    terminal: () => undefined,
  });
  expect(refusal("box", 1, "term-1", "typed")).toBeNull();
  expect(refusal("share-box", 1, "term-1", "typed")).toContain("can't drive");
});
