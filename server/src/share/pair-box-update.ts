/**
 * The container side of a push or pull update (openspec share-world, D3 and
 * D4, task 2.4a): every command runs inside the share's container as `box`
 * through `<engine> exec`, as a fixed argv. A few steps are fixed `sh`
 * scripts whose every value is a positional argument, never script text:
 *
 * - A shared file is read and replaced only inside the shared folder itself:
 *   the script enters it (`cd -P`), checks it is the folder by that name and
 *   not a link to another, and then names the file relative to it, so a
 *   folder swapped on the way is never read from or written into. The read
 *   never follows a link and never waits on a named pipe.
 * - A replace compares the shared file's content hash with the previewed one
 *   and renames the staged copy over it in one step under a lock every World
 *   push takes, so of two pushes from the same version one wins and the
 *   other is refused. The replaced version stays linked under a second name
 *   until it is checked unchanged; if someone outside World edited it in the
 *   meantime, it is kept there for them.
 * - A shared repository's branch only ever moves forward: `merge --ff-only`
 *   in the folder that has it checked out, run only if that folder's HEAD is
 *   still that branch at the previewed commit, or `update-ref` with the value
 *   World read, run only if no folder has the branch checked out.
 *
 * A branch leaves the container as a `git bundle` streamed out to a local
 * file, size-bounded.
 */
import {
  checkoutFolder,
  uncommittedCount,
  uncommittedWords,
} from "./container-checkout";
import type { CopyProcess } from "./copy-process";
import { CopyInError, refuse, textOf } from "./copy-step";
import { MAX_COPY_FILE_BYTES } from "./file-source";
import {
  containerGit,
  GIT_BUNDLE_TIMEOUT_MS,
  type GitRunner,
  git,
  QUIET_WRITE,
} from "./git-history";
import { COPY_IN_PATHS, type CopyTarget, pairBoxExec } from "./pair-box-copy";
import { MAX_BUNDLE_BYTES } from "./repository-source";

const TRANSFER_TIMEOUT_MS = 300_000;

/** @internal The lock every World push of a shared file takes, outside the folder the person sees. */
export const SHARED_FILES_LOCK = "/workspace/state/herdr-shared-files.lock";

/**
 * Enter folder `$1` and make sure it is that folder itself, not a link to
 * another; every name after this is relative to it. Exit 3 otherwise.
 */
const ENTER =
  'cd -P -- "$1" 2>/dev/null || exit 3; [ "$(pwd -P)" = "$1" ] || exit 3;';

/**
 * @internal Read file `$2` in folder `$1`, at most `$3` bytes: exit 4 when
 * nothing has the name, 5 when it is not a regular file (a link included),
 * 6 when it is larger. The read never follows a link (`nofollow`) and never
 * waits for a writer (`nonblock`).
 */
export const READ_SCRIPT = `${ENTER}
if [ -L "$2" ]; then exit 5; fi
[ -e "$2" ] || exit 4
[ -f "$2" ] || exit 5
size=$(stat -c %s -- "$2") || exit 5
[ "$size" -le "$3" ] || exit 6
exec dd if="$2" iflag=nofollow,nonblock bs=1M status=none`;

/**
 * @internal Replace file `$2` in folder `$1` with the staged file `$3`, only
 * if its content's SHA-256 is still `$4`, under the lock file `$6`. The
 * replaced version is linked as `$5` first and removed once it is seen
 * unchanged: exit 0. Exit 7 when the file is not the previewed version (or
 * not a regular file), 8 when the rename failed, 9 when the lock wasn't
 * taken in time, and 10 when the replaced version changed during the
 * replace, so it is kept as `$5`.
 */
export const REPLACE_SCRIPT = `${ENTER}
exec 9>>"$6" || exit 9
flock -w 30 9 || exit 9
if [ -L "$2" ] || [ ! -f "$2" ]; then exit 7; fi
sum=$(dd if="$2" iflag=nofollow,nonblock status=none | sha256sum) || exit 7
[ "\${sum%% *}" = "$4" ] || exit 7
ln -T -- "$2" "$5" || exit 8
mv -T -f -- "$3" "$2" || { rm -f -- "$5"; exit 8; }
sum=$(dd if="$5" iflag=nofollow,nonblock status=none | sha256sum)
if [ "\${sum%% *}" = "$4" ]; then rm -f -- "$5"; exit 0; fi
exit 10`;

/**
 * @internal In repository folder `$1`, run the rest of the arguments only if
 * its HEAD is still branch `$2` at commit `$3` (exit 90 otherwise): the
 * check and the fast-forward are one step, so a folder switched to another
 * branch at the same commit is refused, not moved.
 */
export const IF_CHECKED_OUT_SCRIPT = `cd -- "$1" || exit 3
[ "$(git --no-replace-objects symbolic-ref -q HEAD)" = "$2" ] || exit 90
[ "$(git --no-replace-objects rev-parse -q --verify HEAD)" = "$3" ] || exit 90
shift 3
exec "$@"`;

