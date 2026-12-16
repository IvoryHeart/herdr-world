/**
 * The container side of a copy-in (openspec share-world, D3, task 2.4):
 * every command runs inside the share's container as its `box` account
 * through `<engine> exec`, as a fixed argv with the container name derived
 * from a checked share id. Bytes arrive on standard input into `dd`, so
 * nothing is written as root and no shell reads a person's text.
 *
 * Copy once: a destination that already exists is refused, never replaced
 * (`mv -T -n` of a whole repository, `ln -T` for a file).
 * Updating a copied item is a push by hand (`share-update.ts`, task 2.4a).
 */
import {
  CONTAINER_ENGINE_LABELS,
  type ContainerEngineId,
} from "../../../shared/containerEngine";
import { shareExecArgv } from "../containers/share-container";
import type { CopyProcess } from "./copy-process";
import { CopyInError, refuse, runStep } from "./copy-step";
import { GIT, git, QUIET_WRITE } from "./git-history";

/** Where copied items go in the pair-box image's workspace volume. */
export const COPY_IN_PATHS = {
  workspace: "/workspace",
  /** Chosen files, each by its own name. */
  shared: "/workspace/shared",
  /** Bytes on their way in; each staged item is removed after it lands. */
  staging: "/workspace/.herdr-copy-in",
} as const;

const EXEC_TIMEOUT_MS = 30_000;
const SEND_TIMEOUT_MS = 300_000;
const CLONE_TIMEOUT_MS = 120_000;
/** Longer than every step of one item takes together. */
const STALE_MINUTES = 60;

/** One share container that is World's own and running. */
export type CopyTarget = {
  engine: ContainerEngineId;
  shareId: string;
  /**
   * The engine's id of the container the person chose. Every command runs
   * on that id, so a container re-made under the same name is never reached.
   */
  containerId?: string;
};

/** How one command inside the container may run and end. */
export type ExecStepOptions = {
  timeoutMs?: number;
  allowExit?: readonly number[];
  maxOutputBytes?: number;
  /** Standard output into this new local file. */
  stdout?: { file: string };
  /** A short text on standard input (the engine then runs with `-i`). */
  stdin?: { text: string };
};

/**
 * Commands inside one share container as `box`: `exec` builds the engine's
 * argv, `step` runs one and names the engine (Docker, Podman) when it fails.
 */
export function pairBoxExec(process: CopyProcess, target: CopyTarget) {
  const tool = CONTAINER_ENGINE_LABELS[target.engine];
  const exec = (command: readonly string[], stdin = false) =>
    shareExecArgv(
      target.engine,
      target.shareId,
      command,
      stdin,
      target.containerId,
    );
  const step = (
    command: readonly string[],
    doing: string,
    options: ExecStepOptions = {},
  ) =>
    runStep(
      process,
      exec(command, options.stdin !== undefined),
      {
        timeoutMs: options.timeoutMs ?? EXEC_TIMEOUT_MS,
        stdin: options.stdin,
        maxOutputBytes: options.maxOutputBytes,
        stdout: options.stdout,
      },
      { tool, doing, allowExit: options.allowExit },
    );
  return { tool, exec, step };
}

/** The commands a copy-in runs inside one share container. */
export type PairBoxCopy = ReturnType<typeof pairBoxCopy>;

