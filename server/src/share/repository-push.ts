/**
 * Pushing a newer version of a copied repository branch into the share
 * container (openspec share-world, D3, D4 and decision 2, task 2.4a). Only a
 * fast-forward is sent: the container's branch must be an ancestor of this
 * computer's, and every new commit must descend from it (a merge of history
 * the container lacks is refused, so older history never travels). Only the
 * new commits travel, as a `git bundle` from the
 * container's commit, and every blob they carry is scanned for secrets
 * first (the whole new history, not only its tip). The branch moves only if
 * it still names the commit read for the preview; World never forces it.
 */

import type { CopyInPorts } from "./copy-in";
import { findingsReason, refuseFindings, withStaged } from "./copy-in";
import type { CopyProcess } from "./copy-process";
import { refuse, textOf } from "./copy-step";
import {
  changedPaths,
  commitCount,
  commitOf,
  type GitRunner,
  isAncestor,
  localGit,
  onlyDescendants,
} from "./git-history";
import { COPY_IN_PATHS, type PairBoxCopy } from "./pair-box-copy";
import type { PairBoxUpdate } from "./pair-box-update";
import {
  bundleBranch,
  exceedsScanBounds,
  inspectRepository,
  MAX_SCAN_BYTES,
  MAX_SCAN_FILES,
  type RepositorySource,
  type ScannedBlob,
  scanBlobs,
} from "./repository-source";
import type {
  PushItem,
  RepositoryChange,
  RepositoryExpected,
} from "./share-update-items";

type RepositoryItem = Extract<PushItem, { kind: "repository" }>;

/** A checked push: what would change, and what the scan found. */
type RepositoryPushPlan = {
  source: RepositorySource;
  dest: string;
  container: GitRunner;
  change: RepositoryChange;
  expected: RepositoryExpected;
  findings: string[];
};

/** Most bytes of object listing the scan reads from git. */
const MAX_OBJECT_LIST_BYTES = MAX_SCAN_FILES * 1024;

/**
 * Every blob the commits after `older` up to `newer` add, with a path it
 * has: exactly what a bundle from `older` carries.
 */
async function newBlobs(
  run: GitRunner,
  older: string,
  newer: string,
): Promise<ScannedBlob[]> {
  const listed = await run(
    ["rev-list", "--objects", "--end-of-options", `${older}..${newer}`],
    "list the new files",
    { maxOutputBytes: MAX_OBJECT_LIST_BYTES },
  );
  const paths = new Map<string, string>();
  for (const line of textOf(listed).split("\n")) {
    const space = line.indexOf(" ");
    if (space > 0) paths.set(line.slice(0, space), line.slice(space + 1));
  }
  if (paths.size === 0) return [];
  const checked = await run(
    ["cat-file", "--batch-check"],
    "list the new files",
    {
      maxOutputBytes: MAX_OBJECT_LIST_BYTES,
      stdin: { text: `${[...paths.keys()].join("\n")}\n` },
    },
  );
  const blobs: ScannedBlob[] = [];
  for (const line of textOf(checked).split("\n")) {
    const [oid = "", type, size] = line.split(" ");
    const path = paths.get(oid);
    if (type === "blob" && path !== undefined)
      blobs.push({ oid, size: Number(size), path });
  }
  return blobs;
}

/** The secrets in the new commits' blobs; refuses past the scan's bounds. */
async function scanNewCommits(
  process: CopyProcess,
  source: RepositorySource,
  older: string,
): Promise<string[]> {
  const local = localGit(process, source.top);
  const blobs = await newBlobs(local, older, source.commit);
  const exceeded = exceedsScanBounds(blobs);
  if (exceeded === "files")
    refuse(
      `The new commits on "${source.branch}" add more than ${MAX_SCAN_FILES} files; World scans at most that many before pushing.`,
    );
  if (exceeded === "bytes")
    refuse(
      `The new commits on "${source.branch}" add more than ${MAX_SCAN_BYTES / 1024 / 1024} MB; World scans at most that much before pushing.`,
    );
  return scanBlobs(process, source.top, blobs);
}

