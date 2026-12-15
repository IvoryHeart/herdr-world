import { expect, test } from "bun:test";
import { pendingKey, readPendingShareTasks } from "./shareTaskPending";
import { shareTaskCommandsOver } from "./shareTaskCommands";
import { other, published, task } from "./shareTask.fixture";
import type { WorldShareTasks } from "../../../../shared/shareTasks";

const target = { connection_id: "box", generation: 4 };
const row = {
  id: "t-aaaa1111",
  title: "Task",
  owner: "Dev A",
  mine: true,
  offeredTo: null,
  offeredToMe: false,
  helpers: [],
  helping: false,
  running: null,
  branch: "share/t-aaaa1111",
  revision: 3,
  creating: false,
};

/** A replica stand-in: the published value changes when a test says World published. */
function replica() {
  let shareTasks: WorldShareTasks | undefined = published([]);
  const listeners = new Set<() => void>();
  return {
    get: () => ({ shareTasks }),
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    publish: (next: WorldShareTasks) => {
      shareTasks = next;
      for (const listener of [...listeners]) listener();
    },
  };
}

function recorder(reply: unknown) {
  const calls: Record<string, unknown>[] = [];
  const source = replica();
  const commands = shareTaskCommandsOver(async (method, params) => {
    expect(method).toBe("world.command");
    calls.push(params);
    if (reply instanceof Error) throw reply;
    return reply;
  }, source);
  return { commands, calls, source };
}

test("an offer names the container, generation and task, the revision shown and the person", async () => {
  const { commands, calls, source } = recorder({ id: "x", state: "stored" });
  expect(await commands.offer(target, row, other)).toBeNull();
  source.publish(published([]));
  expect(calls).toHaveLength(1);
  expect(calls[0]).toMatchObject({
    entity: { kind: "share_task", ...target, task_id: "t-aaaa1111" },
    field: "offer",
    expected: "3",
    value: other,
  });
});

test("create names the list, carries the task and no revision", async () => {
  const { commands, calls, source } = recorder({
    state: "stored",
    task_id: "t-new00000",
  });
  await commands.create(target, { title: "T", body: "", repository: "app" });
  source.publish(published([]));
  expect(calls[0]).toMatchObject({
    entity: { kind: "share_tasks", ...target },
    field: "create",
    expected: "",
    value: { title: "T", body: "", repository: "app" },
  });
});

test("a change with no value sends an empty one", async () => {
  const { commands, calls, source } = recorder({ state: "stored" });
  await commands.change(target, row, "help");
  source.publish(published([]));
  expect(calls[0]).toMatchObject({ field: "help", expected: "3", value: "" });
});

test("a refusal answers with the service's sentence and leaves nothing pending", async () => {
  const { commands } = recorder({
    state: "refused",
    detail: "This task changed since you looked; look again.",
  });
  expect(await commands.change(target, row, "remove")).toBe(
    "This task changed since you looked; look again.",
  );
  expect(readPendingShareTasks().size).toBe(0);
});

test("a failed call answers with its message and a malformed reply is not understood; neither stays pending", async () => {
  expect(
    await recorder(new Error("World is not reachable.")).commands.change(
      target,
      row,
      "help",
    ),
  ).toBe("World is not reachable.");
  expect(
    await recorder({ state: "maybe" }).commands.change(target, row, "help"),
  ).toContain("not understood");
  expect(readPendingShareTasks().size).toBe(0);
});

test("a stored change stays pending, in words, until World publishes it", async () => {
  const { commands, source } = recorder({ state: "stored" });
  expect(await commands.change(target, row, "help")).toBeNull();
  expect(readPendingShareTasks().get(pendingKey("box", row.id))).toBe(
    "Joining…",
  );
  source.publish(published([task("t-aaaa1111", { helpers: [other] })]));
  expect(readPendingShareTasks().size).toBe(0);
});

test("a publication that arrived before the reply clears it at once", async () => {
  const source = replica();
  const commands = shareTaskCommandsOver(async () => {
    source.publish(published([task("t-aaaa1111", { helpers: [other] })]));
    return { state: "stored" };
  }, source);
  expect(await commands.change(target, row, "help")).toBeNull();
  expect(readPendingShareTasks().size).toBe(0);
});
