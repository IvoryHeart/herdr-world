import { resolveReadyConnection } from "../connections/protocol";
import { coreShellArgv } from "../herdr-core/shell";
import { CoreOperationFence } from "../herdr-core/fence";
import { launchCore } from "../herdr-core/operations";
import { readCoreScreen } from "../herdr-core/screen";
import {
  CORE_TASK_SCRIPT,
  TASK_RUN_LINE,
  type TaskFiles,
  readProjectTasks,
  taskFixPrompt,
  taskRunEnv,
  taskRunLabel,
  taskToRun,
} from "../world/project-tasks";
import {
  CORE_TASK_RUN_LABELS,
  TASK_RUN_TOKENS,
  coreTaskRunTokens,
  taskCommandId,
  taskRunOf,
} from "../../../shared/worldTaskRuns";
import {
  type ProjectTask,
  findProjectTask,
} from "../../../shared/projectTasks";
import type { BridgeRpcContext } from "./context";

/**
 * A project's tasks from World (openspec project-tasks): `world.task.list`
 * reads a room's task files on its own host, `world.task.run` runs the exact
 * command a view showed in a new terminal of that room (or again in the
 * terminal of its last run, when that shell is free), and
 * `world.task.fix` builds the message "Ask agent to fix" puts in an
 * agent's message box from a run's terminal. Each is bound to the connection and runtime generation the
 * view showed, on that connection only (Herdr TUI or herdr-core).
 */

type Params = Record<string, unknown>;

const text = (value: unknown) =>
  typeof value === "string" && value ? value : "";

const SHELL_WAIT_MS = 15_000;
const SHELL_POLL_MS = 250;
const OUTPUT_LINES = 120;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

type TaskRunOutcome = {
  status: "started" | "uncertain";
  connection_id: string;
  connection_generation: number;
  workspace_id: string;
  tab_id?: string;
  pane_id: string;
  terminal_id?: string;
  /** Ran again in the terminal of its last run, not a new one. */
  reused?: true;
  message?: string;
};

/** @internal The ports a Herdr run needs: its connection's calls and World's clock. */
export type HerdrTaskPorts = {
  call(method: string, params: Params): Promise<unknown>;
  now(): number;
  sleep(ms: number): Promise<void>;
  isCurrent(): boolean;
};

/** Whether the pane's shell is back in front (nothing running in it). */
async function herdrShellIsBack(
  ports: HerdrTaskPorts,
  paneId: string,
): Promise<boolean> {
  const info = await ports
    .call("pane.process_info", { pane_id: paneId })
    .catch(() => null);
  const process =
    isRecord(info) && isRecord(info.process_info) ? info.process_info : null;
  return (
    process !== null &&
    typeof process.shell_pid === "number" &&
    process.foreground_process_group_id === process.shell_pid
  );
}

/**
 * The terminal of this task's last run, when it may run there again: same
 * room, same task, command and project folder (so its environment still
 * names them, and the wrapper changes to that folder first), and its shell
 * is free.
 */
async function herdrReusable(
  ports: HerdrTaskPorts,
  paneId: string,
  workspaceId: string,
  task: ProjectTask,
  folder: string | undefined,
): Promise<boolean> {
  const got = await ports
    .call("pane.get", { pane_id: paneId })
    .catch(() => null);
  const pane = isRecord(got) && isRecord(got.pane) ? got.pane : null;
  const tokens = pane && isRecord(pane.tokens) ? pane.tokens : null;
  if (!pane || !tokens || pane.workspace_id !== workspaceId) return false;
  if (
    tokens[TASK_RUN_TOKENS.name] !== task.name ||
    tokens[TASK_RUN_TOKENS.from] !== task.from ||
    tokens[TASK_RUN_TOKENS.id] !== taskCommandId(task.command, folder)
  )
    return false;
  return herdrShellIsBack(ports, paneId);
}

/**
 * A run on a Herdr TUI host: a new tab in the room, in the folder the task
 * files were read in, its environment carrying the wrapper; once its shell
 * is at its prompt, World types the one wrapper line.
 * @internal Exported for its unit test.
 */
