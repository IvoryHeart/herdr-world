/**
 * World commands for a share's tasks (openspec share-world, D2, D4, D6;
 * tasks 2.5 and 2.6), sent as `world.command` like every other change:
 *
 * - `share_tasks` / `create`: a new task from a title, a body and a
 *   repository copied in at `/workspace/<repository>`; this World's person
 *   owns it, and World makes its branch `share/<task>` and worktree
 *   `/workspace/tasks/<task>` first.
 * - `share_task` / `offer` (the owner hands it to a person), `accept` (only
 *   the person it was offered to, never while a run is going), `decline`,
 *   `withdraw`, `help` (this World's person joins as a helper) and `remove`
 *   (the owner, with no run going; the branch and worktree stay, since work
 *   leaves only through git).
 *
 * Each names the shared container's connection and generation and, for a
 * task, the revision of the task the view showed. World refuses a container
 * that reconnected and a task that changed since, unrecorded. An accepted
 * command is recorded in `ledger_changes` before the tasks file is written,
 * then written with compare-and-swap on the file (`update.ts`): the task is
 * re-read, re-checked and changed only if the file is still the version
 * World read. The write is World's observation, published at once.
 */

import { applyShareTaskAction } from "../../../../shared/shareTaskRules";
import {
  type Person,
  parsePerson,
  SHARE_TASK_ID,
  SHARE_TASK_LIMITS,
  type ShareTask,
  type ShareTasksFile,
  shareTaskBody,
  shareTaskBranch,
  shareTaskTitle,
  shareTaskWorktree,
} from "../../../../shared/shareTasks";
import type { LedgerStore } from "../../world/world-ledger";
import {
  readShareTasks,
  type ShareTasksHost,
  type ShareTasksVersion,
} from "./file";
import { recordShareTask } from "./history";
import { type ShareTasksChange, updateShareTasks } from "./update";
import type { ShareTasksTarget, ShareTaskWatch } from "./watch";
import {
  addShareWorktree,
  removeShareWorktree,
  shareRepositoryName,
} from "./worktree";

type ListEntity = {
  kind: "share_tasks";
  connection_id: string;
  generation: number;
};
type TaskEntity = Omit<ListEntity, "kind"> & {
  kind: "share_task";
  task_id: string;
};

/** The task fields a command changes without a value of its own. */
const PLAIN_FIELDS = [
  "accept",
  "decline",
  "withdraw",
  "help",
  "remove",
] as const;
type PlainField = (typeof PLAIN_FIELDS)[number];

/** A share task command, as `world.command` carries it. */
export type ShareTaskCommand =
  | {
      id: string;
      entity: ListEntity;
      field: "create";
      expected: "";
      value: { title: string; body: string; repository: string };
    }
  | {
      id: string;
      entity: TaskEntity;
      field: "offer";
      /** The task's revision as the view showed it. */
      expected: string;
      value: Person;
    }
  | {
      id: string;
      entity: TaskEntity;
      field: PlainField;
      expected: string;
      value: "";
    };

export type ShareTaskResult = {
  id: string;
  state: "stored" | "refused" | "failed";
  detail?: string;
  /** The task the command made or changed. */
  task_id?: string;
};

type Fields = Record<string, unknown>;
const fields = (value: unknown): Fields | null =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Fields)
    : null;

const INVALID = "That share task command is not valid.";

function target(entity: Fields): ShareTasksTarget | null {
  const { connection_id: id, generation } = entity;
  return typeof id === "string" &&
    id.length > 0 &&
    id.length <= 256 &&
    Number.isSafeInteger(generation) &&
    (generation as number) >= 0
    ? { connection_id: id, generation: generation as number }
    : null;
}

const isPlain = (field: unknown): field is PlainField =>
  PLAIN_FIELDS.some((each) => each === field);

/** A `world.command` for a share's tasks, or null when it is another command. */
export function parseShareTaskCommand(
  params: unknown,
): ShareTaskCommand | null {
  const input = fields(params);
  const entity = fields(input?.entity);
  if (entity?.kind !== "share_tasks" && entity?.kind !== "share_task")
    return null;
  const id = input?.id;
  const at = target(entity);
  if (typeof id !== "string" || !id || id.length > 64 || !at)
    throw new Error(INVALID);
  if (entity.kind === "share_tasks") {
    const value = fields(input?.value);
    const title = shareTaskTitle(value?.title);
    const body = shareTaskBody(value?.body ?? "");
    const repository = shareRepositoryName(value?.repository);
    if (input?.field !== "create" || !title || body === null || !repository)
      throw new Error(INVALID);
    return {
      id,
      entity: { kind: "share_tasks", ...at },
      field: "create",
      expected: "",
      value: { title, body, repository },
    };
  }
  const taskId = entity.task_id;
  const expected = input?.expected;
  if (
    typeof taskId !== "string" ||
    !SHARE_TASK_ID.test(taskId) ||
    typeof expected !== "string" ||
    !/^\d{1,15}$/.test(expected)
  )
    throw new Error(INVALID);
  const task: TaskEntity = { kind: "share_task", ...at, task_id: taskId };
  if (input?.field === "offer") {
    const to = parsePerson(input.value);
    if (!to) throw new Error(INVALID);
    return { id, entity: task, field: "offer", expected, value: to };
  }
  if (!isPlain(input?.field)) throw new Error(INVALID);
  return { id, entity: task, field: input.field, expected, value: "" };
}