/**
 * @internal In repository `$1`, run the rest of the arguments only if no
 * worktree has branch `$2` checked out (exit 90 otherwise); a worktree
 * whose folder is gone (`prunable`) holds no files and doesn't count.
 */
export const IF_NOT_CHECKED_OUT_SCRIPT = `cd -- "$1" || exit 3
if git --no-replace-objects worktree list --porcelain | awk -v want="branch $2" '
  BEGIN { RS = ""; FS = "\\n" }
  { hit = 0; gone = 0
    for (i = 1; i <= NF; i++) { if ($i == want) hit = 1; if ($i ~ /^prunable/) gone = 1 }
    if (hit && !gone) found = 1 }
  END { exit found ? 0 : 1 }'; then exit 90; fi
shift 2
exec "$@"`;

/** A shared file's bytes as read from the container. */
export type SharedFile = { bytes: Uint8Array };

/** The commands an update runs inside one share container. */
export type PairBoxUpdate = ReturnType<typeof pairBoxUpdate>;

/** The container-side update steps for one target; `newId` names staged files. */
export function pairBoxUpdate(
  process: CopyProcess,
  target: CopyTarget,
  newId: () => string,
) {
  const exec = pairBoxExec(process, target);
  const { step } = exec;

  /** `stat`'s file type and size for `path`, or null when nothing is there. */
  async function statOf(
    path: string,
  ): Promise<{ type: string; size: number } | null> {
    const result = await step(
      ["stat", "--format=%F:%s", "--", path],
      "look in the container",
      { allowExit: [1] },
    );
    if (result.code === 1) return null;
    const line = textOf(result).trim();
    const colon = line.lastIndexOf(":");
    return {
      type: line.slice(0, colon),
      size: Number(line.slice(colon + 1)),
    };
  }

  /**
   * The folder `branch` is checked out in, with git in it, or null. Refuses
   * one that holds uncommitted changes to files git tracks: a push must not
   * mix into work someone has not finished.
   */
  async function checkout(
    run: GitRunner,
    branch: string,
  ): Promise<{ path: string; run: GitRunner } | null> {
    const path = await checkoutFolder(run, branch);
    if (path === null) return null;
    const inFolder = containerGit(exec, path);
    const count = await uncommittedCount(inFolder, true);
    if (count > 0)
      refuse(
        `The shared copy's "${branch}" has ${uncommittedWords(count, path)}; commit or undo them there first, so nothing is mixed up or lost.`,
      );
    return { path, run: inFolder };
  }

  /**
   * One sentence on what a pull of `branch` leaves behind because nobody
   * committed it, or undefined when that is nothing. It never stops a pull.
   */
  async function uncommittedNote(
    run: GitRunner,
    branch: string,
  ): Promise<string | undefined> {
    try {
      const path = await checkoutFolder(run, branch);
      if (path === null) return undefined;
      const count = await uncommittedCount(containerGit(exec, path), false);
      return count > 0
        ? `The container has ${uncommittedWords(count, path)}; a pull brings only what is committed.`
        : undefined;
    } catch {
      return "World couldn't check whether the container has uncommitted changes; a pull brings only what is committed.";
    }
  }

  const notAFolder = (dir: string) =>
    `${dir} in the container isn't a plain folder (a link, or gone); World reads and writes shared files only there.`;

  return {
    /** Git in a copied repository, after checking it is one. */
    async repository(dest: string, name: string): Promise<GitRunner> {
      const found = await step(
        ["test", "-d", `${dest}/.git`],
        "look in the container",
        { allowExit: [1] },
      );
      if (found.code === 1)
        refuse(
          `No repository named ${name} is in the container; copy it in first.`,
        );
      return containerGit(exec, dest);
    },

    /**
     * The bytes of file `name` in folder `dir`, or null when it isn't there.
     * Refuses a link, a folder or anything else that isn't a regular file,
     * one past the size limit, and a `dir` that isn't itself a folder.
     */
    async readFile(dir: string, name: string): Promise<SharedFile | null> {
      const path = `${dir}/${name}`;
      const read = await step(
        ["sh", "-c", READ_SCRIPT, "sh", dir, name, `${MAX_COPY_FILE_BYTES}`],
        "read the shared file",
        { maxOutputBytes: MAX_COPY_FILE_BYTES, allowExit: [3, 4, 5, 6] },
      );
      if (read.code === 3) refuse(notAFolder(dir));
      if (read.code === 4) return null;
      if (read.code === 5)
        refuse(`${path} isn't a regular file in the container.`);
      if (read.code === 6)
        refuse(
          `${path} is larger than ${MAX_COPY_FILE_BYTES / 1024 / 1024} MB; World moves files up to that size.`,
        );
      return { bytes: read.stdout };
    },

    /**
     * Rename the staged file over file `name` in folder `dir`, only if its
     * content still has the SHA-256 `expected`: "replaced", "conflict" when
     * it has another, or "kept" when someone changed the replaced version
     * during the replace and it is kept as `keep` in `dir`.
     */
    async replaceFile(input: {
      staged: string;
      dir: string;
      name: string;
      expected: string;
      keep: string;
    }): Promise<"replaced" | "conflict" | "kept"> {
      const result = await step(
        [
          "sh",
          "-c",
          REPLACE_SCRIPT,
          "sh",
          input.dir,
          input.name,
          input.staged,
          input.expected,
          input.keep,
          SHARED_FILES_LOCK,
        ],
        "replace the file",
        { allowExit: [3, 7, 8, 9, 10] },
      );
      if (result.code === 3) refuse(notAFolder(input.dir));
      if (result.code === 7) return "conflict";
      if (result.code === 9)
        refuse("Another push of a shared file is still going on; try again.");
      if (result.code === 8)
        throw new CopyInError(
          "failed",
          `${exec.tool} couldn't replace the file.`,
        );
      return result.code === 10 ? "kept" : "replaced";
    },

    checkout,
    uncommittedNote,

    /**
     * Move `branch` from `from` to `to` using the commits in a staged
     * bundle: fetch its objects, then fast-forward it in the folder that has
     * it checked out, the repository's own or a task's worktree
     * (`merge --ff-only`, which refuses anything else and overwrites no file,
     * an ignored one included), or, when none has, swap the ref only if it
     * still names `from`.
     */
    async fastForward(
      run: GitRunner,
      repository: string,
      bundle: string,
      change: { branch: string; from: string; to: string },
    ): Promise<void> {
      const ref = `refs/heads/${change.branch}`;
      await run(
        [
          ...QUIET_WRITE,
          "fetch",
          "--quiet",
          "--no-tags",
          "--no-write-fetch-head",
          "--no-recurse-submodules",
          "--",
          bundle,
          ref,
        ],
        "take the new commits in the container",
        { timeoutMs: GIT_BUNDLE_TIMEOUT_MS },
      );
      const folder = await checkout(run, change.branch);
      if (folder) {
        const merged = await step(
          [
            "sh",
            "-c",
            IF_CHECKED_OUT_SCRIPT,
            "sh",
            folder.path,
            ref,
            change.from,
            ...git(
              folder.path,
              ...QUIET_WRITE,
              "merge",
              "--ff-only",
              "--no-overwrite-ignore",
              "--quiet",
              change.to,
            ),
          ],
          "move the branch in the container",
          { allowExit: [1, 3, 90, 128] },
        );
        if (merged.code === 90)
          refuse(
            `${folder.path} in the container moved off "${change.branch}" at the previewed commit while World pushed; nothing moved. Preview again.`,
          );
        if (merged.code !== 0)
          refuse(
            `The shared copy of "${change.branch}" changed, or ${folder.path} has files that the push would overwrite; pull first.`,
          );
        return;
      }
      const swapped = await step(
        [
          "sh",
          "-c",
          IF_NOT_CHECKED_OUT_SCRIPT,
          "sh",
          repository,
          ref,
          ...git(
            repository,
            ...QUIET_WRITE,
            "update-ref",
            "-m",
            "World push",
            ref,
            change.to,
            change.from,
          ),
        ],
        "move the branch in the container",
        { allowExit: [1, 3, 90, 128] },
      );
      if (swapped.code === 90)
        refuse(
          `A folder in the container checked out "${change.branch}" while World pushed; nothing moved. Preview again.`,
        );
      if (swapped.code !== 0)
        refuse(`The shared copy of "${change.branch}" changed; pull first.`);
    },

    /**
     * Pack `branch` (only the commits after `since`, when given) into a
     * staged bundle in the container, stream it out into the new local file
     * `localFile`, and remove the staged bundle either way.
     */
    async bundleOut(
      run: GitRunner,
      input: { branch: string; since: string | null; localFile: string },
    ): Promise<void> {
      const ref = `refs/heads/${input.branch}`;
      await step(["mkdir", "-p", "--", COPY_IN_PATHS.staging], "make a folder");
      const remote = `${COPY_IN_PATHS.staging}/${newId()}.bundle`;
      try {
        await run(
          [
            "bundle",
            "create",
            "--quiet",
            remote,
            input.since ? `${input.since}..${ref}` : ref,
          ],
          "pack the branch in the container",
          { timeoutMs: GIT_BUNDLE_TIMEOUT_MS },
        );
        const info = await statOf(remote);
        if (!info || info.size > MAX_BUNDLE_BYTES)
          refuse(
            `"${input.branch}" is larger than ${MAX_BUNDLE_BYTES / 1024 / 1024} MB packed; World moves at most that much at once.`,
          );
        await exec.step(["cat", "--", remote], "copy out of the container", {
          timeoutMs: TRANSFER_TIMEOUT_MS,
          maxOutputBytes: MAX_BUNDLE_BYTES,
          stdout: { file: input.localFile },
        });
      } finally {
        await step(["rm", "-f", "--", remote], "tidy the container").catch(
          () => {},
        );
      }
    },
  };
}
