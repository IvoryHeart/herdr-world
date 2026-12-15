/**
 * Making a share task as one attempt World can always settle (openspec
 * share-world, D4; task 2.5). Git may make a task's branch and worktree and
 * then lose its answer, and World may stop before it records the task, so:
 *
 * 1. The attempt is written into the tasks file first, as the task marked
 *    `creating` with the repository it comes from, before git runs.
 * 2. git makes `share/<id>` and `/workspace/tasks/<id>` for that id.
 * 3. The mark is taken off with compare-and-swap, only from that very task,
 *    still being created and owned by this World's person.
 *
 * When any step's answer is lost, this World settles the attempt itself, at
 * once or on a later read of the tasks file (also after it restarted): it
 * asks git what exists for that id, finishes the task when both exist, and
 * otherwise takes back only that id's branch and worktree and then the
 * entry. A take-back git refuses keeps the entry, so it is tried again on
 * the next read and never forgotten. Another World never settles it.
 */

import {
  type Person,
  type ShareTask,
  type ShareTasksFile,
  samePerson,
} from "../../../../shared/shareTasks";
import { plainError } from "../change";
import type { ShareHost } from "../state-file";
import { type ShareTarget, targetKey } from "../target";
import { type ShareTasksVersion, shareTasksFile } from "./file";
import { checkShareWorktree, removeShareWorktree } from "./worktree";

/** How an attempt ended when World settled it. */
type Settled = "finished" | "removed";

export type TaskAttemptPorts = {
  watch: { remember(target: ShareTarget, version: ShareTasksVersion): void };
  log(message: string): void;
};

/**
 * The task without its creation mark, at the revision it was made at:
 * nothing could change it while it was being created.
 */
function created(task: ShareTask): ShareTask {
  const next = { ...task };
  delete next.creating;
  return next;
}

export function createTaskAttempts(ports: TaskAttemptPorts) {
  /** Attempts this World is making now: a read never settles those. */
  const making = new Set<string>();
  const keyOf = (at: ShareTarget, id: string) => `${targetKey(at)}${id}`;

  /** The file as it is now, remembered as World's observation. */
  async function reread(at: ShareTarget, host: ShareHost) {
    const read = await shareTasksFile.read(host);
    ports.watch.remember(at, read);
    return read.file;
  }

  /**
   * Change only this World's own attempt `id`, still being created; true
   * once the file shows the change (`done`), also after a lost answer.
   */
  async function change(
    at: ShareTarget,
    host: ShareHost,
    me: Person,
    id: string,
    next: (task: ShareTask, file: ShareTasksFile) => ShareTask[],
    done: (task: ShareTask | undefined) => boolean,
  ): Promise<boolean> {
    try {
      const update = await shareTasksFile.update(host, (file) => {
        const task = file.tasks.find((each) => each.id === id);
        if (!task?.creating || !samePerson(task.owner, me))
          return { refused: "That attempt is settled already." };
        return { file: { ...file, tasks: next(task, file) }, result: null };
      });
      if (update.status === "conflict") return false;
      ports.watch.remember(at, update.version);
      if (update.status === "written") return true;
    } catch {
      // The write may have landed: what the file shows decides.
    }
    const file = await reread(at, host);
    return done(file.tasks.find((each) => each.id === id));
  }

  const finish = (at: ShareTarget, host: ShareHost, me: Person, id: string) =>
    change(
      at,
      host,
      me,
      id,
      (task, file) =>
        file.tasks.map((each) => (each === task ? created(task) : each)),
      (task) => task !== undefined && !task.creating,
    );
  const drop = (at: ShareTarget, host: ShareHost, me: Person, id: string) =>
    change(
      at,
      host,
      me,
      id,
      (task, file) => file.tasks.filter((each) => each !== task),
      (task) => task === undefined,
    );

  /** Settle one attempt from what git holds for it; throws to try again. */
  async function settle(
    at: ShareTarget,
    host: ShareHost,
    me: Person,
    task: Pick<ShareTask, "id"> & { creating: { repository: string } },
  ): Promise<Settled | null> {
    const { repository } = task.creating;
    const state = await checkShareWorktree(host, repository, task.id);
    if (state === "complete")
      return (await finish(at, host, me, task.id)) ? "finished" : null;
    if (state === "partial")
      await removeShareWorktree(host, repository, task.id);
    return (await drop(at, host, me, task.id)) ? "removed" : null;
  }

  return {
    /**
     * Make `task` (marked `creating`) as one attempt; resolves with how it
     * ended: stored, or why not and whether World still settles it.
     */
    async make(
      at: ShareTarget,
      host: ShareHost,
      me: Person,
      task: ShareTask & { creating: { repository: string } },
      add: (task: ShareTask) => Parameters<typeof shareTasksFile.update>[1],
      makeWorktree: () => Promise<void>,
    ): Promise<
      { state: "stored" } | { state: "refused" | "failed"; detail: string }
    > {
      const key = keyOf(at, task.id);
      making.add(key);
      const later = "World settles this attempt on its next look.";
      try {
        try {
          const recorded = await shareTasksFile.update(host, add(task));
          if (recorded.status !== "written")
            return {
              state: "refused",
              detail:
                recorded.status === "refused"
                  ? recorded.detail
                  : "The share's task list kept changing; look again and retry.",
            };
          ports.watch.remember(at, recorded.version);
        } catch (error) {
          // The attempt may have been written: git runs only once it shows.
          const file = await reread(at, host).catch(() => null);
          if (!file?.tasks.some((each) => each.id === task.id))
            return {
              state: "failed",
              detail: `${plainError(error)}${file ? "" : ` ${later}`}`,
            };
        }
        let why: string | null = null;
        try {
          await makeWorktree();
        } catch (error) {
          why = plainError(error);
        }
        const settled = await (why === null
          ? finish(at, host, me, task.id).then((done) =>
              done ? "finished" : null,
            )
          : settle(at, host, me, task)
        ).catch((error) => {
          ports.log(
            `A share task attempt is not settled: ${plainError(error)}`,
          );
          return null;
        });
        if (settled === "finished") return { state: "stored" };
        const detail = why ?? "World could not record the task.";
        return {
          state: "failed",
          detail: settled === "removed" ? detail : `${detail} ${later}`,
        };
      } finally {
        making.delete(key);
      }
    },

    /**
     * Settle this World's own attempts a read shows and none of its commands
     * is making now; returns the version World holds after.
     */
    async settleRead(
      at: ShareTarget,
      host: ShareHost,
      me: Person,
      read: ShareTasksVersion,
    ): Promise<ShareTasksVersion> {
      const mine = read.file.tasks.filter(
        (task): task is ShareTask & { creating: { repository: string } } =>
          task.creating !== undefined &&
          samePerson(task.owner, me) &&
          !making.has(keyOf(at, task.id)),
      );
      if (!mine.length) return read;
      for (const task of mine)
        await settle(at, host, me, task).catch((error) =>
          ports.log(
            `A share task attempt is not settled yet; World tries again: ${plainError(error)}`,
          ),
        );
      return shareTasksFile.read(host);
    },
  };
}

export type TaskAttempts = ReturnType<typeof createTaskAttempts>;
