import { bridge } from "../api";
import {
  PROJECT_TASK_SOURCES,
  type ProjectTask,
  type ProjectTaskProblem,
  type ProjectTaskSource,
} from "../../../shared/projectTasks";

/**
 * A room's project tasks through World (openspec project-tasks): the
 * service reads the room's task files on its host each time, runs the exact
 * command the view showed, and builds the "Ask agent to fix" message from a
 * run's terminal. Every call names the host's connection and the runtime
 * generation the view showed; the service refuses it after a reconnect.
 */
export type TaskRoom = {
  connectionId: string;
  generation: number;
  workspaceId: string;
  /** The room's published name. */
  name: string;
};

export type TaskListing = {
  tasks: ProjectTask[];
  problems: ProjectTaskProblem[];
  /** The folder the files were read in; tasks run there. */
  root?: string;
};

export type TaskRunStarted = {
  status: "started" | "uncertain";
  pane_id: string;
  reused?: true;
  message?: string;
};

const fenced = (room: Pick<TaskRoom, "connectionId" | "generation">) => ({
  connection_id: room.connectionId,
  connection_generation: room.generation,
});

const record = (value: unknown) =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

const text = (value: unknown) => (typeof value === "string" ? value : "");

const source = (value: unknown) =>
  PROJECT_TASK_SOURCES.find((each) => each === value) as
    | ProjectTaskSource
    | undefined;

/** The published shape of a listing, bounded to what the dialog shows. */
function parseTaskListing(value: unknown): TaskListing {
  const item = record(value);
  const tasks = (Array.isArray(item.tasks) ? item.tasks : []).flatMap(
    (each) => {
      const task = record(each);
      const name = text(task.name);
      const from = source(task.from);
      const command = text(task.command);
      if (!name || !from || !command) return [];
      return [
        {
          name,
          from,
          command,
          ...(task.test === true ? { test: true as const } : {}),
        },
      ];
    },
  );
  const problems = (Array.isArray(item.problems) ? item.problems : []).flatMap(
    (each) => {
      const problem = record(each);
      const file = source(problem.file);
      return file && text(problem.message)
        ? [{ file, message: text(problem.message) }]
        : [];
    },
  );
  const root = text(item.root);
  return { tasks, problems, ...(root ? { root } : {}) };
}

export async function listProjectTasks(room: TaskRoom): Promise<TaskListing> {
  return parseTaskListing(
    await bridge.call(
      "world.task.list",
      { ...fenced(room), workspace_id: room.workspaceId },
      20_000,
    ),
  );
}

export async function runProjectTask(
  room: TaskRoom,
  task: Pick<ProjectTask, "name" | "from" | "command">,
  paneId?: string,
): Promise<TaskRunStarted> {
  const result = record(
    await bridge.call(
      "world.task.run",
      {
        ...fenced(room),
        workspace_id: room.workspaceId,
        from: task.from,
        name: task.name,
        command: task.command,
        ...(paneId ? { pane_id: paneId } : {}),
      },
      40_000,
    ),
  );
  return {
    status: result.status === "started" ? "started" : "uncertain",
    pane_id: text(result.pane_id),
    ...(result.reused === true ? { reused: true as const } : {}),
    ...(text(result.message) ? { message: text(result.message) } : {}),
  };
}

/** The message "Ask agent to fix" puts in an agent's message box. */
export async function taskFixPrompt(
  room: Pick<TaskRoom, "connectionId" | "generation" | "workspaceId">,
  paneId: string,
): Promise<string> {
  const result = record(
    await bridge.call(
      "world.task.fix",
      { ...fenced(room), workspace_id: room.workspaceId, pane_id: paneId },
      20_000,
    ),
  );
  const prompt = text(result.prompt);
  if (!prompt) throw new Error("World could not read the run's terminal.");
  return prompt;
}
