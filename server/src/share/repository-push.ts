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
  scanCommits,
} from "./repository-source";
import { pathFindings } from "./secret-scan";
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

/** What a bundle from `older` carries: every new commit, and every new blob with a path it has. */
type NewObjects = { commits: string[]; blobs: ScannedBlob[] };

/**
 * Every commit and blob the commits after `older` up to `newer` add, each
 * blob with a path it has: exactly what a bundle from `older` carries.
 */
async function newObjects(
  run: GitRunner,
  older: string,
  newer: string,
): Promise<NewObjects> {
  const listed = await run(
    ["rev-list", "--objects", "--end-of-options", `${older}..${newer}`],
    "list the new files",
    { maxOutputBytes: MAX_OBJECT_LIST_BYTES },
  );
  const paths = new Map<string, string>();
  for (const line of textOf(listed).split("\n")) {
    if (!line) continue;
    const space = line.indexOf(" ");
    // A commit is listed alone; a tree or blob with the path it has.
    paths.set(
      space > 0 ? line.slice(0, space) : line,
      space > 0 ? line.slice(space + 1) : "",
    );
  }
  if (paths.size === 0) return { commits: [], blobs: [] };
  const checked = await run(
    ["cat-file", "--batch-check"],
    "list the new files",
    {
      maxOutputBytes: MAX_OBJECT_LIST_BYTES,
      stdin: { text: `${[...paths.keys()].join("\n")}\n` },
    },
  );
  const found: NewObjects = { commits: [], blobs: [] };
  for (const line of textOf(checked).split("\n")) {
    const [oid = "", type, size] = line.split(" ");
    const path = paths.get(oid);
    if (path === undefined) continue;
    if (type === "commit") found.commits.push(oid);
    else if (type === "blob")
      found.blobs.push({ oid, size: Number(size), path });
  }
  return found;
}

/** A header of `git log --raw -z`: `:<old> <new> <oid> <oid> <status>`. */
const RAW_HEADER = /^:\d{6} \d{6} [0-9a-f]+ [0-9a-f]+ ([A-Z])\d*$/;

/** @internal Every path `git log --raw -z --no-renames` reports as added (`A`), each once. */
export function addedPaths(output: string): string[] {
  const parts = output.split("\0");
  const added = new Set<string>();
  for (let at = 0; at < parts.length; at++) {
    const header = RAW_HEADER.exec((parts[at] ?? "").replace(/^\n+/, ""));
    if (!header) continue;
    const path = parts[at + 1] ?? "";
    at += 1;
    if (header[1] === "A" && path) added.add(path);
  }
  return [...added];
}

/**
 * Every path any new commit adds, against each of its parents: a file
 * renamed without changing its bytes, a second name for a blob the
 * container already has, and a name added then removed again all travel as
 * names in the new commits' trees, so each is checked by name even when its
 * content needs no new read. `--no-renames` makes a rename its added name.
 */
async function newPaths(
  run: GitRunner,
  older: string,
  newer: string,
): Promise<string[]> {
  const listed = await run(
    [
      "log",
      "--raw",
      "-z",
      "-m",
      "--no-renames",
      "--no-abbrev",
      "--no-ext-diff",
      "--no-textconv",
      "--format=",
      "--end-of-options",
      `${older}..${newer}`,
    ],
    "list the new files",
    { maxOutputBytes: MAX_OBJECT_LIST_BYTES },
  );
  return addedPaths(textOf(listed));
}

/**
 * The secrets in what the new commits carry: each commit's own text, the
 * name of every path they add, and the content of every new blob (each read
 * once); refuses past the scan's bounds.
 */
async function scanNewCommits(
  process: CopyProcess,
  source: RepositorySource,
  older: string,
): Promise<string[]> {
  const local = localGit(process, source.top);
  const { commits, blobs } = await newObjects(local, older, source.commit);
  const exceeded = exceedsScanBounds(blobs);
  if (exceeded === "files")
    refuse(
      `The new commits on "${source.branch}" add more than ${MAX_SCAN_FILES} files; World scans at most that many before pushing.`,
    );
  if (exceeded === "bytes")
    refuse(
      `The new commits on "${source.branch}" add more than ${MAX_SCAN_BYTES / 1024 / 1024} MB; World scans at most that much before pushing.`,
    );
  const named = new Set(blobs.map((blob) => blob.path));
  const findings = await scanCommits(process, source.top, commits);
  for (const path of await newPaths(local, older, source.commit))
    if (!named.has(path)) findings.push(...pathFindings(path));
  findings.push(...(await scanBlobs(process, source.top, blobs)));
  return findings;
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
    tools.update.fastForward(plan.container, plan.dest, remote, {
      branch: source.branch,
      from,
      to: source.commit,
    }),
  );
  return { plan, pushed: true };
}
