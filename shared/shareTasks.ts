/**
 * A share's task list (openspec share-world, D2, D4, D6; tasks 2.5 and 2.6):
 * the tasks file the shared container owns, and the task list World derives
 * from it and publishes in `world.snapshot` as `share_tasks`. One definition
 * for the file World reads and writes in the container
 * (`server/src/share/tasks/`) and for the published value every view and the
 * CLI only display. Both parsers refuse what they do not recognise: the file
 * plainly, with the reason, and a published value by dropping it.
 */

/** Bounds of one tasks file: a longer file or field is refused, never cut. */
export const SHARE_TASK_LIMITS = {
  tasks: 64,
  title: 120,
  body: 4000,
  name: 64,
  helpers: 8,
  /** The whole file, in bytes, as World reads it. */
  fileBytes: 512 * 1024,
} as const;

/** The tasks file's format version. */
const SHARE_TASKS_VERSION = 1;

/** Where every task's worktree lives in the shared container (D4). */
export const SHARE_TASKS_ROOT = "/workspace/tasks";

/** A task id: World makes it, and it names the task's branch and worktree. */
export const SHARE_TASK_ID = /^t-[a-z0-9]{8}$/;

/** A World's identity in a share: World's own key, never a path or host. */
const WORLD_KEY = /^[a-z0-9]{8,64}$/;

/**
 * A person in a share: the World they use and the name it shows. Until the
 * Tailscale identity lands (task 3.2) both come from World's own identity
 * (`server/src/share/tasks/person.ts`); two people are the same person
 * exactly when their World is the same.
 */
export type Person = { world: string; name: string };

/** A handover waiting for the person it was offered to (D6). */
type ShareTaskOffer = { to: Person; at: number };

/**
 * The run going on a task: who started it, whether as help, the core
 * terminal it runs in once started, and when it was claimed. A claim with
 * no terminal is a start still under way.
 */
export type ShareTaskRun = {
  by: Person;
  help: boolean;
  terminal?: string;
  startedAt: number;
};

/** One task: its owner, a pending handover, its helpers and its run. */
export type ShareTask = {
  id: string;
  title: string;
  body: string;
  owner: Person;
  offer?: ShareTaskOffer;
  helpers: Person[];
  /** `share/<id>`: the task's own branch (D4). */
  branch: string;
  /** `/workspace/tasks/<id>`: the task's own worktree (D4). */
  worktree: string;
  run?: ShareTaskRun;
  /** Raised by every change to this task; a command names the one it saw. */
  revision: number;
};

/** The tasks file: its version, its own revision and the tasks. */
export type ShareTasksFile = {
  version: typeof SHARE_TASKS_VERSION;
  revision: number;
  tasks: ShareTask[];
};

/** The published task list of one shared container's connection. */
export type ShareTasksAt = {
  connection_id: string;
  generation: number;
  /**
   * `ready`: read; `reading`: the first read of this generation is under
   * way; `unavailable`: the last read failed, so `tasks` are the last ones
   * read (possibly none), stale, and nothing may be started from them.
   */
  state: "ready" | "reading" | "unavailable";
  /** When the tasks shown were read; null before the first read. */
  as_of: number | null;
  /** The file's revision as read; null when no file was read yet. */
  revision: number | null;
  tasks: ShareTask[];
  reason?: string;
};

/** What World publishes as `share_tasks`: this World's person and each list. */
export type WorldShareTasks = { me: Person; hosts: ShareTasksAt[] };

/** A tasks file World refuses, with one plain sentence saying why. */
export class ShareTasksFileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ShareTasksFileError";
  }
}

/** The branch a task's work leaves on. */
export const shareTaskBranch = (id: string) => `share/${id}`;

/** The worktree a task's runs start in. */
export const shareTaskWorktree = (id: string) => `${SHARE_TASKS_ROOT}/${id}`;

/** Whether two people are the same person: the same World. */
export const samePerson = (a: Person, b: Person) => a.world === b.world;