/** The container-side steps for one target; `newId` names staged files. */
export function pairBoxCopy(
  process: CopyProcess,
  target: CopyTarget,
  newId: () => string,
) {
  const { tool, exec, step } = pairBoxExec(process, target);

  /** Refuse when something, a dangling link included, has this path in the container. */
  async function requireFree(path: string, what: string): Promise<void> {
    const result = await step(
      ["test", "!", "-e", path, "-a", "!", "-L", path],
      "look in the container",
      { allowExit: [1] },
    );
    if (result.code === 1)
      refuse(
        `${what} is already in the container at ${path}; copy-in copies once, and updating it is a separate step.`,
      );
  }

  return {
    requireFree,

    /** Stream a local file into the container's staging folder; returns where it landed. */
    async send(localFile: string): Promise<string> {
      await step(["mkdir", "-p", "--", COPY_IN_PATHS.staging], "make a folder");
      const remote = `${COPY_IN_PATHS.staging}/${newId()}.part`;
      await runStep(
        process,
        exec(["dd", `of=${remote}`, "bs=1M", "conv=excl", "status=none"], true),
        { timeoutMs: SEND_TIMEOUT_MS, stdin: { file: localFile } },
        { tool, doing: "copy into the container" },
      );
      return remote;
    },

    /**
     * Make a repository holding only `commit`, the tip of `branch`, from a
     * tip-only bundle (`bundleTip`), and give it the name `dest`. It is made
     * in a staging folder of its own: the commit is listed as a shallow
     * boundary first, so git knows its parents are deliberately absent, then
     * the bundle is taken in with hooks off and the files are checked out,
     * with no remote. Only a whole repository is moved to `dest`, and never
     * over anything: a copy-in cut off half way leaves the place free, and of
     * two at once the second is refused. Only this call's own staging folder
     * is ever removed.
     */
    async cloneTip(
      bundle: string,
      input: { branch: string; commit: string },
      dest: string,
      what: string,
    ): Promise<void> {
      const ref = `refs/heads/${input.branch}`;
      const doing = "clone the repository in the container";
      const made = `${COPY_IN_PATHS.staging}/${newId()}.repo`;
      try {
        await step(
          [...GIT, "init", "--quiet", "--template=", "--", made],
          doing,
        );
        await step(git(made, "symbolic-ref", "HEAD", ref), doing);
        await step(
          ["dd", `of=${made}/.git/shallow`, "conv=excl", "status=none"],
          doing,
          {
            stdin: { text: `${input.commit}\n` },
          },
        );
        await step(
          git(
            made,
            ...QUIET_WRITE,
            "fetch",
            "--quiet",
            "--update-head-ok",
            "--no-tags",
            "--no-write-fetch-head",
            "--no-recurse-submodules",
            "--",
            bundle,
            `${ref}:${ref}`,
          ),
          doing,
          { timeoutMs: CLONE_TIMEOUT_MS },
        );
        await step(
          git(made, ...QUIET_WRITE, "reset", "--hard", "--quiet"),
          doing,
          { timeoutMs: CLONE_TIMEOUT_MS },
        );
        // `-n` leaves both where they are when the name is taken; whether it
        // says so by its exit code depends on the coreutils version.
        await step(["mv", "-T", "-n", "--", made, dest], doing, {
          allowExit: [1],
        });
        const moved = await step(["test", "!", "-e", made], doing, {
          allowExit: [1],
        });
        if (moved.code === 1) {
          await requireFree(dest, what);
          throw new CopyInError("failed", `${tool} couldn't ${doing}.`);
        }
      } catch (error) {
        await step(["rm", "-rf", "--", made], "tidy the container").catch(
          () => {},
        );
        throw error;
      }
    },

    /**
     * Remove what a copy-in or push that was cut off left in the staging
     * folder. Nothing on its way in lives `STALE_MINUTES`, so one that is
     * still running keeps its files; links are removed, never followed.
     */
    async clearStale(): Promise<void> {
      await step(
        [
          "find",
          COPY_IN_PATHS.staging,
          "-mindepth",
          "1",
          "-maxdepth",
          "1",
          "-mmin",
          `+${STALE_MINUTES}`,
          "-exec",
          "rm",
          "-rf",
          "--",
          "{}",
          "+",
        ],
        "tidy the container",
        { allowExit: [1] },
      );
    },

    /** Give a staged file its name in the shared folder; an existing name is refused. */
    async place(staged: string, dest: string): Promise<void> {
      await step(["mkdir", "-p", "--", COPY_IN_PATHS.shared], "make a folder");
      await step(["ln", "-T", "--", staged, dest], "place the file");
    },

    /** Remove a staged file; one already gone is fine. */
    async remove(path: string): Promise<void> {
      await step(["rm", "-f", "--", path], "tidy the container");
    },
  };
}