/**
 * Check a repository push and work out what it would change: the copy in
 * the container must exist, have the branch, and be behind this computer's
 * branch (a fast-forward).
 */
export async function planRepositoryPush(
  item: RepositoryItem,
  ports: CopyInPorts,
  update: PairBoxUpdate,
): Promise<RepositoryPushPlan> {
  const source = await inspectRepository(ports.process, {
    path: item.path,
    branch: item.branch,
    homeDir: ports.homeDir,
  });
  const dest = `${COPY_IN_PATHS.workspace}/${source.name}`;
  const ref = `refs/heads/${source.branch}`;
  const container = await update.repository(dest, source.name);
  const from = await commitOf(container, ref);
  if (!from)
    refuse(
      `The shared copy of ${source.name} has no branch "${source.branch}".`,
    );
  const expected = { old_commit: from, new_commit: source.commit };
  const base = {
    kind: "repository",
    branch: source.branch,
    ref,
    from,
    to: source.commit,
  } as const;
  if (from === source.commit)
    return {
      source,
      dest,
      container,
      change: { ...base, commits: 0, files: [], files_total: 0 },
      expected,
      findings: [],
    };
  const local = localGit(ports.process, source.top);
  if (!(await isAncestor(local, from, source.commit)))
    refuse(
      `The shared copy of ${source.name} has commits on "${source.branch}" that this computer doesn't; pull first. World never overwrites them.`,
    );
  if (!(await onlyDescendants(local, from, source.commit)))
    refuse(
      `The new commits on "${source.branch}" bring in history that the shared copy of ${source.name} doesn't have (a merge of a branch that started before it); World never sends older history. Rebase them onto the shared commit, or copy the project in again.`,
    );
  const commits = await commitCount(local, from, source.commit);
  const { paths, total } = await changedPaths(local, from, source.commit);
  await update.checkout(container, source.branch);
  const findings = await scanNewCommits(ports.process, source, from);
  return {
    source,
    dest,
    container,
    change: { ...base, commits, files: paths, files_total: total },
    expected,
    findings,
  };
}

/** A preview's status and reason for a plan. */
export function repositoryPushVerdict(plan: RepositoryPushPlan) {
  const reason = findingsReason(plan.findings, "pushed");
  if (reason) return { status: "refused", reason } as const;
  return plan.change.from === plan.change.to
    ? ({ status: "unchanged" } as const)
    : ({ status: "ready" } as const);
}

/**
 * Apply a previewed push: refuse when either side moved since the preview,
 * then pack only the new commits, stream them in and fast-forward.
 * Returns the container path, or null when there was nothing to push.
 */
export async function applyRepositoryPush(
  item: RepositoryItem,
  expected: RepositoryExpected,
  ports: CopyInPorts,
  tools: { update: PairBoxUpdate; copier: PairBoxCopy; dir: string },
): Promise<{ plan: RepositoryPushPlan; pushed: boolean }> {
  const plan = await planRepositoryPush(item, ports, tools.update);
  const { change, source } = plan;
  if (change.from !== expected.old_commit)
    refuse(
      `The shared copy of ${source.name} changed since you saw it; pull first.`,
    );
  if (change.to !== expected.new_commit)
    refuse(
      `"${source.branch}" changed on this computer since you saw it; preview again.`,
    );
  if (change.from === change.to || !change.from) return { plan, pushed: false };
  refuseFindings(plan.findings, "pushed");
  const from = change.from;
  const bundle = await bundleBranch(ports.process, source, tools.dir, from);
  await withStaged(tools.copier, bundle, (remote) =>
    tools.update.fastForward(plan.container, remote, {
      branch: source.branch,
      from,
      to: source.commit,
    }),
  );
  return { plan, pushed: true };
}
