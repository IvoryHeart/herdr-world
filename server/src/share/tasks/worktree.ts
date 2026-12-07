/**
 * Each task's own branch and worktree in the shared container (openspec
 * share-world, D4): `git worktree add -b share/<task> /workspace/tasks/<task>`
 * from the repository copied in at `/workspace/<repository>`, at its current
 * commit. Work leaves the container only through that branch. The script is
 * fixed text; the repository name and task id arrive on standard input and
 * are checked here first, so nothing a person typed is part of a shell string.
 */

import { SHARE_TASK_ID, SHARE_TASKS_ROOT } from "../../../../shared/shareTasks";
import type { ShareTasksHost } from "./file";

/** A repository folder name directly under `/workspace`. */
const REPOSITORY = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;

/** Folders under `/workspace` that the container itself uses. */
const RESERVED = new Set(["home", "state", "ssh", "tasks"]);

/** A worktree World could not make, with the reason for the person. */
class ShareWorktreeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ShareWorktreeError";
  }
}

/** The repository name, or null when it is not one World starts tasks from. */
export function shareRepositoryName(value: unknown): string | null {
  return typeof value === "string" &&
    REPOSITORY.test(value) &&
    !RESERVED.has(value)
    ? value
    : null;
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

/**
 * Takes back a worktree and branch whose task was never written.
 * @internal exported for the container fake in its tests
 */
export const SHARE_WORKTREE_REMOVE_SCRIPT = [
  ...READ_INPUT,
  'r="/workspace/$repo"',
  `git -C "$r" worktree remove --force "${SHARE_TASKS_ROOT}/$id" >/dev/null 2>&1 || true`,
  'git -C "$r" branch -D "share/$id" >/dev/null 2>&1 || true',
  "echo removed",
].join("\n");

const input = (repository: string, taskId: string) => {
  if (!shareRepositoryName(repository) || !SHARE_TASK_ID.test(taskId))
    throw new ShareWorktreeError("That repository or task id is not valid.");
  return `${repository}\n${taskId}\n`;
};

/** Make the task's branch and worktree; throws with the reason if it can't. */
export async function addShareWorktree(
  host: ShareTasksHost,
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

/** Take back the branch and worktree of a task that was never written. */
export async function removeShareWorktree(
  host: ShareTasksHost,
  repository: string,
  taskId: string,
): Promise<void> {
  await host.runInput(
    SHARE_WORKTREE_REMOVE_SCRIPT,
    input(repository, taskId),
    TIMEOUT_MS,
  );
}