export async function runHerdrTask(
  ports: HerdrTaskPorts,
  request: {
    workspaceId: string;
    task: ProjectTask;
    cwd?: string;
    reusePaneId?: string;
  },
): Promise<Omit<TaskRunOutcome, "connection_id" | "connection_generation">> {
  const { workspaceId, task } = request;
  const type = (paneId: string) =>
    ports.call("pane.send_input", {
      pane_id: paneId,
      text: TASK_RUN_LINE,
      keys: ["enter"],
    });
  if (
    request.reusePaneId &&
    (await herdrReusable(
      ports,
      request.reusePaneId,
      workspaceId,
      task,
      request.cwd,
    ))
  ) {
    if (!ports.isCurrent()) throw new Error("The host reconnected. Try again.");
    await type(request.reusePaneId);
    return {
      status: "started",
      workspace_id: workspaceId,
      pane_id: request.reusePaneId,
      reused: true,
    };
  }
  if (!ports.isCurrent()) throw new Error("The host reconnected. Try again.");
  const created = await ports.call("tab.create", {
    workspace_id: workspaceId,
    label: taskRunLabel(task),
    ...(request.cwd ? { cwd: request.cwd } : {}),
    env: taskRunEnv(task, "herdr", request.cwd),
    focus: false,
  });
  const pane =
    isRecord(created) && isRecord(created.root_pane) ? created.root_pane : null;
  const tab = isRecord(created) && isRecord(created.tab) ? created.tab : null;
  if (!pane || typeof pane.pane_id !== "string")
    throw new Error("Herdr did not confirm the new terminal.");
  const paneId = pane.pane_id;
  const ids = {
    workspace_id: workspaceId,
    pane_id: paneId,
    ...(tab && typeof tab.tab_id === "string" ? { tab_id: tab.tab_id } : {}),
    ...(typeof pane.terminal_id === "string"
      ? { terminal_id: pane.terminal_id }
      : {}),
  };
  const deadline = ports.now() + SHELL_WAIT_MS;
  for (;;) {
    if (!ports.isCurrent())
      return {
        status: "uncertain",
        ...ids,
        message:
          "The host reconnected while the terminal was starting; the task did not start.",
      };
    if (await herdrShellIsBack(ports, paneId)) break;
    if (ports.now() >= deadline)
      return {
        status: "uncertain",
        ...ids,
        message:
          "The new terminal's shell did not become ready, so the task did not start.",
      };
    await ports.sleep(SHELL_POLL_MS);
  }
  await type(paneId);
  return { status: "started", ...ids };
}

function failure(error: unknown) {
  return error instanceof Error ? error : new Error(String(error));
}

/** World's sleep through its injected scheduler. */
function schedulerSleep(rpc: BridgeRpcContext) {
  const scheduler = rpc.services.scheduler;
  return (ms: number) =>
    new Promise<void>((resolve, reject) => {
      if (!scheduler) {
        reject(new Error("World cannot wait for the new terminal."));
        return;
      }
      scheduler.schedule(resolve, ms);
    });
}

type Target =
  | {
      runtime: "herdr";
      generation: number;
      files: TaskFiles;
      call(method: string, params: Params): Promise<unknown>;
      isCurrent(): boolean;
      invalidate(): void;
    }
  | {
      runtime: "herdr-core";
      generation: number;
      files: TaskFiles;
      lease: NonNullable<
        ReturnType<
          NonNullable<
            BridgeRpcContext["services"]["coreControl"]
          >["manager"]["readyRuntimeLease"]
        >
      >;
      isCurrent(): boolean;
      invalidate(): void;
    };

/** The host the view named, on that connection and generation only. */
function targetOf(rpc: BridgeRpcContext, p: Params): Target {
  const { services } = rpc;
  const connectionId = text(p.connection_id);
  const core = services.coreControl;
  if (
    !services.connectionManager.has(connectionId) &&
    core?.manager.has(connectionId)
  ) {
    const lease = core.manager.readyRuntimeLease(connectionId);
    if (
      !lease ||
      lease.generation !== p.connection_generation ||
      !lease.isCurrent()
    )
      throw new Error(
        "The host's herdr-core reconnected; look again and retry.",
      );
    return {
      runtime: "herdr-core",
      generation: lease.generation,
      files: core.hostRuntime(lease).files,
      lease,
      isCurrent: () => rpc.requestIsCurrent() && lease.isCurrent(),
      invalidate: () => {
        if (lease.isCurrent())
          services.publishWorldInvalidation(connectionId, lease.generation);
      },
    };
  }
  const route = resolveReadyConnection(
    services.connectionManager,
    connectionId,
    p.connection_generation,
  );
  const isCurrent = () => rpc.requestIsCurrent() && route.isCurrent();
  const recheck = () => {
    if (!isCurrent()) throw new Error("The host reconnected. Try again.");
  };
  return {
    runtime: "herdr",
    generation: route.generation,
    files: route.runtime.files,
    call: (method, params) =>
      route.runtime.tui.call(method, params, 8000, recheck),
    isCurrent,
    invalidate: () => {
      if (route.isCurrent())
        services.publishWorldInvalidation(route.connectionId, route.generation);
    },
  };
}