export type ShareTaskPorts = {
  now(): number;
  /** A fresh task id (`t-` and eight lowercase letters or digits). */
  newTaskId(): string;
  /** This World's person (`person.ts`). */
  person(): Promise<Person>;
  /** The ready generation of a shared container's connection, else null. */
  generation(connectionId: string): number | null;
  /** The container's core host, or null when World cannot reach it. */
  host(connectionId: string): ShareTasksHost | null;
  /** The task lists World holds; a write is remembered as its observation. */
  watch: {
    current(target: ShareTasksTarget): ShareTasksVersion | null;
    remember(target: ShareTasksTarget, version: ShareTasksVersion): void;
    /** Write a started run's terminal on the next read (`watch.ts`). */
    bindLater: ShareTaskWatch["bindLater"];
  };
  ledger(): LedgerStore;
  /** Publish World under a new revision for this connection. */
  publish(target: ShareTasksTarget): void;
  log(message: string): void;
};

const RECONNECTED = "This shared container reconnected since; look again.";
const CHANGED = "This task changed since you looked; look again.";
const GONE = "That task no longer exists.";
const KEPT_CHANGING =
  "The share's task list kept changing; look again and retry.";

/** Why World refuses the target at once, or its host. */
function admit(
  ports: ShareTaskPorts,
  at: ShareTasksTarget,
): ShareTasksHost | string {
  if (ports.generation(at.connection_id) !== at.generation) return RECONNECTED;
  return (
    ports.host(at.connection_id) ?? "World cannot reach the shared container."
  );
}

/** The one task a change edits, re-checked against what the view showed. */
function editTask(
  command: Exclude<ShareTaskCommand, { field: "create" }>,
  me: Person,
  now: number,
): ShareTasksChange<string> {
  return (file) => {
    const task = file.tasks.find((each) => each.id === command.entity.task_id);
    if (!task) return { refused: GONE };
    if (String(task.revision) !== command.expected) return { refused: CHANGED };
    const outcome = applyShareTaskAction(
      task,
      me,
      command.field === "offer"
        ? { kind: "offer", to: command.value, at: now }
        : { kind: command.field },
    );
    if ("refused" in outcome) return outcome;
    const tasks = outcome.task
      ? file.tasks.map((each) => (each.id === task.id ? outcome.task! : each))
      : file.tasks.filter((each) => each.id !== task.id);
    return { file: { ...file, tasks }, result: task.title };
  };
}

/** Add the new task, if the list still has room and the id is free. */
function addTask(task: ShareTask): ShareTasksChange<string> {
  return (file: ShareTasksFile) => {
    if (file.tasks.length >= SHARE_TASK_LIMITS.tasks)
      return {
        refused: `A share holds at most ${SHARE_TASK_LIMITS.tasks} tasks.`,
      };
    if (file.tasks.some((each) => each.id === task.id))
      return { refused: "That task id is taken; try again." };
    return {
      file: { ...file, tasks: [...file.tasks, task] },
      result: task.title,
    };
  };
}

const SUMMARIES: Record<
  Exclude<ShareTaskCommand["field"], "create">,
  (title: string, command: ShareTaskCommand) => string
> = {
  offer: (title, command) =>
    `offered “${title}” to ${(command.value as Person).name}`,
  accept: (title) => `took over “${title}”`,
  decline: (title) => `declined “${title}”`,
  withdraw: (title) => `withdrew the offer of “${title}”`,
  help: (title) => `helps on “${title}”`,
  remove: (title) => `removed “${title}”`,
};

