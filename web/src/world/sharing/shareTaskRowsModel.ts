/**
 * A shared container's task list as the navigator shows it (openspec
 * share-world, task 2.6): read only from World's published `share_tasks` and
 * this World's published person, never derived here (shared/shareTaskRows.ts).
 * What a person may do to each task comes from the same rules the service
 * applies (shared/shareTaskRules.ts), and only while the list is ready.
 */

import {
  type ShareTaskRow,
  shareTaskPeople,
  shareTaskRows,
  shareTasksNotice,
} from "../../../../shared/shareTaskRows";
import {
  allowedShareTaskActions,
  type ShareTaskUserAction,
} from "../../../../shared/shareTaskRules";
import {
  type Person,
  samePerson,
  shareTasksOf,
  type WorldShareTasks,
} from "../../../../shared/shareTasks";
import { type TaskRun, taskRunOf } from "./shareRunModel";

/** The container and generation a command names. */
export type ShareTasksTarget = { connection_id: string; generation: number };

/** What a host shows under it: the notice and tasks, or null when not shared. */
export type ShareTaskList = {
  notice: string | null;
  rows: ShareTaskRow[];
  /** The changes this World's person may make to each task, by task id. */
  actions: ReadonlyMap<string, ShareTaskUserAction[]>;
  /** The people a handover can go to: those the tasks and the share name. */
  people: Person[];
  /** How each task's run may be started and where a going one is, by task id. */
  runs: ReadonlyMap<string, TaskRun>;
  target: ShareTasksTarget;
  /** Whether changes can be made: only a list that was read and is current. */
  ready: boolean;
};

/**
 * People a handover can go to: those the tasks name, then the share's own
 * members, never this World's person and each once.
 */
function recipientsOf(
  named: readonly Person[],
  members: readonly Person[],
  me: Person,
): Person[] {
  const seen = new Set<string>();
  return [...named, ...members].filter((person) => {
    if (samePerson(person, me) || seen.has(person.world)) return false;
    seen.add(person.world);
    return true;
  });
}

/**
 * The list World published for a connection, for this World's person.
 * `members` are the people the container's shares name (`shareMembers`).
 */
export function shareTaskListOf(
  published: WorldShareTasks | undefined,
  connectionId: string,
  members: readonly Person[] = [],
): ShareTaskList | null {
  const list = shareTasksOf(published, connectionId);
  if (!published || !list) return null;
  const ready = list.state === "ready";
  const rows = shareTaskRows(list, published.me);
  return {
    notice: shareTasksNotice(list),
    rows,
    actions: new Map(
      list.tasks.map((task) => [
        task.id,
        ready ? allowedShareTaskActions(task, published.me) : [],
      ]),
    ),
    people: recipientsOf(
      shareTaskPeople(list, published.me),
      members,
      published.me,
    ),
    runs: new Map(
      list.tasks.map((task) => [task.id, taskRunOf(task, published.me, ready)]),
    ),
    target: { connection_id: list.connection_id, generation: list.generation },
    ready,
  };
}