type Fields = Record<string, unknown>;

const fields = (value: unknown): Fields | null =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Fields)
    : null;

/** C0 controls, DEL, C1 controls and bidirectional overrides. */
const CONTROL = /[\u0000-\u001f\u007f-\u009f‪-‮⁦-⁩]/u;
/** The same, except a line break and a tab, which a body may hold. */
const BODY_CONTROL = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f‪-‮⁦-⁩]/u;

const line = (value: unknown, limit: number): value is string =>
  typeof value === "string" &&
  value.trim().length > 0 &&
  [...value].length <= limit &&
  !CONTROL.test(value);

const counter = (value: unknown): value is number =>
  Number.isSafeInteger(value) && (value as number) >= 0;

/** A task's title as a person typed it: trimmed, one line, bounded. */
export function shareTaskTitle(value: unknown): string | null {
  const title = typeof value === "string" ? value.trim() : "";
  return line(title, SHARE_TASK_LIMITS.title) ? title : null;
}

/** A task's body as a person typed it: lines and tabs kept, bounded. */
export function shareTaskBody(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const body = value.trim();
  return [...body].length <= SHARE_TASK_LIMITS.body && !BODY_CONTROL.test(body)
    ? body
    : null;
}

/** A person, or null when either field is missing or not one of its forms. */
export function parsePerson(value: unknown): Person | null {
  const item = fields(value);
  return item &&
    typeof item.world === "string" &&
    WORLD_KEY.test(item.world) &&
    line(item.name, SHARE_TASK_LIMITS.name)
    ? { world: item.world, name: item.name }
    : null;
}

function parseOffer(value: unknown): ShareTaskOffer | null {
  const item = fields(value);
  const to = parsePerson(item?.to);
  return to && counter(item?.at) ? { to, at: item.at } : null;
}

function parseRun(value: unknown): ShareTaskRun | null {
  const item = fields(value);
  const by = parsePerson(item?.by);
  if (
    !item ||
    !by ||
    typeof item.help !== "boolean" ||
    !counter(item.startedAt)
  )
    return null;
  if (item.terminal === undefined)
    return { by, help: item.help, startedAt: item.startedAt };
  return line(item.terminal, 256)
    ? {
        by,
        help: item.help,
        terminal: item.terminal,
        startedAt: item.startedAt,
      }
    : null;
}

/** Why a task is not one, or the task. */
function parseTask(value: unknown): ShareTask | string {
  const item = fields(value);
  if (!item) return "a task is not an object";
  const { id } = item;
  if (typeof id !== "string" || !SHARE_TASK_ID.test(id))
    return "a task has no valid id";
  const title = shareTaskTitle(item.title);
  const body = shareTaskBody(item.body);
  const owner = parsePerson(item.owner);
  if (title === null || title !== item.title)
    return `task ${id} has no valid title`;
  if (body === null || body !== item.body)
    return `task ${id} has no valid body`;
  if (!owner) return `task ${id} has no valid owner`;
  // A task's branch and worktree are its own: a file that points a task
  // anywhere else would start runs there.
  if (
    item.branch !== shareTaskBranch(id) ||
    item.worktree !== shareTaskWorktree(id)
  )
    return `task ${id} names another branch or worktree`;
  if (
    !Array.isArray(item.helpers) ||
    item.helpers.length > SHARE_TASK_LIMITS.helpers
  )
    return `task ${id} has no valid helpers`;
  const helpers = item.helpers.map(parsePerson);
  if (helpers.some((helper) => !helper))
    return `task ${id} has a helper that is not a person`;
  const offer = item.offer === undefined ? undefined : parseOffer(item.offer);
  const run = item.run === undefined ? undefined : parseRun(item.run);
  if (offer === null) return `task ${id} has no valid offer`;
  if (run === null) return `task ${id} has no valid run`;
  if (!counter(item.revision)) return `task ${id} has no valid revision`;
  return {
    id,
    title,
    body,
    owner,
    ...(offer ? { offer } : {}),
    helpers: helpers.filter((helper): helper is Person => helper !== null),
    branch: item.branch,
    worktree: item.worktree,
    ...(run ? { run } : {}),
    revision: item.revision,
  };
}

