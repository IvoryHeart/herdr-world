/**
 * Runs bound to a share task (openspec share-world, D5, D6; task 2.6): a
 * `world.core.launch` on a shared container that names `share_task` starts
 * only if this World's person owns the task, or helps on it and launches as
 * help, and only if no run is recorded for the task (two accounts never run
 * one task at once). World claims the run in the tasks file with
 * compare-and-swap before anything starts, starts it in the task's worktree,
 * then names its terminal; a start that fails gives the claim back. A
 * terminal that could not be written is left to the watch, which writes it
 * on its next read. The run is cleared when its terminal ends (`watch.ts`);
 * a claim is given back only on evidence that nothing started. The token rule is
 * unchanged: the run uses this World's own token (`../run-env.ts`).
 */

import { applyShareTaskAction } from "../../../../shared/shareTaskRules";
import {
  type Person,
  SHARE_TASK_ID,
  type ShareTask,
} from "../../../../shared/shareTasks";
import { SharedRunRefused } from "../run-env";
import type { ShareTaskPorts } from "./commands";
import { plainError } from "../change";
import type { ShareHost } from "../state-file";
import type { ShareTarget } from "../target";
import { shareTasksFile } from "./file";
import { recordShareChange } from "../history";
import { randomName } from "../random-name";

/** A run World claimed on a task: where it starts, and how it settles. */
export type ShareTaskRunClaim = {
  /** The task's worktree, the run's working folder. */
  cwd: string;
  /** The run started in this core terminal. */
  started(terminal: string): Promise<void>;
  /** Nothing started: the claim is given back. */
  failed(reason: string): Promise<void>;
};

type RunPorts = Omit<ShareTaskPorts, "newTaskId">;

