/**
 * What a person may do about a task's run, from the same rules the service
 * applies when it claims the run (shared/shareTaskRules.ts) and from the
 * published task: the owner starts a run, a helper who chose to help starts
 * one as help, and only one run goes at a time.
 */
import { applyShareTaskAction } from "../../../../shared/shareTaskRules";
import type { Person, ShareTask } from "../../../../shared/shareTasks";

/** How this person may start a run: as the owner, or as a helper. */
export type RunWay = "start" | "help";

export type TaskRun = {
  /** How a run may be started now, or null when it may not. */
  way: RunWay | null;
  /** What the run is first told: the task's title and description. */
  prompt: string;
  /** The terminal the going run is in, once World recorded it. */
  terminal: string | null;
};

/** The longest first message a launch takes (server/src/rpc/core.ts). */
const PROMPT_LONGEST = 16_000;

const refused = (task: ShareTask, me: Person, help: boolean) =>
  "refused" in
  applyShareTaskAction(task, me, {
    kind: "claim_run",
    help,
    at: 0,
    claim: "probe000",
  });

/** Whether `me` may start a run on the task now, and how. */
function wayToRun(task: ShareTask, me: Person): RunWay | null {
  if (!refused(task, me, false)) return "start";
  return refused(task, me, true) ? null : "help";
}

/**
 * The first message of a run: the title, then the description if any.
 * @internal Tests read it without a list.
 */
export const promptOf = (task: Pick<ShareTask, "title" | "body">): string =>
  [task.title, task.body]
    .filter((part) => part.trim() !== "")
    .join("\n\n")
    .slice(0, PROMPT_LONGEST);

/** The run side of a task, for a list that is `ready` or not. */
export const taskRunOf = (
  task: ShareTask,
  me: Person,
  ready: boolean,
): TaskRun => ({
  way: ready ? wayToRun(task, me) : null,
  prompt: promptOf(task),
  terminal: task.run?.terminal ?? null,
});

/** The longest label a launch keeps (server/src/rpc/core.ts). */
const LABEL_LONGEST = 64;

/** The title as the run's terminal label, within what a launch keeps. */
export const runLabel = (title: string) => title.slice(0, LABEL_LONGEST);
