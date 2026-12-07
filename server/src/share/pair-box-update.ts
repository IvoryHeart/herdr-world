/**
 * The container side of a push or pull update (openspec share-world, D3 and
 * D4, task 2.4a): every command runs inside the share's container as `box`
 * through `<engine> exec`, as a fixed argv. A shared file is read without
 * following a link and replaced by renaming a staged copy over it; a shared
 * repository's branch only ever moves forward (`merge --ff-only`, or
 * `update-ref` with the value World read), and a branch leaves the container
 * as a `git bundle` streamed out to a local file, size-bounded.
 */
import { MAX_COPY_FILE_BYTES } from "./file-source";
import {
  containerGit,
  GIT_BUNDLE_TIMEOUT_MS,
  type GitRunner,
  headRef,
  QUIET_WRITE,
} from "./git-history";
import type { CopyProcess } from "./copy-process";
import { refuse, textOf } from "./copy-step";
import { COPY_IN_PATHS, type CopyTarget, pairBoxExec } from "./pair-box-copy";
import { MAX_BUNDLE_BYTES } from "./repository-source";

const TRANSFER_TIMEOUT_MS = 300_000;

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
     * A shared file's bytes, or null when it isn't there. Refuses a link, a
     * folder or anything else that isn't a regular file, and one past the
     * size limit; the read itself never follows a link (`iflag=nofollow`).
     */
    async readFile(path: string): Promise<SharedFile | null> {
      const info = await statOf(path);
      if (!info) return null;
      if (info.type !== "regular file" && info.type !== "regular empty file")
        refuse(`${path} isn't a regular file in the container.`);
      if (!Number.isSafeInteger(info.size) || info.size > MAX_COPY_FILE_BYTES)
        refuse(
          `${path} is larger than ${MAX_COPY_FILE_BYTES / 1024 / 1024} MB; World moves files up to that size.`,
        );
      const read = await step(
        ["dd", `if=${path}`, "iflag=nofollow", "bs=1M", "status=none"],
        "read the shared file",
        { maxOutputBytes: MAX_COPY_FILE_BYTES },
      );
      return { bytes: read.stdout };
    },

    /** Rename a staged file over `dest`; a link at `dest` is replaced, never followed. */
    async replaceFile(staged: string, dest: string): Promise<void> {
      await step(["mv", "-T", "-f", "--", staged, dest], "replace the file");
    },

    /**
     * Move `branch` from `from` to `to` using the commits in a staged
     * bundle: fetch its objects, then fast-forward the checked-out branch
     * (`merge --ff-only`, which refuses anything else) or, when the branch
     * isn't checked out, swap the ref only if it still names `from`.
     */
    async fastForward(
      run: GitRunner,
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
      if ((await headRef(run)) === ref) {
        const merged = await run(
          [...QUIET_WRITE, "merge", "--ff-only", "--quiet", change.to],
          "move the branch in the container",
          { allowExit: [1, 128] },
        );
        if (merged.code !== 0)
          refuse(
            `The shared copy of "${change.branch}" changed or has uncommitted changes in those files; pull first.`,
          );
        return;
      }
      const swapped = await run(
        [
          ...QUIET_WRITE,
          "update-ref",
          "-m",
          "World push",
          ref,
          change.to,
          change.from,
        ],
        "move the branch in the container",
        { allowExit: [1, 128] },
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
