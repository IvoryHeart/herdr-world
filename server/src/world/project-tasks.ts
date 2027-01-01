import {
  PACKAGE_JSON,
  PACKAGE_LOCKFILES,
  type ProjectTask,
  type ProjectTaskFile,
  type ProjectTaskList,
  VSCODE_TASKS,
  findProjectTask,
  projectTasks,
} from "../../../shared/projectTasks";
import {
  CORE_TASK_RUN_LABELS,
  TASK_RUN_TOKENS,
  type WorldTaskRun,
  taskCommandId,
} from "../../../shared/worldTaskRuns";

/**
 * A project's tasks and their runs on the service (openspec project-tasks).
 * The list is read from the room's folder on its own host through that
 * connection's Files helpers (Herdr TUI or herdr-core), each time a view
 * asks; World keeps no copy. A run is a normal new terminal in the room: a
 * small POSIX wrapper prints the exact command, runs it, and reports its
 * exit code and seconds to the terminal itself, where World reads them
 * back as the run's published state (shared/worldTaskRuns.ts).
 */

/** The workspace Files helpers both runtimes offer (workspace/files.ts). */
export type TaskFiles = {
  readWorkspaceFile(params: Record<string, unknown>): Promise<unknown>;
  listWorkspaceFiles(params: Record<string, unknown>): Promise<unknown>;
};

export type ReadProjectTasks = ProjectTaskList & {
  /** The folder the files were read in: the run's working folder. */
  root?: string;
};

const message = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

const NOT_FOUND = /File not found|ENOENT|No such file/iu;

async function readTaskFile(
  files: TaskFiles,
  workspaceId: string,
  path: string,
): Promise<{ file: ProjectTaskFile; root?: string }> {
  let result: Record<string, unknown>;
  try {
    result = (await files.readWorkspaceFile({
      workspace_id: workspaceId,
      path,
    })) as Record<string, unknown>;
  } catch (error) {
    const why = message(error);
    if (NOT_FOUND.test(why)) return { file: { state: "missing" } };
    return { file: { state: "unreadable", message: why.slice(0, 300) } };
  }
  const root = typeof result?.root === "string" ? result.root : undefined;
  if (result?.type === "directory")
    return { file: { state: "unreadable", message: "It is a folder." }, root };
  if (result?.truncated === true)
    return { file: { state: "unreadable", message: "It is too long." }, root };
  if (typeof result?.text !== "string")
    return { file: { state: "unreadable", message: "It is not text." }, root };
  return { file: { state: "text", text: result.text }, root };
}

/** The tasks of a room's folder, read now on its host. */
export async function readProjectTasks(
  files: TaskFiles,
  workspaceId: string,
): Promise<ReadProjectTasks> {
  const [pkg, vscode, listing] = await Promise.all([
    readTaskFile(files, workspaceId, PACKAGE_JSON),
    readTaskFile(files, workspaceId, VSCODE_TASKS),
    files
      .listWorkspaceFiles({ workspace_id: workspaceId })
      .catch(() => null) as Promise<unknown>,
  ]);
  const entries = (listing as { entries?: unknown } | null)?.entries;
  const names = Array.isArray(entries)
    ? entries.flatMap((entry) =>
        typeof (entry as { name?: unknown })?.name === "string"
          ? [(entry as { name: string }).name]
          : [],
      )
    : [];
  const lockfiles = PACKAGE_LOCKFILES.map(([file]) => file).filter((file) =>
    names.includes(file),
  );
  const list = projectTasks({
    packageJson: pkg.file,
    vscodeTasks: vscode.file,
    lockfiles,
  });
  const root =
    pkg.root ??
    vscode.root ??
    (typeof (listing as { root?: unknown } | null)?.root === "string"
      ? (listing as { root: string }).root
      : undefined);
  return { ...list, ...(root ? { root } : {}) };
}

/**
 * The task a view asked to run, as the file says now. World runs only the
 * exact command the view showed: if the file changed since, it refuses and
 * the view shows the new command first.
 */
export function taskToRun(
  list: ReadProjectTasks,
  request: { from: string; name: string; command: string },
): ProjectTask {
  const task = findProjectTask(list, request.from, request.name);
  if (!task)
    throw new Error(
      `${request.name} is no longer a task in ${request.from}. Look again.`,
    );
  if (task.command !== request.command)
    throw new Error(
      `${request.name} changed in ${request.from} since it was shown. Look at the command again before running it.`,
    );
  return task;
}

/**
 * The wrapper, run by `sh` in the new terminal (POSIX, whatever the
 * terminal's own shell is). It reports the start, prints the exact command,
 * runs it, and reports its exit code and seconds to its own terminal:
 * Herdr metadata tokens on a Herdr pane, `herdr-world.task-*` labels on a
 * herdr-core terminal. Ctrl-C stops the task, not the report.
 * @internal
 */
