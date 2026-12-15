/**
 * A share's tasks as views and the CLI show them (openspec share-world, task
 * 2.6): read only from the published `share_tasks` and this World's published
 * person, so whether a task is yours, offered to you or helped on by you is
 * the same everywhere. Nothing here is derived from anything else.
 */

import {
  type Person,
  type ShareTask,
  type ShareTasksAt,
  samePerson,
} from "./shareTasks";

/** One task as a row: its people by name, and how this World's person relates. */
export type ShareTaskRow = {
  id: string;
  title: string;
  owner: string;
  mine: boolean;
  /** The person a handover waits for, by name. */
  offeredTo: string | null;
  offeredToMe: boolean;
  helpers: string[];
  helping: boolean;
  /** Who runs it now, by name, and whether as help. */
  running: { by: string; help: boolean; mine: boolean } | null;
  branch: string;
  revision: number;
  /** Its branch and worktree are still being made: nobody can act on it yet. */
  creating: boolean;
};

/** The rows of one task, for one viewer. */
function shareTaskRow(task: ShareTask, me: Person): ShareTaskRow {
  return {
    id: task.id,
    title: task.title,
    owner: task.owner.name,
    mine: samePerson(task.owner, me),
    offeredTo: task.offer?.to.name ?? null,
    offeredToMe: task.offer ? samePerson(task.offer.to, me) : false,
    helpers: task.helpers.map((helper) => helper.name),
    helping: task.helpers.some((helper) => samePerson(helper, me)),
    running: task.run
      ? {
          by: task.run.by.name,
          help: task.run.help,
          mine: samePerson(task.run.by, me),
        }
      : null,
    branch: task.branch,
    revision: task.revision,
    creating: task.creating !== undefined,
  };
}

/** Every task of a published list as rows, in the file's order. */
export const shareTaskRows = (list: ShareTasksAt, me: Person): ShareTaskRow[] =>
  list.tasks.map((task) => shareTaskRow(task, me));

/** One line for a row: title, owner, handover, helpers and run. */
export function shareTaskLine(row: ShareTaskRow): string {
  return [
    `${row.title} — ${row.owner}${row.mine ? " (you)" : ""}`,
    ...(row.creating ? ["being created"] : []),
    ...(row.offeredTo
      ? [`offered to ${row.offeredTo}${row.offeredToMe ? " (you)" : ""}`]
      : []),
    ...(row.helpers.length ? [`helpers: ${row.helpers.join(", ")}`] : []),
    ...(row.running
      ? [`running: ${row.running.by}${row.running.help ? " helping" : ""}`]
      : []),
  ].join(" · ");
}

/** What a list's state means for a person, or null when it is ready. */
export function shareTasksNotice(
  list: Pick<ShareTasksAt, "state" | "reason">,
): string | null {
  if (list.state === "reading") return "Reading the share's tasks…";
  if (list.state === "unavailable")
    return `${list.reason ?? "The share's tasks could not be read."} Shown as last read; nothing can be started from them.`;
  return null;
}

/**
 * The people a handover can go to: those this share's published tasks already
 * name (owners, helpers, offers and runs), other than `me`, once each.
 */
export function shareTaskPeople(list: ShareTasksAt, me: Person): Person[] {
  const named = list.tasks.flatMap((task) => [
    task.owner,
    ...(task.offer ? [task.offer.to] : []),
    ...task.helpers,
    ...(task.run ? [task.run.by] : []),
  ]);
  const seen = new Set<string>();
  return named.filter((person) => {
    if (samePerson(person, me) || seen.has(person.world)) return false;
    seen.add(person.world);
    return true;
  });
}
