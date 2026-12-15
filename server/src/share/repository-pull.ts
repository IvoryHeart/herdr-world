/**
 * Pulling a shared repository branch from the share container into a work
 * tree on this computer (openspec share-world, D4 and decision 2, task
 * 2.4a). The branch is packed inside the container, streamed out bounded
 * and checked, then fetched into one new ref only,
 * `refs/heads/share/<share-id>/<branch>`. World never touches the person's
 * checked-out branch, working folder, index or any other ref, never checks
 * anything out, and runs no hook. The ref moves only forward from the value
 * read for the preview; one that diverged is refused, never overwritten.
 *
 * What is imported is checked first (reviews R2-C3, R3-5): the bundle is
 * taken into a quarantine where every incoming commit must descend from the
 * receiving side's commit (the share ref, or for a first pull the one commit
 * the shared copy started from, which must be on this repository's own
 * history); only then are its objects fetched here, and the ref is set with
 * a compare-and-swap against the previewed value (absent included), only
 * while no worktree has it checked out.
 * Nothing is scanned: it arrives in the person's own World. The shared copy
 * holds only the commit it was copied in at and what came after (no older
 * history), so the pulled commits land on the person's real history in the
 * same repository, where they merge and push normally.
 */
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { foldersOf } from "./container-checkout";
import type { CopyInPorts } from "./copy-in";
import { isPlainBranch, isPlainName } from "./copy-in-items";
import { refuse, textOf } from "./copy-step";
import {
  changedPaths,
  commitCount,
  commitOf,
  GIT_BUNDLE_TIMEOUT_MS,
  type GitRunner,
  isAncestor,
  localGit,
  OBJECT_ID,
  QUIET_WRITE,
} from "./git-history";
import { COPY_IN_PATHS } from "./pair-box-copy";
import type { PairBoxUpdate } from "./pair-box-update";
import {
  reviewPull,
  sanitizeDiffLine,
  verifyIncoming,
} from "./repository-review";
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
  /**
   * The commit the pull's commits follow: the share ref's when it exists,
   * otherwise the one the shared copy started from (checked to be on this
   * repository's own history).
   */
  since: string;
  /** The new ref's short name, `share/<share-id>/<branch>`. */
  branchName: string;
  change: RepositoryChange;
  /** What the container holds of this branch that nobody committed, in words. */
  note?: string;
  expected: RepositoryExpected;
};

/**
 * The commit the shared copy started from: the one root of the container's
 * branch (the copy is shallow there). History with no root or more than one
 * (another starting point merged in) is refused. The root must be in this
 * repository and on its own history (a branch, remote branch or tag holds
 * it), which is how a pull into some other repository, or onto a commit the
 * person never had as their own, is refused with a clear reason.
 */
async function copyStart(
  local: GitRunner,
  container: GitRunner,
  to: string,
  top: string,
): Promise<string> {
  const roots = textOf(
    await container(
      ["rev-list", "--max-parents=0", "--end-of-options", to],
      "read the history",
    ),
  )
    .split("\n")
    .filter(Boolean);
  const [root] = roots;
  if (roots.length !== 1 || !root || !OBJECT_ID.test(root))
    refuse(
      `The shared copy's history has ${roots.length === 0 ? "no starting commit" : "more than one starting commit (other history was merged in)"}; World pulls only commits that follow the one copied in.`,
    );
  const notHere = `${top} doesn't hold the commit ${root.slice(0, 12)} that the shared copy started from; only the latest commit was copied in, so pull into the repository it came from.`;
  const known = await local(
    ["cat-file", "-e", "--end-of-options", `${root}^{commit}`],
    "read the history",
    { allowExit: [1, 128] },
  );
  if (known.code !== 0) refuse(notHere);
  const holders = await local(
    [
      "for-each-ref",
      "--count=1",
      "--format=%(refname)",
      `--contains=${root}`,
      "refs/heads/",
      "refs/remotes/",
      "refs/tags/",
    ],
    "read the history",
  );
  if (
    textOf(holders)
      .split("\n")
      .filter((ref) => ref && !ref.startsWith("refs/heads/share/")).length === 0
  )
    refuse(notHere);
  return root;
}

