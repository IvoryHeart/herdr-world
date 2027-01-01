import { afterEach, expect, test } from "bun:test";
import { taskCommandId } from "../../../shared/worldTaskRuns";
import { coreWorld } from "../herdr-core/testing/core-world";
import { TASK_RUN_LINE } from "../world/project-tasks";
import type { BridgeRpcContext } from "./context";
import {
  type HerdrTaskPorts,
  handleWorldTaskRpc,
  runHerdrTask,
} from "./world-tasks";

const worlds: Awaited<ReturnType<typeof coreWorld>>[] = [];
afterEach(async () => {
  for (const w of worlds.splice(0)) await w.dispose();
});

const task = {
  name: "test",
  from: "package.json" as const,
  command: "bun run test",
};

/** A Herdr connection's calls and a manual clock that sleeping advances. */
function fakeHerdr(options: {
  readyAfterPolls?: number;
  pane?: Record<string, unknown>;
  current?: () => boolean;
}) {
  const calls: { method: string; params: Record<string, unknown> }[] = [];
  let time = 0;
  let polls = 0;
  const ports: HerdrTaskPorts = {
    now: () => time,
    sleep: async (ms) => {
      time += ms;
    },
    isCurrent: options.current ?? (() => true),
    call: async (method, params) => {
      calls.push({ method, params });
      if (method === "tab.create")
        return {
          tab: { tab_id: "w1:t7" },
          root_pane: { pane_id: "w1:p7", terminal_id: "term-7" },
        };
      if (method === "pane.process_info") {
        polls += 1;
        const ready = polls > (options.readyAfterPolls ?? 0);
        return {
          process_info: {
            shell_pid: 10,
            foreground_process_group_id: ready ? 10 : 11,
          },
        };
      }
      if (method === "pane.get") return { pane: options.pane };
      return {};
    },
  };
  return { ports, calls, elapsed: () => time };
}

test("a run opens a new terminal in the room and types the wrapper once its shell is ready", async () => {
  const herdr = fakeHerdr({ readyAfterPolls: 2 });
  const outcome = await runHerdrTask(herdr.ports, {
    workspaceId: "w1",
    task,
    cwd: "/srv/example",
  });
  expect(outcome).toEqual({
    status: "started",
    workspace_id: "w1",
    pane_id: "w1:p7",
    tab_id: "w1:t7",
    terminal_id: "term-7",
  });
  const create = herdr.calls.find((call) => call.method === "tab.create")!;
  expect(create.params).toMatchObject({
    workspace_id: "w1",
    label: "test",
    cwd: "/srv/example",
    focus: false,
  });
  expect(create.params.env).toMatchObject({
    HERDR_WORLD_TASK_COMMAND: "bun run test",
    HERDR_WORLD_TASK_ID: taskCommandId("bun run test", "/srv/example"),
    HERDR_WORLD_TASK_RUNTIME: "herdr",
    HERDR_WORLD_TASK_DIR: "/srv/example",
  });
  expect(
    herdr.calls.filter((call) => call.method === "pane.send_input"),
  ).toEqual([
    {
      method: "pane.send_input",
      params: { pane_id: "w1:p7", text: TASK_RUN_LINE, keys: ["enter"] },
    },
  ]);
  expect(herdr.elapsed()).toBe(500);
});

test("Run again reuses the last run's terminal when its shell is free and the command and folder are unchanged", async () => {
  const tokens = {
    world_task: "test",
    world_task_from: "package.json",
    world_task_id: taskCommandId("bun run test", "/srv/example"),
    world_task_exit: "1",
  };
  const herdr = fakeHerdr({ pane: { workspace_id: "w1", tokens } });
  const outcome = await runHerdrTask(herdr.ports, {
    workspaceId: "w1",
    task,
    cwd: "/srv/example",
    reusePaneId: "w1:p3",
  });
  expect(outcome).toEqual({
    status: "started",
    workspace_id: "w1",
    pane_id: "w1:p3",
    reused: true,
  });
  expect(herdr.calls.some((call) => call.method === "tab.create")).toBe(false);

  // A changed command opens a new terminal instead.
  const changed = fakeHerdr({
    pane: {
      workspace_id: "w1",
      tokens: { ...tokens, world_task_id: taskCommandId("old") },
    },
  });
  const fresh = await runHerdrTask(changed.ports, {
    workspaceId: "w1",
    task,
    cwd: "/srv/example",
    reusePaneId: "w1:p3",
  });
  expect(fresh.pane_id).toBe("w1:p7");
  expect(fresh.reused).toBeUndefined();

  // So does a room whose project folder is no longer the one it ran in.
  const moved = fakeHerdr({ pane: { workspace_id: "w1", tokens } });
  const elsewhere = await runHerdrTask(moved.ports, {
    workspaceId: "w1",
    task,
    cwd: "/srv/other",
    reusePaneId: "w1:p3",
  });
  expect(elsewhere.pane_id).toBe("w1:p7");
  expect(elsewhere.reused).toBeUndefined();
});

test("a shell that never gets ready leaves the run uncertain and types nothing", async () => {
  const herdr = fakeHerdr({ readyAfterPolls: Number.POSITIVE_INFINITY });
  const outcome = await runHerdrTask(herdr.ports, { workspaceId: "w1", task });
  expect(outcome.status).toBe("uncertain");
  expect(outcome.message).toContain("did not become ready");
  expect(herdr.calls.some((call) => call.method === "pane.send_input")).toBe(
    false,
  );
  expect(herdr.elapsed()).toBe(15_000);
});