/** A herdr-core run: a placed shell desk running the wrapper, then the shell. */
async function runCoreTask(
  rpc: BridgeRpcContext,
  target: Extract<Target, { runtime: "herdr-core" }>,
  request: {
    workspaceId: string;
    task: ProjectTask;
    cwd?: string;
    reusePaneId?: string;
  },
): Promise<Omit<TaskRunOutcome, "connection_id" | "connection_generation">> {
  const core = rpc.services.coreControl!;
  const { lease } = target;
  const { task, workspaceId } = request;
  const id = taskCommandId(task.command, request.cwd);
  if (request.reusePaneId) {
    const record = lease.runtime.core.mirror
      .terminals()
      .find((t) => !t.remote && t.address === request.reusePaneId);
    // The same task, command and folder, and its run has reported its exit:
    // while it runs, its wrapper is the shell in front and would read this.
    const over = (labels: Readonly<Record<string, unknown>> = {}) =>
      labels[CORE_TASK_RUN_LABELS[TASK_RUN_TOKENS.name]!] === task.name &&
      labels[CORE_TASK_RUN_LABELS[TASK_RUN_TOKENS.from]!] === task.from &&
      labels[CORE_TASK_RUN_LABELS[TASK_RUN_TOKENS.id]!] === id &&
      Boolean(labels[CORE_TASK_RUN_LABELS[TASK_RUN_TOKENS.exit]!]);
    if (record?.state === "live" && over(record.labels)) {
      const fence = CoreOperationFence.admit(lease, request.reusePaneId);
      // A terminal that is not idle gets nothing; the run opens a new one.
      if (
        await lease.runtime.typeInShell(
          fence,
          TASK_RUN_LINE,
          (now) => over(now.labels),
          { cancel: new AbortController().signal },
        )
      )
        return {
          status: "started",
          workspace_id: workspaceId,
          pane_id: request.reusePaneId,
          reused: true,
        };
    }
  }
  const outcome = await launchCore(
    lease,
    {
      workspaceId,
      kind: null,
      label: taskRunLabel(task),
      text: "",
      place: true,
      ...(request.cwd ? { cwd: request.cwd } : {}),
      env: taskRunEnv(task, "herdr-core", request.cwd),
      argv: coreShellArgv([
        "/bin/sh",
        "-c",
        CORE_TASK_SCRIPT,
        "herdr-world-task",
      ]),
      labels: {
        [CORE_TASK_RUN_LABELS[TASK_RUN_TOKENS.name]!]: task.name,
        [CORE_TASK_RUN_LABELS[TASK_RUN_TOKENS.from]!]: task.from,
        [CORE_TASK_RUN_LABELS[TASK_RUN_TOKENS.id]!]: id,
      },
    },
    {
      topology: core.topology,
      resolveExecutable: () => {
        throw new Error("A task runs in the host's shell.");
      },
    },
  );
  if (outcome.status === "failed") throw new Error(outcome.message);
  if (!("pane_id" in outcome)) {
    return {
      status: "uncertain",
      workspace_id: workspaceId,
      pane_id: "",
      message: outcome.message,
    };
  }
  return {
    status: outcome.status === "uncertain" ? "uncertain" : "started",
    workspace_id: outcome.workspace_id,
    tab_id: outcome.tab_id,
    pane_id: outcome.pane_id,
    terminal_id: outcome.terminal_id,
    ...("message" in outcome && outcome.message
      ? { message: outcome.message }
      : {}),
  };
}

