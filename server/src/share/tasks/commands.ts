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

import { fields } from "../../../../shared/shareFields";
import { shareRepositoryName } from "../../../../shared/shareRepository";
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
import {
  admitShareTarget,
  makeShareChange,
  plainError,
  type ShareChangeOutcome,
  type ShareChangePorts,
} from "../change";
import { recordShareChange } from "../history";
import type { ShareFileChange, ShareHost } from "../state-file";
import { parseShareTarget, type ShareTarget } from "../target";
import { shareTasksFile } from "./file";
import type { ShareTaskWatch } from "./watch";
import { addShareWorktree, removeShareWorktree } from "./worktree";

type ListEntity = ShareTarget & { kind: "share_tasks" };
type TaskEntity = ShareTarget & { kind: "share_task"; task_id: string };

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

export type ShareTaskResult = ShareChangeOutcome & {
  id: string;
  /** The task the command made or changed. */
  task_id?: string;
};

const INVALID = "That share task command is not valid.";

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
  const at = parseShareTarget(entity);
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

export type ShareTaskPorts = ShareChangePorts & {
  /** A fresh task id (`t-` and eight lowercase letters or digits). */
  newTaskId(): string;
  /** The task lists World holds; a write is remembered as its observation. */
  watch: Pick<ShareTaskWatch, "current" | "remember" | "bindLater">;
};

const CHANGED = "This task changed since you looked; look again.";
const GONE = "That task no longer exists.";
const KEPT_CHANGING =
  "The share's task list kept changing; look again and retry.";

type ShareTasksChange = ShareFileChange<ShareTasksFile, string>;

/** The one task a change edits, re-checked against what the view showed. */
function editTask(
  command: Exclude<ShareTaskCommand, { field: "create" }>,
  me: Person,
  now: number,
): ShareTasksChange {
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
function addTask(task: ShareTask): ShareTasksChange {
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
  async function create(
    command: Extract<ShareTaskCommand, { field: "create" }>,
    me: Person,
    host: ShareHost,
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
    const changeId = await recordShareChange(ports.ledger(), {
      ...entry,
      summary: `${me.name} is creating “${title}”`,
    });
    let result: ShareTaskResult;
    let made = false;
    let keepWorktree = false;
    try {
      await addShareWorktree(host, repository, id);
      made = true;
      const update = await shareTasksFile.update(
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
      result = { id: command.id, state: "failed", detail: plainError(error) };
      // A write that did not answer plainly may have landed: read again.
      if (made) {
        const after = await shareTasksFile.read(host).catch(() => null);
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
          `A share task's worktree was not taken back: ${plainError(error)}`,
        ),
      );
    await recordShareChange(ports.ledger(), {
      ...entry,
      id: changeId,
      summary:
        result.state === "stored"
          ? `${me.name} created “${title}” on branch ${shareTaskBranch(id)}`
          : `${me.name} did not create “${title}”: ${result.detail}`,
    }).catch((error) =>
      ports.log(`Share task history not settled: ${plainError(error)}`),
    );
    if (result.state === "stored") ports.publish(at);
    return result;
  }

  async function edit(
    command: Exclude<ShareTaskCommand, { field: "create" }>,
    me: Person,
    host: ShareHost,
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
    const what = SUMMARIES[command.field](shown?.title ?? taskId, command);
    const outcome = await makeShareChange<ShareTasksFile>(ports, {
      at,
      person: me,
      command: `share.task.${command.field}`,
      what,
      write: () =>
        shareTasksFile.update(host, editTask(command, me, ports.now())),
      remember: (version) => ports.watch.remember(at, version),
    });
    return { id: command.id, ...outcome, task_id: taskId };
  }

  return {
    /** Check, record, write with compare-and-swap, publish; see the module note. */
    async submit(command: ShareTaskCommand): Promise<ShareTaskResult> {
      const host = admitShareTarget(ports, command.entity);
      if (typeof host === "string")
        return { id: command.id, state: "refused", detail: host };
      const me = await ports.person();
      // Once more just before anything reaches the container: one replaced
      // while World read the person is another generation (R2-C2).
      const still = admitShareTarget(ports, command.entity);
      if (typeof still === "string")
        return { id: command.id, state: "refused", detail: still };
      return command.field === "create"
        ? create(command, me, host)
        : edit(command, me, host);
    },
  };
}