export const TASK_WRAPPER = [
  "n=$HERDR_WORLD_TASK_NAME; f=$HERDR_WORLD_TASK_FROM; i=$HERDR_WORLD_TASK_ID",
  "report() {",
  '  if [ "$HERDR_WORLD_TASK_RUNTIME" = herdr-core ]; then',
  `    hc label "$HC_TERMINAL_ID" "${CORE_TASK_RUN_LABELS[TASK_RUN_TOKENS.name]}=$n" "${CORE_TASK_RUN_LABELS[TASK_RUN_TOKENS.from]}=$f" "${CORE_TASK_RUN_LABELS[TASK_RUN_TOKENS.id]}=$i" "${CORE_TASK_RUN_LABELS[TASK_RUN_TOKENS.at]}=$1" "${CORE_TASK_RUN_LABELS[TASK_RUN_TOKENS.exit]}=$2" "${CORE_TASK_RUN_LABELS[TASK_RUN_TOKENS.secs]}=$3" >/dev/null 2>&1`,
  "  else",
  `    "\${HERDR_BIN_PATH:-herdr}" pane report-metadata "$HERDR_PANE_ID" --source herdr-world-task --ttl-ms 86400000 --token "${TASK_RUN_TOKENS.name}=$n" --token "${TASK_RUN_TOKENS.from}=$f" --token "${TASK_RUN_TOKENS.id}=$i" --token "${TASK_RUN_TOKENS.at}=$1" --token "${TASK_RUN_TOKENS.exit}=$2" --token "${TASK_RUN_TOKENS.secs}=$3" >/dev/null 2>&1`,
  `  fi || printf '%s\\n' "World could not record this run's result." >&2`,
  "}",
  "s=$(date +%s)",
  'report "$s" "" ""',
  // Always in the project folder the run was started for, even when the
  // terminal's shell has moved since (Run again in the same terminal).
  'if [ -n "$HERDR_WORLD_TASK_DIR" ]; then cd "$HERDR_WORLD_TASK_DIR" || { report "$s" 1 0; exit 1; }; fi',
  "printf '$ %s\\n' \"$HERDR_WORLD_TASK_COMMAND\"",
  "trap : INT",
  'sh -c "$HERDR_WORLD_TASK_COMMAND"',
  "c=$?",
  "trap - INT",
  'report "$s" "$c" "$(( $(date +%s) - s ))"',
].join("\n");

/** The line typed into a Herdr shell: the same in bash, zsh and fish. */
export const TASK_RUN_LINE = 'sh -c "$HERDR_WORLD_TASK" herdr-world-task';

/**
 * herdr-core: the wrapper, then the account's interactive shell, so the
 * terminal stays a live desk to type in once the task ends.
 */
export const CORE_TASK_SCRIPT = `${TASK_WRAPPER}\nexec "\${SHELL:-/bin/sh}" -i`;

/**
 * The new terminal's environment: the wrapper, this task and the project
 * folder it runs in, whose digest with the command is the run's id.
 */
export function taskRunEnv(
  task: ProjectTask,
  runtime: "herdr" | "herdr-core",
  folder?: string,
): Record<string, string> {
  return {
    HERDR_WORLD_TASK: TASK_WRAPPER,
    HERDR_WORLD_TASK_NAME: task.name,
    HERDR_WORLD_TASK_FROM: task.from,
    HERDR_WORLD_TASK_ID: taskCommandId(task.command, folder),
    HERDR_WORLD_TASK_COMMAND: task.command,
    HERDR_WORLD_TASK_RUNTIME: runtime,
    ...(folder ? { HERDR_WORLD_TASK_DIR: folder } : {}),
  };
}

/** A tab's label for a run: "test" (World's run of the test task). */
export const taskRunLabel = (task: ProjectTask) => task.name.slice(0, 64);

const MAX_FIX_LINES = 60;
const MAX_FIX_CHARS = 6_000;

/** @internal The last lines of a terminal's text, bounded, trailing blanks dropped. */
export function lastLines(text: string, count = MAX_FIX_LINES): string {
  const lines = text.replace(/\s+$/u, "").split(/\r?\n/u);
  const tail = lines.slice(-count).join("\n");
  return tail.length > MAX_FIX_CHARS ? tail.slice(-MAX_FIX_CHARS) : tail;
}

/**
 * What "Ask agent to fix" puts in the chosen agent's message box: the
 * failing command, where it ran and its last lines. World never sends it.
 */
export function taskFixPrompt(input: {
  run: Pick<WorldTaskRun, "name" | "from" | "exit_code">;
  /** Null when the task file no longer has the command that ran. */
  command: string | null;
  folder?: string;
  output: string;
}): string {
  const where = input.folder ? ` in ${input.folder}` : "";
  const exit =
    input.run.exit_code === undefined
      ? "failed"
      : `failed with exit code ${input.run.exit_code}`;
  return [
    `The ${input.run.name} task from ${input.run.from} ${exit}. Please find the cause and fix it.`,
    "",
    ...(input.command === null
      ? [
          `It ran${where}; its task file has changed since, so its command is in the lines below.`,
          "",
        ]
      : [`Command${where}:`, "```sh", input.command, "```", ""]),
    "Last lines of its terminal:",
    "```text",
    lastLines(input.output),
    "```",
  ].join("\n");
}