/** The run's tokens and its terminal's last lines, on its own connection. */
async function runAndOutput(
  target: Target,
  paneId: string,
): Promise<{ tokens: Record<string, unknown>; output: string }> {
  if (target.runtime === "herdr") {
    const got = await target.call("pane.get", { pane_id: paneId });
    const pane = isRecord(got) && isRecord(got.pane) ? got.pane : {};
    const read = await target.call("pane.read", {
      pane_id: paneId,
      source: "recent",
      lines: OUTPUT_LINES,
      strip_ansi: true,
    });
    const body = isRecord(read) && isRecord(read.read) ? read.read : {};
    return {
      tokens: isRecord(pane.tokens) ? pane.tokens : {},
      output: typeof body.text === "string" ? body.text : "",
    };
  }
  const record = target.lease.runtime.core.mirror
    .terminals()
    .find((t) => !t.remote && t.address === paneId);
  if (!record) throw new Error("That terminal is gone.");
  const screen = await readCoreScreen(target.lease, paneId);
  return {
    tokens: coreTaskRunTokens(record.labels ?? {}),
    output: typeof screen.text === "string" ? screen.text : "",
  };
}

/**
 * The message "Ask agent to fix" puts in an agent's message box: the run's
 * task and exit code from its terminal, its command from the task file (only
 * while it is still the command that ran) and the terminal's last lines.
 */
async function taskFixPromptOf(
  target: Target,
  workspaceId: string,
  paneId: string,
): Promise<string> {
  const { tokens, output } = await runAndOutput(target, paneId);
  const run = taskRunOf(tokens);
  if (!run) throw new Error("That terminal shows no task run.");
  const list = await readProjectTasks(target.files, workspaceId);
  const task = findProjectTask(list, run.from, run.name);
  const command =
    task && run.id === taskCommandId(task.command, list.root)
      ? task.command
      : null;
  return taskFixPrompt({
    run,
    command,
    ...(list.root ? { folder: list.root } : {}),
    output,
  });
}

export async function handleWorldTaskRpc(rpc: BridgeRpcContext): Promise<void> {
  const { id, method, services } = rpc;
  const p = (rpc.params ?? {}) as Params;
  const connectionId = text(p.connection_id);
  const workspaceId = text(p.workspace_id);
  let target: Target;
  try {
    target = targetOf(rpc, p);
  } catch (error) {
    rpc.sendError("world-task-error", error);
    return;
  }
  if (method === "world.task.list") {
    try {
      if (!workspaceId) throw new Error("Name the room to list its tasks.");
      const list = await readProjectTasks(target.files, workspaceId);
      rpc.sendReply({ id, result: list }, method);
    } catch (error) {
      rpc.sendError("world-task-error", error);
    }
    return;
  }
  if (method === "world.task.fix") {
    try {
      const paneId = text(p.pane_id);
      if (!workspaceId || !paneId) throw new Error("Name the run's terminal.");
      rpc.sendReply(
        {
          id,
          result: {
            prompt: await taskFixPromptOf(target, workspaceId, paneId),
          },
        },
        method,
      );
    } catch (error) {
      rpc.sendError("world-task-error", error);
    }
    return;
  }
  // world.task.run
  const name = text(p.name);
  const from = text(p.from);
  const record = (summary: string) =>
    services.worldCli
      .recordRuntimeChange({
        command: "task run",
        connection_id: connectionId,
        summary,
      })
      .catch((error) =>
        services.logger.warn("task run history not recorded", {
          error: (error as Error).message,
        }),
      );
  try {
    if (!workspaceId || !name || !from)
      throw new Error("Name the room and the task to run.");
    const list = await readProjectTasks(target.files, workspaceId);
    const task = taskToRun(list, { from, name, command: text(p.command) });
    if (!target.isCurrent())
      throw new Error("The host reconnected. Try again.");
    const request = {
      workspaceId,
      task,
      ...(list.root ? { cwd: list.root } : {}),
      ...(text(p.pane_id) ? { reusePaneId: text(p.pane_id) } : {}),
    };
    const outcome =
      target.runtime === "herdr"
        ? await runHerdrTask(
            {
              call: target.call,
              now: () => services.clock.now(),
              sleep: schedulerSleep(rpc),
              isCurrent: target.isCurrent,
            },
            request,
          )
        : await runCoreTask(rpc, target, request);
    // The next World read must start after this write (the epoch fence).
    target.invalidate();
    void record(
      outcome.status === "started"
        ? `Ran task “${task.name}” from ${task.from}: ${task.command}`
        : `Running task “${task.name}” may not have started: ${outcome.message ?? ""}`,
    );
    const result: TaskRunOutcome = {
      ...outcome,
      connection_id: connectionId,
      connection_generation: target.generation,
    };
    rpc.sendReply({ id, result }, method);
  } catch (error) {
    void record(
      `Running task “${name}” failed: ${failure(error).message.slice(0, 200)}`,
    );
    rpc.sendError("world-task-error", error);
  }
}
