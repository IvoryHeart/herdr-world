/**
 * Reading a repository's history the same way on either side of a share
 * (openspec share-world, tasks 2.4 and 2.4a): on this computer through the
 * injected process, or inside the share container as `box`. Each helper is
 * written once over a `GitRunner`, so a push and a pull ask the same
 * questions with the same fixed argv, wherever the repository is.
 */
import type { CopyProcess, CopyProcessResult } from "./copy-process";
import { runStep, textOf } from "./copy-step";
import type { ExecStepOptions, pairBoxExec } from "./pair-box-copy";

/** How long one ordinary git call may take. */
export const GIT_TIMEOUT_MS = 30_000;
/** How long packing or taking in a bundle may take. */
export const GIT_BUNDLE_TIMEOUT_MS = 120_000;
/** A full git object id: SHA-1 (40) or SHA-256 (64) hex. */
export const OBJECT_ID = /^[0-9a-f]{40}([0-9a-f]{24})?$/;
/** Most changed paths a preview lists; the rest are counted. */
const MAX_LISTED_PATHS = 200;
/** Most bytes of path names a preview reads from git. */
const MAX_PATH_LIST_BYTES = 8 * 1024 * 1024;

/**
 * Every git World starts for a share, on either side, reads the objects a
 * commit really names. `refs/replace` can show another object in their place,
 * but a bundle carries the real one, so without this the scan would read
 * something else than what is sent.
 */
export const GIT = ["git", "--no-replace-objects"] as const;

/** A git argv run in the work tree `top`. */
export const git = (top: string, ...args: string[]) => [
  ...GIT,
  "-C",
  top,
  ...args,
];

/** Runs one git command (its arguments after `git -C <top>`) in one repository. */
export type GitRunner = (
  args: readonly string[],
  doing: string,
  options?: Pick<
    ExecStepOptions,
    "allowExit" | "maxOutputBytes" | "timeoutMs" | "stdin"
  >,
) => Promise<CopyProcessResult>;

/** Git in the work tree `top` on this computer. */
export function localGit(process: CopyProcess, top: string): GitRunner {
  return (args, doing, options = {}) =>
    runStep(
      process,
      git(top, ...args),
      {
        timeoutMs: options.timeoutMs ?? GIT_TIMEOUT_MS,
        maxOutputBytes: options.maxOutputBytes,
        stdin: options.stdin,
      },
      { tool: "Git", doing, allowExit: options.allowExit },
    );
}

/** Git in the repository `dest` inside a share container, as `box`. */
export function containerGit(
  exec: ReturnType<typeof pairBoxExec>,
  dest: string,
): GitRunner {
  return (args, doing, options = {}) =>
    exec.step(git(dest, ...args), doing, options);
}

/**
 * The commit `ref` names (peeled with `^{commit}`), or null when there is no
 * such ref. Exit 1 is git's "no such ref"; anything else fails.
 */
export async function commitOf(
  run: GitRunner,
  ref: string,
): Promise<string | null> {
  const found = await run(
    ["rev-parse", "--verify", "--quiet", "--end-of-options", `${ref}^{commit}`],
    "read the branch",
    { allowExit: [1] },
  );
  const commit = textOf(found).trim();
  return found.code === 0 && OBJECT_ID.test(commit) ? commit : null;
}

/**
 * Whether `older` is `newer` or one of its ancestors, so moving a branch
 * from `older` to `newer` is a fast-forward. A commit the repository doesn't
 * have is never an ancestor.
 */
export async function isAncestor(
  run: GitRunner,
  older: string,
  newer: string,
): Promise<boolean> {
  const known = await run(
    ["cat-file", "-e", "--end-of-options", `${older}^{commit}`],
    "read the history",
    { allowExit: [1, 128] },
  );
  if (known.code !== 0) return false;
  const result = await run(
    ["merge-base", "--is-ancestor", "--end-of-options", older, newer],
    "compare the history",
    { allowExit: [1] },
  );
  return result.code === 0;
}

/** How many commits `newer` has that `older` doesn't (all of them when `older` is null). */
export async function commitCount(
  run: GitRunner,
  older: string | null,
  newer: string,
): Promise<number> {
  const result = await run(
    [
      "rev-list",
      "--count",
      "--end-of-options",
      older ? `${older}..${newer}` : newer,
    ],
    "count the commits",
  );
  const count = Number(textOf(result).trim());
  return Number.isSafeInteger(count) ? count : 0;
}

/**
 * Whether every commit `newer` has beyond `older` descends from `older`.
 * A merge that brings in a branch forked before `older` fails this: its
 * commits' ancestors are history the other side doesn't hold.
 */
export async function onlyDescendants(
  run: GitRunner,
  older: string,
  newer: string,
): Promise<boolean> {
  const range = `${older}..${newer}`;
  const count = (extra: string[]) =>
    run(
      ["rev-list", "--count", ...extra, "--end-of-options", range],
      "compare the history",
    );
  const [all, descending] = await Promise.all([
    count([]),
    count(["--ancestry-path"]),
  ]);
  return textOf(all).trim() === textOf(descending).trim();
}

/** Changed paths, the first `MAX_LISTED_PATHS` of them, and how many in all. */
export type PathList = { paths: string[]; total: number };

/** Splits git's `-z` output into a bounded path list. */
function pathList(output: string): PathList {
  const all = output.split("\0").filter(Boolean);
  return { paths: all.slice(0, MAX_LISTED_PATHS), total: all.length };
}

/**
 * The paths that differ from `older` to `newer`; with no `older`, every
 * tracked path at `newer`. Never runs an external diff or text filter.
 */
export async function changedPaths(
  run: GitRunner,
  older: string | null,
  newer: string,
): Promise<PathList> {
  const args = older
    ? [
        "diff",
        "--name-only",
        "-z",
        "--no-renames",
        "--no-ext-diff",
        "--no-textconv",
        older,
        newer,
        "--",
      ]
    : ["ls-tree", "-r", "-z", "--name-only", "--full-tree", newer];
  const result = await run(args, "list the changed files", {
    maxOutputBytes: MAX_PATH_LIST_BYTES,
  });
  return pathList(textOf(result));
}

/** The branch `HEAD` is on (`refs/heads/…`), or null when it is detached. */
export async function headRef(run: GitRunner): Promise<string | null> {
  const result = await run(
    ["symbolic-ref", "--quiet", "HEAD"],
    "read the checked-out branch",
    { allowExit: [1] },
  );
  return result.code === 0 ? textOf(result).trim() : null;
}

/** Whether a bundle's heads, as `git bundle list-heads` prints them, name `commit` at `ref`. */
export function bundleNames(
  result: CopyProcessResult,
  commit: string,
  ref: string,
): boolean {
  return textOf(result).split("\n").includes(`${commit} ${ref}`);
}

/**
 * Settings for every git call that writes into a repository during a push or
 * pull: no hook runs, no automatic housekeeping starts, no file-system
 * monitor command runs, and incoming objects are checked.
 */
export const QUIET_WRITE = [
  "-c",
  "core.hooksPath=/dev/null",
  "-c",
  "core.fsmonitor=false",
  "-c",
  "gc.auto=0",
  "-c",
  "fetch.fsckObjects=true",
] as const;
