/**
 * Pulling a shared repository branch from the share container into a work
 * tree on this computer (openspec share-world, D4 and decision 2, task
 * 2.4a). The branch is packed inside the container, streamed out bounded
 * and checked, then fetched into one new ref only,
 * `refs/heads/share/<share-id>/<branch>`. World never touches the person's
 * checked-out branch, working folder, index or any other ref, never checks
 * anything out, and runs no hook. The ref moves only forward from the value
 * read for the preview; one that diverged is refused, never overwritten.
 * Nothing is scanned: it arrives in the person's own World.
 */
import { join } from "node:path";
import type { CopyInPorts } from "./copy-in";
import { isPlainBranch, isPlainName } from "./copy-in-items";
import { refuse } from "./copy-step";
import {
  bundleNames,
  changedPaths,
  commitCount,
  commitOf,
  GIT_BUNDLE_TIMEOUT_MS,
  type GitRunner,
  headRef,
  isAncestor,
  localGit,
  QUIET_WRITE,
} from "./git-history";
import { COPY_IN_PATHS } from "./pair-box-copy";
import type { PairBoxUpdate } from "./pair-box-update";
import { inspectWorkTree } from "./repository-source";
import type {
  PullItem,
  RepositoryChange,
  RepositoryExpected,
} from "./share-update-items";

type RepositoryItem = Extract<PullItem, { kind: "repository" }>;

/** A checked pull: what would change on this computer. */
type RepositoryPullPlan = {
  top: string;
  local: GitRunner;
  container: GitRunner;
  /** The new ref's short name, `share/<share-id>/<branch>`. */
  branchName: string;
  change: RepositoryChange;
  expected: RepositoryExpected;
};

/** Check a repository pull and work out what it would change. */
export async function planRepositoryPull(
  item: RepositoryItem,
  ports: CopyInPorts & { shareId: string },
  update: PairBoxUpdate,
): Promise<RepositoryPullPlan> {
  if (!isPlainName(item.folder))
    refuse(`"${item.folder}" isn't a folder name World can pull from.`);
  if (!isPlainBranch(item.branch))
    refuse(`"${item.branch}" isn't a branch name World can pull.`);
  const top = await inspectWorkTree(ports.process, {
    path: item.path,
    homeDir: ports.homeDir,
  });
  const branchName = `share/${ports.shareId}/${item.branch}`;
  const ref = `refs/heads/${branchName}`;
  const local = localGit(ports.process, top);
  if ((await headRef(local)) === ref)
    refuse(
      `${branchName} is checked out in ${top}; switch to another branch first. World never changes your checkout.`,
    );
  const from = await commitOf(local, ref);
  const container = await update.repository(
    `${COPY_IN_PATHS.workspace}/${item.folder}`,
    item.folder,
  );
  const to = await commitOf(container, `refs/heads/${item.branch}`);
  if (!to)
    refuse(`The shared copy of ${item.folder} has no branch "${item.branch}".`);
  const expected = { old_commit: from, new_commit: to };
  const base = {
    kind: "repository",
    branch: item.branch,
    ref,
    from,
    to,
  } as const;
  if (from === to)
    return {
      top,
      local,
      container,
      branchName,
      change: { ...base, commits: 0, files: [], files_total: 0 },
      expected,
    };
  if (from && !(await isAncestor(container, from, to)))
    refuse(
      `${branchName} in ${top} has commits the shared copy doesn't; World never overwrites it.`,
    );
  const commits = await commitCount(container, from, to);
  const { paths, total } = await changedPaths(container, from, to);
  return {
    top,
    local,
    container,
    branchName,
    change: { ...base, commits, files: paths, files_total: total },
    expected,
  };
}

/** A preview's status for a plan. */
export function repositoryPullVerdict(plan: RepositoryPullPlan) {
  return plan.change.from === plan.change.to
    ? ({ status: "unchanged" } as const)
    : ({ status: "ready" } as const);
}

/**
 * Apply a previewed pull: refuse when either side moved since the preview,
 * then pack the branch in the container (only the commits after the local
 * ref's, when it exists), stream it out, check it, and fetch it into the
 * share ref. Returns whether the ref moved.
 */
export async function applyRepositoryPull(
  item: RepositoryItem,
  expected: RepositoryExpected,
  ports: CopyInPorts & { shareId: string },
  tools: { update: PairBoxUpdate; dir: string },
): Promise<{ plan: RepositoryPullPlan; pulled: boolean }> {
  const plan = await planRepositoryPull(item, ports, tools.update);
  const { change, local, branchName } = plan;
  if (change.to !== expected.new_commit)
    refuse(
      `The shared copy of ${item.folder} changed since you saw it; preview again.`,
    );
  if (change.from !== expected.old_commit)
    refuse(
      `${branchName} changed on this computer since you saw it; preview again.`,
    );
  if (change.from === change.to) return { plan, pulled: false };
  const file = join(tools.dir, `${item.folder}.bundle`);
  await tools.update.bundleOut(plan.container, {
    branch: item.branch,
    since: change.from,
    localFile: file,
  });
  await local(["bundle", "verify", "--quiet", file], "check the pulled branch");
  const heads = await local(
    ["bundle", "list-heads", file],
    "check the pulled branch",
  );
  const source = `refs/heads/${item.branch}`;
  if (!bundleNames(heads, change.to, source))
    refuse(`"${item.branch}" changed while World pulled it; try again.`);
  const fetched = await local(
    [
      ...QUIET_WRITE,
      "fetch",
      "--quiet",
      "--no-tags",
      "--no-write-fetch-head",
      "--no-recurse-submodules",
      "--",
      file,
      `${source}:${change.ref}`,
    ],
    "save the pulled branch",
    { timeoutMs: GIT_BUNDLE_TIMEOUT_MS, allowExit: [1] },
  );
  if (fetched.code !== 0)
    refuse(
      `${branchName} changed on this computer while World pulled; preview again.`,
    );
  return { plan, pulled: true };
}
