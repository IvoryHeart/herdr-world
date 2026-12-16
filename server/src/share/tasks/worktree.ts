/**
 * Each task's own branch and worktree in the shared container (openspec
 * share-world, D4): `git worktree add -b share/<task> /workspace/tasks/<task>`
 * from the repository copied in at `/workspace/<repository>`, at its current
 * commit. Work leaves the container only through that branch. The script is
 * fixed text; the repository name and task id arrive on standard input and
 * are checked here first, so nothing a person typed is part of a shell string.
 */

import { shareRepositoryName } from "../../../../shared/shareRepository";
import { SHARE_TASK_ID, SHARE_TASKS_ROOT } from "../../../../shared/shareTasks";
import type { ShareHost } from "../state-file";

/** A worktree World could not make, with the reason for the person. */
class ShareWorktreeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ShareWorktreeError";
  }
}

const TIMEOUT_MS = 60_000;

const READ_INPUT = ["set -eu", "IFS= read -r repo", "IFS= read -r id"];

/**
 * Prints `created`, `no-repository`, or `failed` and git's first line.
 * @internal exported for the container fake in its tests
 */
export const SHARE_WORKTREE_ADD_SCRIPT = [
  ...READ_INPUT,
  'r="/workspace/$repo"',
  'git -C "$r" rev-parse --git-dir >/dev/null 2>&1 || { echo no-repository; exit 0; }',
  `mkdir -p '${SHARE_TASKS_ROOT}'`,
  `if out=$(git -C "$r" worktree add -b "share/$id" "${SHARE_TASKS_ROOT}/$id" HEAD 2>&1); then echo created`,
  'else echo failed; printf "%s\\n" "$out" | head -n 1; fi',
].join("\n");

/** Sets `b` and `t`: whether the attempt's branch, and its worktree on it, exist. */
const LOOK = [
  'r="/workspace/$repo"',
  `w="${SHARE_TASKS_ROOT}/$id"`,
  "look() {",
  '  b=no; git -C "$r" rev-parse --verify --quiet "refs/heads/share/$id" >/dev/null 2>&1 && b=yes',
  '  t=no; [ "$(git -C "$w" rev-parse --abbrev-ref HEAD 2>/dev/null || true)" = "share/$id" ] && t=yes',
  // A look that found nothing is no failure under `set -e`.
  "  :",
  "}",
  "look",
];

/**
 * Takes back the worktree and branch of one task attempt that was never
 * written; prints `removed`, or `failed` while either is still there.
 * @internal exported for the container fake in its tests
 */
export const SHARE_WORKTREE_REMOVE_SCRIPT = [
  ...READ_INPUT,
  ...LOOK,
  'git -C "$r" worktree remove --force "$w" >/dev/null 2>&1 || true',
  'git -C "$r" worktree prune >/dev/null 2>&1 || true',
  'git -C "$r" branch -D "share/$id" >/dev/null 2>&1 || true',
  "look",
  'if [ "$b" = no ] && [ ! -e "$w" ]; then echo removed; else echo failed; fi',
].join("\n");

/**
 * What git holds of one task attempt: `complete` (its branch, with its
 * worktree on it), `absent` (neither) or `partial`.
 * @internal exported for the container fake in its tests
 */
export const SHARE_WORKTREE_CHECK_SCRIPT = [
  ...READ_INPUT,
  ...LOOK,
  'if [ "$b" = yes ] && [ "$t" = yes ]; then echo complete',
  'elif [ "$b" = no ] && [ ! -e "$w" ]; then echo absent',
  "else echo partial; fi",
].join("\n");

const input = (repository: string, taskId: string) => {
  if (!shareRepositoryName(repository) || !SHARE_TASK_ID.test(taskId))
    throw new ShareWorktreeError("That repository or task id is not valid.");
  return `${repository}\n${taskId}\n`;
};

/** Make the task's branch and worktree; throws with the reason if it can't. */
export async function addShareWorktree(
  host: ShareHost,
  repository: string,
  taskId: string,
): Promise<void> {
  const { code, stdout } = await host.runInput(
    SHARE_WORKTREE_ADD_SCRIPT,
    input(repository, taskId),
    TIMEOUT_MS,
  );
  const [status, detail] = stdout.trim().split("\n");
  if (code === 0 && status === "created") return;
  if (status === "no-repository")
    throw new ShareWorktreeError(
      `There is no repository ${repository} in the shared container; copy it in first.`,
    );
  throw new ShareWorktreeError(
    `git did not make the task's worktree${detail ? `: ${detail.slice(0, 200)}` : "."}`,
  );
}

/**
 * Take back the branch and worktree of a task attempt that was never
 * written; throws, to be tried again, while either is still there.
 */
export async function removeShareWorktree(
  host: ShareHost,
  repository: string,
  taskId: string,
): Promise<void> {
  const { code, stdout } = await host.runInput(
    SHARE_WORKTREE_REMOVE_SCRIPT,
    input(repository, taskId),
    TIMEOUT_MS,
  );
  if (code !== 0 || stdout.trim() !== "removed")
    throw new ShareWorktreeError(
      "git did not take back the task's branch and worktree; World tries again.",
    );
}

/** What git holds of one task attempt; throws when World can't tell. */
export async function checkShareWorktree(
  host: ShareHost,
  repository: string,
  taskId: string,
): Promise<"complete" | "absent" | "partial"> {
  const { code, stdout } = await host.runInput(
    SHARE_WORKTREE_CHECK_SCRIPT,
    input(repository, taskId),
    TIMEOUT_MS,
  );
  const status = stdout.trim();
  if (
    code === 0 &&
    (status === "complete" || status === "absent" || status === "partial")
  )
    return status;
  throw new ShareWorktreeError(
    "World could not tell whether git made the task's worktree.",
  );
}