/** Whether any worktree of the local repository has `ref` checked out. */
async function checkedOut(local: GitRunner, ref: string): Promise<boolean> {
  const listed = await local(
    ["worktree", "list", "--porcelain", "-z"],
    "read the checked-out branches",
    { maxOutputBytes: 8 * 1024 * 1024 },
  );
  return foldersOf(textOf(listed), ref).length > 0;
}

/** Check a repository pull and work out what it would change. */
export async function planRepositoryPull(
  item: RepositoryItem,
  ports: CopyInPorts & { shareId: string },
  update: PairBoxUpdate,
  /** A preview passes World's temporary folder, and the commits are reviewed in it. */
  review?: { dir: string },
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
  if (await checkedOut(local, ref)) refuse(checkedOutReason(branchName, top));
  const from = await commitOf(local, ref);
  const container = await update.repository(
    `${COPY_IN_PATHS.workspace}/${item.folder}`,
    item.folder,
  );
  const to = await commitOf(container, `refs/heads/${item.branch}`);
  if (!to)
    refuse(`The shared copy of ${item.folder} has no branch "${item.branch}".`);
  const expected = { old_commit: from, new_commit: to };
  const note = await update.uncommittedNote(container, item.branch);
  const since = from ?? (await copyStart(local, container, to, top));
  const base = {
    kind: "repository",
    branch: item.branch,
    ref,
    from,
    to,
  } as const;
  if (from === to || since === to)
    return {
      top,
      local,
      container,
      since,
      branchName,
      change: { ...base, commits: 0, files: [], files_total: 0 },
      note,
      expected,
    };
  if (from && !(await isAncestor(container, from, to)))
    refuse(
      `${branchName} in ${top} has commits the shared copy doesn't; World never overwrites it.`,
    );
  const commits = await commitCount(container, since, to);
  const { paths, total } = await changedPaths(container, since, to);
  const reviewed = review
    ? await reviewPull({
        process: ports.process,
        update,
        container,
        local,
        branch: item.branch,
        since,
        to,
        commits,
        dir: review.dir,
      })
    : undefined;
  return {
    top,
    local,
    container,
    since,
    branchName,
    change: {
      ...base,
      commits,
      files: paths.map(sanitizeDiffLine),
      files_total: total,
      ...(reviewed ? { review: reviewed } : {}),
    },
    note,
    expected,
  };
}

/** A preview's status for a plan. */
export function repositoryPullVerdict(plan: RepositoryPullPlan) {
  return plan.change.from === plan.change.to || plan.change.commits === 0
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
  if (change.from === change.to || change.commits === 0)
    return { plan, pulled: false };
  const file = join(tools.dir, `${item.folder}.bundle`);
  await tools.update.bundleOut(plan.container, {
    branch: item.branch,
    since: plan.since,
    localFile: file,
  });
  const quarantine = join(tools.dir, "verify");
  await mkdir(quarantine);
  await verifyIncoming({
    process: ports.process,
    local,
    bundle: file,
    branch: item.branch,
    since: plan.since,
    to: change.to,
    dir: quarantine,
  });
  const source = `refs/heads/${item.branch}`;
  // The verified commits' objects only; no ref is written by the fetch.
  await local(
    [
      ...QUIET_WRITE,
      "fetch",
      "--quiet",
      "--no-tags",
      "--no-write-fetch-head",
      "--no-recurse-submodules",
      "--",
      file,
      source,
    ],
    "save the pulled branch",
    { timeoutMs: GIT_BUNDLE_TIMEOUT_MS },
  );
  if (await checkedOut(local, change.ref))
    refuse(checkedOutReason(branchName, plan.top));
  // Moves only from the previewed value; an empty old value means the ref
  // must not exist yet.
  const moved = await local(
    [
      ...QUIET_WRITE,
      "update-ref",
      "-m",
      "World pull",
      change.ref,
      change.to,
      change.from ?? "",
    ],
    "save the pulled branch",
    { allowExit: [1, 128] },
  );
  if (moved.code !== 0)
    refuse(
      `${branchName} changed on this computer while World pulled; preview again.`,
    );
  return { plan, pulled: true };
}

const checkedOutReason = (branchName: string, top: string) =>
  `${branchName} is checked out in ${top} or one of its worktrees; switch to another branch first. World never changes your checkout.`;