test("a lost connection types nothing: before the terminal, or while it starts", async () => {
  const gone = fakeHerdr({ current: () => false });
  await expect(
    runHerdrTask(gone.ports, { workspaceId: "w1", task }),
  ).rejects.toThrow("The host reconnected. Try again.");
  expect(gone.calls).toEqual([]);

  let current = true;
  const dropping = fakeHerdr({ readyAfterPolls: 3, current: () => current });
  const original = dropping.ports.sleep;
  dropping.ports.sleep = async (ms) => {
    await original(ms);
    current = false;
  };
  const outcome = await runHerdrTask(dropping.ports, {
    workspaceId: "w1",
    task,
  });
  expect(outcome).toMatchObject({ status: "uncertain", pane_id: "w1:p7" });
  expect(outcome.message).toContain("reconnected");
  expect(dropping.calls.some((call) => call.method === "pane.send_input")).toBe(
    false,
  );
});

/** herdr-core's `test` terminal, its run over and its own shell in front. */
async function coreRun(exit = "1") {
  const w = await coreWorld();
  worlds.push(w);
  await w.connect();
  const shell = { pid: 61001, name: "sh", argv: ["sh"], cwd: "/srv/example" };
  const address = w.fake.create({
    argv: ["/bin/sh"],
    pid: shell.pid,
    foreground: shell,
  });
  w.fake.label(address, {
    "herdr-world.task-name": "test",
    "herdr-world.task-from": "package.json",
    "herdr-world.task-id": taskCommandId("npm run test", "/srv/example"),
    "herdr-world.task-exit": exit,
  });
  await w.synchronize();
  const again = async () => {
    const replies: { result?: unknown }[] = [];
    const errors: string[] = [];
    await handleWorldTaskRpc({
      id: "1",
      method: "world.task.run",
      params: {
        connection_id: "box",
        connection_generation: w.lease().generation,
        workspace_id: "room",
        from: "package.json",
        name: "test",
        command: "npm run test",
        pane_id: address,
      },
      requestIsCurrent: () => true,
      sendReply: (message: { result?: unknown }) => replies.push(message),
      sendError: (_context: string, error: unknown) =>
        errors.push(String(error)),
      services: {
        connectionManager: { has: () => false },
        coreControl: {
          manager: w.core.manager,
          topology: w.topology,
          hostRuntime: () => ({
            files: {
              readWorkspaceFile: async ({ path }: { path: string }) => {
                if (path !== "package.json") throw new Error("File not found");
                return {
                  root: "/srv/example",
                  text: JSON.stringify({ scripts: { test: "exit 1" } }),
                };
              },
              listWorkspaceFiles: async () => ({ entries: [] }),
            },
          }),
        },
        publishWorldInvalidation: () => {},
        logger: { warn: () => {} },
        worldCli: { recordRuntimeChange: async () => "c1" },
      },
    } as unknown as BridgeRpcContext);
    return { result: replies[0]?.result, errors };
  };
  const typed = () =>
    w.fake.calls
      .filter((call) => call.method === "terminal.send")
      .map((call) => call.params);
  return { w, address, again, typed };
}

test("Run again on herdr-core types the wrapper in the last run's idle shell", async () => {
  const { address, again, typed } = await coreRun();
  const { result, errors } = await again();
  expect(errors).toEqual([]);
  expect(result).toMatchObject({
    status: "started",
    pane_id: address,
    reused: true,
  });
  expect(typed()).toMatchObject([
    { terminal: address, text: TASK_RUN_LINE, force: true },
  ]);
});

test("Run again on herdr-core types nothing in a terminal that got busy or has no shell of its own in front", async () => {
  for (const front of [
    { pid: 61002, name: "vim", argv: ["vim"], cwd: "/srv/example" },
    { pid: 61002, name: "sh", argv: ["sh"], cwd: "/srv/example" },
    { pid: 61001, name: "claude", argv: ["claude"], cwd: "/srv/example" },
  ]) {
    const { w, address, again, typed } = await coreRun();
    // Only core's own answer right before the write shows it.
    w.fake.onCall = (method) => {
      if (method === "terminal.get")
        w.fake.terminal(address)!.foreground = front;
    };
    const { result } = await again();
    expect(typed()).toEqual([]);
    expect(result ?? {}).not.toMatchObject({ reused: true });
  }
});

test("Run again on herdr-core types nothing while the run has not ended, though its wrapper's sh is the shell in front", async () => {
  // The run reports no exit: World's own view of it, then only core's answer
  // right before the write (it was started again in the meantime).
  const running = await coreRun("");
  await running.again();
  expect(running.typed()).toEqual([]);

  const restarted = await coreRun();
  restarted.w.fake.onCall = (method) => {
    if (method === "terminal.get")
      restarted.w.fake.terminal(restarted.address)!.labels = {
        ...restarted.w.fake.terminal(restarted.address)!.labels,
        "herdr-world.task-exit": "",
      };
  };
  const { result } = await restarted.again();
  expect(restarted.typed()).toEqual([]);
  expect(result ?? {}).not.toMatchObject({ reused: true });
});