/** The task-bound runs over the same ports as the task commands. */
export function createShareTaskRuns(ports: RunPorts) {
  /** Change the claimed run's task; false when the file kept changing. */
  async function settle(
    host: ShareHost,
    at: ShareTarget,
    taskId: string,
    by: Person,
    action: Parameters<typeof applyShareTaskAction>[2],
  ) {
    const update = await shareTasksFile.update(host, (file) => {
      const task = file.tasks.find((each) => each.id === taskId);
      const outcome = task ? applyShareTaskAction(task, by, action) : null;
      if (!task || !outcome || "refused" in outcome)
        return {
          refused: outcome && "refused" in outcome ? outcome.refused : "gone",
        };
      const next: ShareTask | null = outcome.task;
      return {
        file: {
          ...file,
          tasks: file.tasks.map((each) =>
            each.id === taskId && next ? next : each,
          ),
        },
        result: null,
      };
    });
    if (update.status !== "conflict") ports.watch.remember(at, update.version);
    ports.publish(at);
    return update;
  }

  return {
    /**
     * Claim the task's one run for this World's person, or throw
     * `SharedRunRefused` with the reason: another host, a reconnected
     * container, an unknown task, someone else's task or a run going.
     */
    async claim(
      at: ShareTarget,
      taskId: unknown,
      help: boolean,
    ): Promise<ShareTaskRunClaim> {
      if (typeof taskId !== "string" || !SHARE_TASK_ID.test(taskId))
        throw new SharedRunRefused("Name a task of this share to run.");
      if (ports.generation(at.connection_id) !== at.generation)
        throw new SharedRunRefused("A task runs only in its shared container.");
      const host = ports.host(at.connection_id);
      if (!host)
        throw new SharedRunRefused("World cannot reach the shared container.");
      const me = await ports.person().catch((error) => {
        throw new SharedRunRefused(plainError(error));
      });
      const startedAt = ports.now();
      // This attempt's own claim: a bind or end of another never matches it.
      const claimId = randomName(16);
      const update = await shareTasksFile.update(host, (file) => {
        const task = file.tasks.find((each) => each.id === taskId);
        if (!task) return { refused: "That task no longer exists." };
        const outcome = applyShareTaskAction(task, me, {
          kind: "claim_run",
          help,
          at: startedAt,
          claim: claimId,
        });
        if ("refused" in outcome) return outcome;
        const claimed = outcome.task!;
        return {
          file: {
            ...file,
            tasks: file.tasks.map((each) =>
              each.id === taskId ? claimed : each,
            ),
          },
          result: claimed,
        };
      });
      if (update.status === "conflict")
        throw new SharedRunRefused(
          "The share's task list kept changing; look again and retry.",
        );
      if (update.status === "refused")
        throw new SharedRunRefused(update.detail);
      ports.watch.remember(at, update.version);
      ports.publish(at);
      const task = update.result;
      const asHelp = task.run?.help === true;
      const entry = {
        at: startedAt,
        person: me,
        connectionId: at.connection_id,
        command: "share.task.run",
      };
      const what = `${asHelp ? "helped on" : "ran"} “${task.title}”`;
      const changeId = await recordShareChange(ports.ledger(), {
        ...entry,
        summary: `${me.name} is starting a run: ${what}`,
      }).catch((error) => {
        ports.log(`Share run history not recorded: ${plainError(error)}`);
        return undefined;
      });
      const history = (summary: string) =>
        recordShareChange(ports.ledger(), {
          ...entry,
          ...(changeId ? { id: changeId } : {}),
          summary,
        }).catch((error) =>
          ports.log(`Share run history not settled: ${plainError(error)}`),
        );
      return {
        cwd: task.worktree,
        async started(terminal) {
          await history(`${me.name} ${what}`);
          const why = await settle(host, at, taskId, me, {
            kind: "bind_run",
            startedAt,
            claim: claimId,
            terminal,
          }).then(
            (update) =>
              update.status === "conflict" ? "the file kept changing" : null,
            plainError,
          );
          if (why === null) return;
          // The run is live: the watch names its terminal on its next read.
          ports.watch.bindLater(at, {
            taskId,
            by: me,
            startedAt,
            claim: claimId,
            terminal,
          });
          ports.log(`A share run's terminal is not recorded yet: ${why}`);
        },
        async failed(reason) {
          await history(
            `${me.name} did not start a run on “${task.title}”: ${reason}`,
          );
          await settle(host, at, taskId, me, {
            kind: "end_run",
            startedAt,
            claim: claimId,
          }).catch((error) =>
            ports.log(
              `A share run's claim was not given back: ${plainError(error)}`,
            ),
          );
        },
      };
    },
  };
}

export type ShareTaskRuns = ReturnType<typeof createShareTaskRuns>;

/**
 * The claim for a `world.core.launch` that names `share_task`, or null when
 * it names none. Throws `SharedRunRefused` when the host is not a shared
 * container, the share's tasks are not available here, or the claim is
 * refused.
 */
export async function claimShareTaskRun(
  service: { runs: ShareTaskRuns } | null | undefined,
  launch: {
    sharedHost: boolean;
    at: ShareTarget;
    taskId: unknown;
    help: boolean;
  },
): Promise<ShareTaskRunClaim | null> {
  if (launch.taskId === undefined) return null;
  if (!launch.sharedHost || !service)
    throw new SharedRunRefused("A task runs only in its shared container.");
  return service.runs.claim(launch.at, launch.taskId, launch.help);
}

/** Settle a claim with the launch's outcome: its terminal, or why it failed. */
export async function settleShareTaskRun(
  claim: ShareTaskRunClaim | null,
  outcome: {
    status: string;
    terminal_id?: string;
    held_terminal?: string;
    message?: string;
  },
): Promise<void> {
  if (!claim) return;
  if (outcome.terminal_id) return claim.started(outcome.terminal_id);
  // A terminal that may still live keeps the claim, bound to it, until the
  // watch sees it end: nobody else starts in that worktree meanwhile.
  if (outcome.held_terminal) return claim.started(outcome.held_terminal);
  // An uncertain start keeps its claim unbound: no snapshot is evidence that
  // nothing started, so only a later settle of this claim gives it back.
  if (outcome.status === "failed")
    return claim.failed(outcome.message ?? "the start failed");
}
