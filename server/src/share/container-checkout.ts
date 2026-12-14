/**
 * Where a shared repository's branch is checked out, and whether work waits
 * there that isn't committed (openspec share-world, D3a and D4). A task works
 * in its own worktree, so the folder a branch's files are in is often not the
 * repository's own: moving only the branch would leave those files behind,
 * and the agent's next commit there would undo what was pushed.
 *
 * Git in the container answers, so what it prints is bounded and checked: a
 * folder is used only as one element of an argv and only below `/workspace`.
 */
import { isFullPath } from "./copy-in-items";
import { refuse, textOf } from "./copy-step";
import type { GitRunner } from "./git-history";
import { COPY_IN_PATHS } from "./pair-box-copy";

const MAX_FOLDER = 512;
/** Most bytes World reads of a list of worktrees or of uncommitted paths. */
const MAX_LIST_BYTES = 8 * 1024 * 1024;

/** Whether World may name this folder to git and to a person. */
const isWorkspaceFolder = (path: string) =>
  path.length <= MAX_FOLDER &&
  path.startsWith(`${COPY_IN_PATHS.workspace}/`) &&
  isFullPath(path) &&
  !/\p{C}/u.test(path);

/**
 * The folders that have `ref` checked out. A worktree whose folder is gone
 * (`prunable`) holds no files and is left out.
 * @internal exported for its test
 */
export function foldersOf(listing: string, ref: string): string[] {
  return listing.split("\0\0").flatMap((entry) => {
    const lines = entry.split("\0").filter(Boolean);
    const folder = lines.find((line) => line.startsWith("worktree "));
    return folder &&
      lines.includes(`branch ${ref}`) &&
      !lines.some((line) => /^prunable( |$)/.test(line))
      ? [folder.slice("worktree ".length)]
      : [];
  });
}

/**
 * The folder `branch` is checked out in, or null when none has it. Refuses a
 * branch more than one folder has: moving it in one would leave the others
 * behind.
 */
export async function checkoutFolder(
  run: GitRunner,
  branch: string,
): Promise<string | null> {
  const listed = await run(
    ["worktree", "list", "--porcelain", "-z"],
    "list the shared copy's worktrees",
    { maxOutputBytes: MAX_LIST_BYTES },
  );
  const folders = foldersOf(textOf(listed), `refs/heads/${branch}`);
  const [folder] = folders;
  if (folders.length > 1)
    refuse(
      `"${branch}" is checked out in more than one folder in the container; leave it checked out in one, then try again.`,
    );
  if (folder !== undefined && !isWorkspaceFolder(folder))
    refuse(
      `"${branch}" is checked out in a folder of the container that World doesn't use.`,
    );
  return folder ?? null;
}

/**
 * How many paths `run`'s work tree has changed and not committed; new files
 * count unless `tracked`. Takes no lock an agent's own git could trip over.
 */
export async function uncommittedCount(
  run: GitRunner,
  tracked: boolean,
): Promise<number> {
  const status = await run(
    [
      "--no-optional-locks",
      "-c",
      "core.fsmonitor=false",
      "status",
      "--porcelain=v1",
      "-z",
      "--no-renames",
      `--untracked-files=${tracked ? "no" : "normal"}`,
    ],
    "look for uncommitted changes",
    { maxOutputBytes: MAX_LIST_BYTES },
  );
  return textOf(status).split("\0").filter(Boolean).length;
}

/** "3 uncommitted changes in <folder>". */
export const uncommittedWords = (count: number, folder: string) =>
  `${count} uncommitted change${count === 1 ? "" : "s"} in ${folder}`;
