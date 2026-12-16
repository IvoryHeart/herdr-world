/**
 * Who may change a share task, and how (openspec share-world, D6; tasks 2.6
 * and 0.3): one owner; a handover sets the owner only when the person it was
 * offered to accepts, and only while no run is going; help is recorded as
 * help; only the owner, or a helper who chose to help, starts a run; one run
 * at a time. World applies these to the task it has just re-read before each
 * compare-and-swap write (`server/src/share/tasks/`), and
 * `quint/share-task-ownership.qnt` models the same rules.
 */

import {
  type Person,
  SHARE_TASK_LIMITS,
  type ShareTask,
  samePerson,
} from "./shareTasks";

/** A change to one task, by the person whose World asks for it. */
export type ShareTaskAction =
  | { kind: "offer"; to: Person; at: number }
  | { kind: "accept" }
  | { kind: "decline" }
  | { kind: "withdraw" }
  | { kind: "help" }
  | { kind: "remove" }
  /** Claim the task's one run before it starts (`help`: as a helper). */
  | { kind: "claim_run"; help: boolean; at: number; claim: string }
  /** Name the terminal the claimed run started in. */
  | {
      kind: "bind_run";
      startedAt: number;
      claim: string | undefined;
      terminal: string;
    }
  /** The run is over: its terminal ended, or its start failed. */
  | { kind: "end_run"; startedAt: number; claim: string | undefined };

/** The task after the change (null: removed), or why it is refused. */
export type ShareTaskOutcome = { task: ShareTask | null } | { refused: string };

/**
 * The refusal a handover meets while a run is going (spec wording).
 * @internal exported for its tests
 */
export const RUN_GOING = "The current run must finish or be stopped first.";

const refuse = (refused: string): ShareTaskOutcome => ({ refused });

/**
 * The refusal every change to a task still being created meets.
 * @internal exported for its tests
 */
export const STILL_CREATING =
  "This task is still being created; look again in a moment.";

const next = (
  task: ShareTask,
  change: Partial<ShareTask>,
): ShareTaskOutcome => ({
  task: { ...task, ...change, revision: task.revision + 1 },
});

/** The task without its offer: the key is gone, not undefined. */
function withoutOffer(task: ShareTask): ShareTask {
  const next = { ...task };
  delete next.offer;
  return next;
}

/**
 * Whether a bind or end names the very claim the task holds, by its
 * claimant: a later claim at the same time, or by someone else, is never it.
 */
const sameClaim = (
  run: NonNullable<ShareTask["run"]>,
  me: Person,
  action: { startedAt: number; claim: string | undefined },
) =>
  samePerson(run.by, me) &&
  run.startedAt === action.startedAt &&
  run.claim === action.claim;

/** The task without its run. */
function withoutRun(task: ShareTask): ShareTask {
  const next = { ...task };
  delete next.run;
  return next;
}

/**
 * Apply `action` by `me` to `task`. Pure: the caller re-reads the task
 * first and writes the outcome with compare-and-swap.
 */
export function applyShareTaskAction(
  task: ShareTask,
  me: Person,
  action: ShareTaskAction,
): ShareTaskOutcome {
  const owner = samePerson(task.owner, me);
  const helper = task.helpers.some((person) => samePerson(person, me));
  // Until its branch and worktree are made, a task is its owner's World's
  // attempt: nobody hands it over, helps or runs on it.
  if (task.creating) return refuse(STILL_CREATING);
  switch (action.kind) {
    case "offer":
      if (!owner) return refuse("Only the task's owner can hand it over.");
      if (samePerson(action.to, me))
        return refuse("You already own this task.");
      return next(task, { offer: { to: action.to, at: action.at } });
    case "accept":
      if (!task.offer || !samePerson(task.offer.to, me))
        return refuse("This task was not offered to you.");
      if (task.run) return refuse(RUN_GOING);
      return next(withoutOffer(task), {
        owner: me,
        helpers: task.helpers.filter((person) => !samePerson(person, me)),
      });
    case "decline":
      if (!task.offer || !samePerson(task.offer.to, me))
        return refuse("This task was not offered to you.");
      return next(withoutOffer(task), {});
    case "withdraw":
      if (!owner) return refuse("Only the task's owner can withdraw an offer.");
      if (!task.offer) return refuse("This task has no offer to withdraw.");
      return next(withoutOffer(task), {});
    case "help":
      if (owner) return refuse("You own this task; your runs are its own.");
      if (helper) return refuse("You already help on this task.");
      if (task.helpers.length >= SHARE_TASK_LIMITS.helpers)
        return refuse(
          `A task takes at most ${SHARE_TASK_LIMITS.helpers} helpers.`,
        );
      return next(task, { helpers: [...task.helpers, me] });
    case "remove":
      if (!owner) return refuse("Only the task's owner can remove it.");
      if (task.run) return refuse(RUN_GOING);
      return { task: null };
    case "claim_run":
      if (task.run)
        return refuse(
          `${task.run.by.name} is running this task; one run at a time.`,
        );
      if (owner)
        return next(task, {
          run: {
            by: me,
            help: false,
            startedAt: action.at,
            claim: action.claim,
          },
        });
      if (helper && action.help)
        return next(task, {
          run: {
            by: me,
            help: true,
            startedAt: action.at,
            claim: action.claim,
          },
        });
      return refuse(
        helper
          ? "Choose to help to start a run on this task."
          : "Only the task's owner starts runs on it, or a helper who chose to help.",
      );
    case "bind_run":
      if (!task.run || !sameClaim(task.run, me, action))
        return refuse("That run is no longer this task's run.");
      return next(task, { run: { ...task.run, terminal: action.terminal } });
    case "end_run":
      if (!task.run || !sameClaim(task.run, me, action))
        return refuse("That run is no longer this task's run.");
      return next(withoutRun(task), {});
  }
}

/** The changes a person makes by hand; runs are claimed by starting one. */
const USER_ACTIONS = [
  "offer",
  "accept",
  "decline",
  "withdraw",
  "help",
  "remove",
] as const;
export type ShareTaskUserAction = (typeof USER_ACTIONS)[number];

/** Someone other than any `me`: stands in for the recipient of a handover. */
const SOMEONE_ELSE: Person = { world: "someone-else", name: "Someone else" };

/**
 * The changes `me` may make to a task now: those the rules above do not
 * refuse for the task as published. Views offer exactly these; the service
 * checks them again against the task it re-reads before it writes.
 */
export function allowedShareTaskActions(
  task: ShareTask,
  me: Person,
): ShareTaskUserAction[] {
  const probes: Record<ShareTaskUserAction, ShareTaskAction> = {
    offer: { kind: "offer", to: SOMEONE_ELSE, at: 0 },
    accept: { kind: "accept" },
    decline: { kind: "decline" },
    withdraw: { kind: "withdraw" },
    help: { kind: "help" },
    remove: { kind: "remove" },
  };
  return USER_ACTIONS.filter(
    (kind) => !("refused" in applyShareTaskAction(task, me, probes[kind])),
  );
}