/**
 * The tasks file read from the container, or a `ShareTasksFileError` saying
 * plainly why World refuses it: not JSON, another version, too large, too
 * many tasks, a repeated id or any field outside its form or bound.
 */
export function parseShareTasksFile(text: string): ShareTasksFile {
  if (new TextEncoder().encode(text).length > SHARE_TASK_LIMITS.fileBytes)
    throw new ShareTasksFileError("The share's tasks file is too large.");
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new ShareTasksFileError("The share's tasks file is not JSON.");
  }
  const item = fields(value);
  if (item?.version !== SHARE_TASKS_VERSION)
    throw new ShareTasksFileError(
      "The share's tasks file is not a version World reads.",
    );
  if (!counter(item.revision) || !Array.isArray(item.tasks))
    throw new ShareTasksFileError(
      "The share's tasks file has no revision or task list.",
    );
  if (item.tasks.length > SHARE_TASK_LIMITS.tasks)
    throw new ShareTasksFileError(
      `The share's tasks file holds more than ${SHARE_TASK_LIMITS.tasks} tasks.`,
    );
  const tasks: ShareTask[] = [];
  for (const entry of item.tasks) {
    const task = parseTask(entry);
    if (typeof task === "string")
      throw new ShareTasksFileError(
        `The share's tasks file is refused: ${task}.`,
      );
    if (tasks.some((other) => other.id === task.id))
      throw new ShareTasksFileError(
        `The share's tasks file is refused: task ${task.id} appears twice.`,
      );
    tasks.push(task);
  }
  return { version: SHARE_TASKS_VERSION, revision: item.revision, tasks };
}

/** The file World writes: the same form the parser reads back. */
export function serializeShareTasksFile(file: ShareTasksFile): string {
  return `${JSON.stringify(file, null, 2)}\n`;
}

/** An empty task list: what a share holds before its first task. */
export const emptyShareTasksFile = (): ShareTasksFile => ({
  version: SHARE_TASKS_VERSION,
  revision: 0,
  tasks: [],
});

const STATES = new Set<unknown>(["ready", "reading", "unavailable"]);

function parseTasksAt(value: unknown): ShareTasksAt | null {
  const item = fields(value);
  if (
    !item ||
    typeof item.connection_id !== "string" ||
    !counter(item.generation) ||
    !STATES.has(item.state) ||
    !(item.as_of === null || counter(item.as_of)) ||
    !(item.revision === null || counter(item.revision)) ||
    !Array.isArray(item.tasks)
  )
    return null;
  const tasks = item.tasks.map(parseTask);
  if (tasks.some((task) => typeof task === "string")) return null;
  return {
    connection_id: item.connection_id,
    generation: item.generation,
    state: item.state as ShareTasksAt["state"],
    as_of: item.as_of,
    revision: item.revision,
    tasks: tasks.filter((task): task is ShareTask => typeof task !== "string"),
    ...(typeof item.reason === "string" ? { reason: item.reason } : {}),
  };
}

/** The published `share_tasks`, or null when it is absent or malformed. */
export function parseWorldShareTasks(value: unknown): WorldShareTasks | null {
  const item = fields(value);
  const me = parsePerson(item?.me);
  if (!item || !me || !Array.isArray(item.hosts)) return null;
  const hosts = item.hosts.map(parseTasksAt);
  return hosts.every((host) => host !== null)
    ? { me, hosts: hosts.filter((host): host is ShareTasksAt => host !== null) }
    : null;
}

/** The task list World published for one connection, if any. */
export const shareTasksOf = (
  published: WorldShareTasks | null | undefined,
  connectionId: string,
): ShareTasksAt | undefined =>
  published?.hosts.find((host) => host.connection_id === connectionId);
