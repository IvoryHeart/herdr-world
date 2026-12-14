/**
 * The repository a share task starts from (openspec share-world, D4): a
 * folder name directly under `/workspace` in the shared container. One rule
 * for the new-task form and the service. Kept apart from `shareTasks.ts`
 * so World's startup does not carry it.
 */

/** A repository folder name directly under `/workspace`. */
const REPOSITORY = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;

/** Folders under `/workspace` that the container itself uses. */
const RESERVED_FOLDERS = new Set(["home", "state", "ssh", "tasks"]);

/** The repository name, or null when it is not one a task starts from. */
export function shareRepositoryName(value: unknown): string | null {
  return typeof value === "string" &&
    REPOSITORY.test(value) &&
    !RESERVED_FOLDERS.has(value)
    ? value
    : null;
}
