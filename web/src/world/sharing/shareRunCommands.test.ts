import { expect, test } from "bun:test";
import { launchParams } from "../agentProfiles";
import { readPendingShareTasks } from "./shareTaskPending";
import { pendingKey } from "./sharePending";
import { shareRunCommandsOver } from "./shareRunCommands";
import type { ShareReplica } from "./shareReplica";
import { published, task } from "./shareTask.fixture";

const target = { connection_id: "box", generation: 4 };
const request = {
  workspaceId: "room-1",
  kind: "claude",
  label: "Fix it",
  prompt: "Fix it\n\nThe form.",
  help: false,
};
const key = pendingKey("box", "t-aaaa1111");

/** A replica stand-in: the published tasks change when a test says so. */
function replica() {
  let shareTasks: ShareReplica["shareTasks"] = published([task("t-aaaa1111")]);
  const listeners = new Set<() => void>();
  return {
    get: () => ({ shareTasks }),
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    publish: () => {
      shareTasks = published([task("t-aaaa1111", { revision: 4 })]);
      for (const listener of [...listeners]) listener();
    },
  };
}

function recorder(reply: unknown) {
  const calls: {
    method: string;
    params: Record<string, unknown>;
    wait?: number;
  }[] = [];
  const source = replica();
  const commands = shareRunCommandsOver(async (method, params, wait) => {
    calls.push({ method, params, ...(wait === undefined ? {} : { wait }) });
    if (reply instanceof Error) throw reply;
    return reply;
  }, source);
  return { commands, calls, source };
}

test("start sends the one launch request with the task and whether as help, and waits for a start", async () => {
  const { commands, calls } = recorder({
    status: "started",
    terminal_id: "term-3",
  });
  const sent = await commands.start(target, { id: "t-aaaa1111" }, request);
  expect(sent).toEqual({
    outcome: { status: "started", terminalId: "term-3" },
  });
  expect(calls[0]?.method).toBe("world.launch");
  expect(calls[0]?.params).toEqual(
    launchParams(
      { connectionId: "box", generation: 4, workspaceId: "room-1" },
      {
        kind: "claude",
        label: "Fix it",
        text: request.prompt,
        shareTask: { id: "t-aaaa1111", help: false },
      },
    ),
  );
  expect(calls[0]?.params).toMatchObject({
    share_task: "t-aaaa1111",
    help: false,
    connection_generation: 4,
  });
  expect(calls[0]?.wait).toBeGreaterThanOrEqual(60_000);
  const helped = await commands.start(
    target,
    { id: "t-aaaa1111" },
    { ...request, help: true },
  );
  expect("outcome" in helped).toBe(true);
  expect(calls[1]?.params.help).toBe(true);
});

test("a started run stays pending until World publishes the claim", async () => {
  const { commands, source } = recorder({
    status: "started",
    terminal_id: "term-3",
  });
  await commands.start(target, { id: "t-aaaa1111" }, request);
  expect(readPendingShareTasks().get(key)).toBe("Starting…");
  source.publish();
  expect(readPendingShareTasks().has(key)).toBe(false);
});

test("a refusal gives the service's own sentence and clears what was pending", async () => {
  const why = "Set your Claude token in Integrations → Vault first.";
  const { commands } = recorder(new Error(why));
  expect(await commands.start(target, { id: "t-aaaa1111" }, request)).toEqual({
    why,
  });
  expect(readPendingShareTasks().has(key)).toBe(false);
});

test("a failed outcome clears pending; an uncertain one keeps the claim pending", async () => {
  const failed = recorder({ status: "failed", message: "The start failed." });
  expect(
    await failed.commands.start(target, { id: "t-aaaa1111" }, request),
  ).toEqual({
    outcome: { status: "failed", message: "The start failed." },
  });
  expect(readPendingShareTasks().has(key)).toBe(false);
  const unsure = recorder({ status: "uncertain" });
  await unsure.commands.start(target, { id: "t-aaaa1111" }, request);
  expect(readPendingShareTasks().get(key)).toBe("Starting…");
  unsure.source.publish();
  expect(readPendingShareTasks().size).toBe(0);
});

test("a reply that is not a launch outcome is a plain sentence", async () => {
  const { commands } = recorder("nonsense");
  const sent = await commands.start(target, { id: "t-aaaa1111" }, request);
  expect("why" in sent && sent.why).toContain("not understood");
  expect(readPendingShareTasks().size).toBe(0);
});