/** The share task commands over their ports; see the module note. */
export function createShareTaskCommands(ports: ShareTaskPorts) {
  const plain = (detail: unknown) =>
    detail instanceof Error ? detail.message : String(detail);

  async function create(
    command: Extract<ShareTaskCommand, { field: "create" }>,
    me: Person,
    host: ShareTasksHost,
  ): Promise<ShareTaskResult> {
    const at = command.entity;
    const known = ports.watch.current(at);
    if (known && known.file.tasks.length >= SHARE_TASK_LIMITS.tasks)
      return {
        id: command.id,
        state: "refused",
        detail: `A share holds at most ${SHARE_TASK_LIMITS.tasks} tasks.`,
      };
    const id = ports.newTaskId();
    const { title, body, repository } = command.value;
    const entry = {
      at: ports.now(),
      person: me,
      connectionId: at.connection_id,
      command: "share.task.create",
    };
    const changeId = await recordShareTask(ports.ledger(), {
      ...entry,
      summary: `${me.name} is creating “${title}”`,
    });
    let result: ShareTaskResult;
    let made = false;
    let keepWorktree = false;
    try {
      await addShareWorktree(host, repository, id);
      made = true;
      const update = await updateShareTasks(
        host,
        addTask({
          id,
          title,
          body,
          owner: me,
          helpers: [],
          branch: shareTaskBranch(id),
          worktree: shareTaskWorktree(id),
          revision: 0,
        }),
      );
      if (update.status === "written") {
        ports.watch.remember(at, update.version);
        result = { id: command.id, state: "stored", task_id: id };
      } else
        result = {
          id: command.id,
          state: "refused",
          detail: update.status === "refused" ? update.detail : KEPT_CHANGING,
        };
    } catch (error) {
      result = { id: command.id, state: "failed", detail: plain(error) };
      // A write that did not answer plainly may have landed: read again.
      if (made) {
        const after = await readShareTasks(host).catch(() => null);
        if (after?.file.tasks.some((task) => task.id === id)) {
          ports.watch.remember(at, after);
          result = { id: command.id, state: "stored", task_id: id };
        } else if (!after) {
          keepWorktree = true;
          ports.log(
            "A share task's worktree was kept: the tasks file could not be read to see whether the task was recorded.",
          );
        }
      }
    }
    // Only a task that is surely not in the file gives its worktree back.
    if (made && !keepWorktree && result.state !== "stored")
      await removeShareWorktree(host, repository, id).catch((error) =>
        ports.log(
          `A share task's worktree was not taken back: ${plain(error)}`,
        ),
      );
    await recordShareTask(ports.ledger(), {
      ...entry,
      id: changeId,
      summary:
        result.state === "stored"
          ? `${me.name} created “${title}” on branch ${shareTaskBranch(id)}`
          : `${me.name} did not create “${title}”: ${result.detail}`,
    }).catch((error) =>
      ports.log(`Share task history not settled: ${plain(error)}`),
    );
    if (result.state === "stored") ports.publish(at);
    return result;
  }

  async function edit(
    command: Exclude<ShareTaskCommand, { field: "create" }>,
    me: Person,
    host: ShareTasksHost,
  ): Promise<ShareTaskResult> {
    const at = command.entity;
    const taskId = at.task_id;
    // What the view showed must still be what World holds, before recording.
    const known = ports.watch.current(at);
    const shown = known?.file.tasks.find((task) => task.id === taskId);
    if (known && !shown)
      return {
        id: command.id,
        state: "refused",
        detail: GONE,
        task_id: taskId,
      };
    if (shown && String(shown.revision) !== command.expected)
      return {
        id: command.id,
        state: "refused",
        detail: CHANGED,
        task_id: taskId,
      };
    const title = shown?.title ?? taskId;
    const summary = SUMMARIES[command.field];
    const entry = {
      at: ports.now(),
      person: me,
      connectionId: at.connection_id,
      command: `share.task.${command.field}`,
    };
    const changeId = await recordShareTask(ports.ledger(), {
      ...entry,
      summary: `${me.name} ${summary(title, command)} (sending)`,
    });
    let result: ShareTaskResult;
    try {
      const update = await updateShareTasks(
        host,
        editTask(command, me, ports.now()),
      );
      if (update.status === "written") {
        ports.watch.remember(at, update.version);
        result = { id: command.id, state: "stored", task_id: taskId };
      } else
        result = {
          id: command.id,
          state: "refused",
          detail: update.status === "refused" ? update.detail : KEPT_CHANGING,
          task_id: taskId,
        };
    } catch (error) {
      result = {
        id: command.id,
        state: "failed",
        detail: plain(error),
        task_id: taskId,
      };
    }
    await recordShareTask(ports.ledger(), {
      ...entry,
      id: changeId,
      summary:
        result.state === "stored"
          ? `${me.name} ${summary(title, command)}`
          : `${me.name} did not get to: ${summary(title, command)}: ${result.detail}`,
    }).catch((error) =>
      ports.log(`Share task history not settled: ${plain(error)}`),
    );
    if (result.state === "stored") ports.publish(at);
    return result;
  }

  return {
    /** Check, record, write with compare-and-swap, publish; see the module note. */
    async submit(command: ShareTaskCommand): Promise<ShareTaskResult> {
      const host = admit(ports, command.entity);
      if (typeof host === "string")
        return { id: command.id, state: "refused", detail: host };
      const me = await ports.person();
      return command.field === "create"
        ? create(command, me, host)
        : edit(command, me, host);
    },
  };
}
