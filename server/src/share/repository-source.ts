/**
 * The repository side of a copy-in on this computer (openspec share-world,
 * D3, task 2.4): check the chosen work tree and branch, scan the branch's
 * tracked files for secrets, and pack the branch into a `git bundle`, so the
 * container can clone it with no network and no credentials.
 *
 * The scan reads the branch's tip as committed (not the working folder):
 * the commit's own text and every file's path and content. The copy-in sends
 * only that tip commit (`bundleTip`), never older history,
 * so the scan covers everything that enters the container; it is bounded by
 * file count and size. Binary files are scanned as bytes, a symlink's target
 * as text, and a submodule has no object in the bundle. Every git call is a fixed argv through the injected process.
 */
import { stat } from "node:fs/promises";
import { basename, isAbsolute, join, normalize } from "node:path";
import { exposesHomeSecrets } from "../containers/run-spec";
import { isFullPath, isPlainBranch, isPlainName } from "./copy-in-items";
import type { CopyProcess } from "./copy-process";
import { CopyInError, refuse, runStep, textOf } from "./copy-step";
import {
  bundleNames,
  commitOf,
  GIT,
  GIT_TIMEOUT_MS,
  git,
  localGit,
  QUIET_WRITE,
} from "./git-history";
import {
  contentKindsIn,
  pathFindings,
  secretKindsIn,
  shownPath,
} from "./secret-scan";

/** Most blobs the scan reads; a larger set is refused. */
export const MAX_SCAN_FILES = 20_000;
/** Most bytes of blobs the scan reads; a larger set is refused. */
export const MAX_SCAN_BYTES = 64 * 1024 * 1024;
/** Most commits whose own text (author, committer, message) the scan reads. */
const MAX_SCAN_COMMITS = 10_000;
/** Most bytes of commit text the scan reads; more is refused. */
const MAX_SCAN_COMMIT_BYTES = 16 * 1024 * 1024;
/** Largest bundle World streams into or out of a container in one copy. */
export const MAX_BUNDLE_BYTES = 512 * 1024 * 1024;
/** Most findings a refusal lists; the rest are counted. */
const MAX_LISTED_FINDINGS = 10;

const BUNDLE_TIMEOUT_MS = 120_000;
/** Git's own test for binary content: a NUL in the first 8000 bytes. */
const BINARY_PROBE_BYTES = 8000;

/** A checked repository and the commit its branch names right now. */
export type RepositorySource = {
  /** The work tree's top folder, as git reports it. */
  top: string;
  /** The folder name it gets in the container. */
  name: string;
  branch: string;
  commit: string;
};

/**
 * Check that `path` is the top of a git work tree outside the home folder's
 * hidden folders (also as git reports its top); returns that top.
 */
export async function inspectWorkTree(
  process: CopyProcess,
  input: { path: string; homeDir: string },
): Promise<string> {
  const { path } = input;
  if (!isFullPath(path)) refuse("Choose the repository by its full path.");
  const homeDir = normalize(input.homeDir);
  const homeRefusal =
    "That repository holds your home folder's hidden folders (keys and logins); World never copies those.";
  if (exposesHomeSecrets(path, homeDir)) refuse(homeRefusal);
  const where = await runStep(
    process,
    git(
      path,
      "rev-parse",
      "--is-inside-work-tree",
      "--show-prefix",
      "--show-toplevel",
    ),
    { timeoutMs: GIT_TIMEOUT_MS },
    { tool: "Git", doing: "read the repository", allowExit: [128] },
  );
  const [inside, prefix, top = ""] = textOf(where).split("\n");
  if (where.code !== 0 || inside !== "true" || !isAbsolute(top))
    refuse(`${path} isn't a git repository's working folder.`);
  if (prefix !== "")
    refuse(`${path} is inside a repository; choose its top folder.`);
  if (exposesHomeSecrets(normalize(top), homeDir)) refuse(homeRefusal);
  return top;
}

/**
 * Check that `path` is the top of a git work tree outside the home folder's
 * hidden folders, that its name can be a folder name, and that `branch` is
 * one of its branches.
 */
export async function inspectRepository(
  process: CopyProcess,
  input: { path: string; branch: string; homeDir: string },
): Promise<RepositorySource> {
  const { branch } = input;
  if (!isFullPath(input.path))
    refuse("Choose the repository by its full path.");
  if (!isPlainBranch(branch))
    refuse(`"${branch}" isn't a branch name World can copy.`);
  const top = await inspectWorkTree(process, input);
  const name = basename(top);
  if (!isPlainName(name))
    refuse(
      `The folder name "${name}" must be plain letters, digits, dots, dashes or underscores.`,
    );
  const commit = await commitOf(localGit(process, top), `refs/heads/${branch}`);
  if (!commit) refuse(`${name} has no branch "${branch}".`);
  return { top, name, branch, commit };
}

type TrackedFile = { mode: string; oid: string; size: number; path: string };

/** One blob the scan reads: its object id, size in bytes and a path it has. */
export type ScannedBlob = { oid: string; size: number; path: string };

/** @internal Parses `git ls-tree -r -z -l`: blobs only (symlinks included), submodules left out. */
export function parseTree(output: string): TrackedFile[] {
  const files: TrackedFile[] = [];
  for (const record of output.split("\0")) {
    if (!record) continue;
    const tab = record.indexOf("\t");
    const [mode, type, oid, size] = record.slice(0, tab).split(/ +/);
    const path = record.slice(tab + 1);
    // A symlink (120000) is a blob whose content is its target, and the
    // bundle carries it, so it is scanned as text. A submodule (160000) is
    // type "commit": no object of it travels, only its path and commit id.
    if (type !== "blob" || !oid || !size) continue;
    files.push({ mode, oid, size: Number(size), path });
  }
  return files;
}

/** @internal Splits `git cat-file --batch` output into each object's bytes. */
export function parseBatch(output: Uint8Array): Map<string, Uint8Array> {
  const blobs = new Map<string, Uint8Array>();
  let at = 0;
  while (at < output.length) {
    const end = output.indexOf(10, at);
    if (end < 0) break;
    const [oid, type, size] = new TextDecoder()
      .decode(output.subarray(at, end))
      .split(" ");
    at = end + 1;
    if (!oid || type === "missing" || size === undefined) continue;
    const length = Number(size);
    blobs.set(oid, output.subarray(at, at + length));
    at += length + 1;
  }
  return blobs;
}

/** Whether bytes look binary by git's own test (a NUL near the start). */
export function isBinary(bytes: Uint8Array): boolean {
  return bytes.subarray(0, BINARY_PROBE_BYTES).includes(0);
}

/** One sentence listing the findings by path and kind, never the secret. */
export function findingsSentence(findings: string[]): string {
  const listed = findings.slice(0, MAX_LISTED_FINDINGS).join("; ");
  const more = findings.length - MAX_LISTED_FINDINGS;
  return more > 0 ? `${listed}; and ${more} more` : listed;
}

/**
 * Which scan bound a set of blobs passes, if any: more than
 * `MAX_SCAN_FILES` blobs, or more than `MAX_SCAN_BYTES` in all.
 */
export function exceedsScanBounds(
  blobs: readonly ScannedBlob[],
): "files" | "bytes" | null {
  if (blobs.length > MAX_SCAN_FILES) return "files";
  const total = blobs.reduce((sum, blob) => sum + blob.size, 0);
  return total > MAX_SCAN_BYTES ? "bytes" : null;
}

/**
 * The secrets in the given blobs of the repository at `top`, each as
 * "path: kind": names that are secret files, then contents the recognizer
 * matches. Every blob that travels is read: text, binary (as bytes) and a
 * symlink's target; a compressed archive is a finding of its own kind. The
 * caller checks the bounds first (`exceedsScanBounds`).
 */
export async function scanBlobs(
  process: CopyProcess,
  top: string,
  blobs: readonly ScannedBlob[],
): Promise<string[]> {
  const findings: string[] = [];
  for (const blob of blobs) findings.push(...pathFindings(blob.path));
  const oids = [...new Set(blobs.map((blob) => blob.oid))];
  if (oids.length === 0) return findings;
  const total = blobs.reduce((sum, blob) => sum + blob.size, 0);
  const contents = await readObjects(process, top, oids, total, "files");
  for (const blob of blobs) {
    const bytes = contents.get(blob.oid);
    if (!bytes)
      throw new CopyInError(
        "failed",
        `Git couldn't read ${shownPath(blob.path)}.`,
      );
    for (const kind of contentKindsIn(bytes))
      findings.push(`${shownPath(blob.path)}: ${kind}`);
  }
  return findings;
}

/** The objects `oids` of the repository at `top`, read in one bounded `cat-file --batch`. */
async function readObjects(
  process: CopyProcess,
  top: string,
  oids: readonly string[],
  maxBytes: number,
  what: string,
): Promise<Map<string, Uint8Array>> {
  const batch = await runStep(
    process,
    git(top, "cat-file", "--batch"),
    {
      timeoutMs: GIT_TIMEOUT_MS,
      stdin: { text: `${oids.join("\n")}\n` },
      maxOutputBytes: maxBytes + oids.length * 128 + 1024,
    },
    { tool: "Git", doing: `read the branch's ${what}` },
  );
  return parseBatch(batch.stdout);
}

/**
 * The secrets in the text of the commits that travel (author, committer,
 * message and every other header), each as "commit <id>: kind". A commit
 * travels with its files, and its message is as easy a place to paste a
 * token as a file. Refuses more than `MAX_SCAN_COMMITS` commits, and
 * fails past `MAX_SCAN_COMMIT_BYTES` of their text or when any can't be read:
 * a scan that couldn't read everything never lets the branch through.
 */
export async function scanCommits(
  process: CopyProcess,
  top: string,
  commits: readonly string[],
): Promise<string[]> {
  if (commits.length === 0) return [];
  if (commits.length > MAX_SCAN_COMMITS)
    refuse(
      `More than ${MAX_SCAN_COMMITS} commits would travel; World scans at most that many.`,
    );
  const texts = await readObjects(
    process,
    top,
    commits,
    MAX_SCAN_COMMIT_BYTES,
    "commits",
  );
  const findings: string[] = [];
  for (const commit of commits) {
    const bytes = texts.get(commit);
    if (!bytes)
      throw new CopyInError(
        "failed",
        `Git couldn't read commit ${commit.slice(0, 12)}.`,
      );
    for (const kind of secretKindsIn(Buffer.from(bytes).toString("latin1")))
      findings.push(`commit ${commit.slice(0, 12)}: ${kind}`);
  }
  return findings;
}

/**
 * The secrets in what a copy-in sends: the commit's own text, then the
 * branch's tracked files at `commit` by path and content, each as
 * "commit <id>: kind" or "path: kind". Refuses a branch past the scan's file or size bounds.
 */
export async function scanBranch(
  process: CopyProcess,
  source: RepositorySource,
): Promise<string[]> {
  const tree = await runStep(
    process,
    git(source.top, "ls-tree", "-r", "-z", "-l", "--full-tree", source.commit),
    { timeoutMs: GIT_TIMEOUT_MS, maxOutputBytes: MAX_SCAN_FILES * 1024 },
    { tool: "Git", doing: "list the branch's files" },
  );
  const files = parseTree(textOf(tree));
  const exceeded = exceedsScanBounds(files);
  if (exceeded === "files")
    refuse(
      `${source.name} has more than ${MAX_SCAN_FILES} files on "${source.branch}"; World scans at most that many before copying.`,
    );
  if (exceeded === "bytes")
    refuse(
      `${source.name}'s files on "${source.branch}" are larger than ${MAX_SCAN_BYTES / 1024 / 1024} MB in all; World scans at most that much before copying.`,
    );
  return [
    ...(await scanCommits(process, source.top, [source.commit])),
    ...(await scanBlobs(process, source.top, files)),
  ];
}

/**
 * Check a freshly made bundle: it names the commit that was scanned (so what
 * is copied is what was scanned) and is within the size limit.
 */
async function checkBundle(
  process: CopyProcess,
  source: RepositorySource,
  file: string,
): Promise<void> {
  const ref = `refs/heads/${source.branch}`;
  const heads = await runStep(
    process,
    git(source.top, "bundle", "list-heads", file),
    { timeoutMs: GIT_TIMEOUT_MS },
    { tool: "Git", doing: "check the packed branch" },
  );
  if (!bundleNames(heads, source.commit, ref))
    refuse(`"${source.branch}" changed while World was copying it; try again.`);
  if ((await stat(file)).size > MAX_BUNDLE_BYTES)
    refuse(
      `${source.name}'s "${source.branch}" is larger than ${MAX_BUNDLE_BYTES / 1024 / 1024} MB packed; World copies at most that much at once.`,
    );
}

/**
 * Pack only the branch's current commit into `<dir>/<name>.bundle` (a
 * copy-in): the commit, its tree and the files in it, with the same commit
 * id and none of its parents or any older object, so a secret committed and
 * later deleted never enters the container. A throwaway shallow repository
 * in `dir` fetches the commit at depth 1 from the source (read only; the
 * source and its checkout are never changed) and bundles it, so the bundle
 * names the commit that was scanned and has no prerequisite. The container
 * lists the commit as a shallow boundary before taking the bundle in.
 */
export async function bundleTip(
  process: CopyProcess,
  source: RepositorySource,
  dir: string,
): Promise<string> {
  const file = join(dir, `${source.name}.bundle`);
  const ref = `refs/heads/${source.branch}`;
  const tip = join(dir, "tip.git");
  await runStep(
    process,
    [...GIT, "init", "--quiet", "--bare", "--template=", "--", tip],
    { timeoutMs: GIT_TIMEOUT_MS },
    { tool: "Git", doing: "prepare the packed branch" },
  );
  await runStep(
    process,
    git(
      tip,
      ...QUIET_WRITE,
      "fetch",
      "--quiet",
      "--no-tags",
      "--no-write-fetch-head",
      "--no-recurse-submodules",
      "--depth=1",
      "--",
      source.top,
      `${ref}:${ref}`,
    ),
    { timeoutMs: BUNDLE_TIMEOUT_MS },
    { tool: "Git", doing: "pack the branch's latest commit" },
  );
  await runStep(
    process,
    git(tip, "bundle", "create", "--quiet", file, ref),
    { timeoutMs: BUNDLE_TIMEOUT_MS },
    { tool: "Git", doing: "pack the branch" },
  );
  await checkBundle(process, source, file);
  return file;
}

/**
 * Pack the commits after `since` up to the branch into
 * `<dir>/<name>.bundle` (a push update) and check the bundle names the
 * commit that was scanned. `since` is the container's commit, so the bundle's
 * only prerequisite is a commit the container has.
 */
export async function bundleBranch(
  process: CopyProcess,
  source: RepositorySource,
  dir: string,
  since: string,
): Promise<string> {
  const file = join(dir, `${source.name}.bundle`);
  await runStep(
    process,
    git(
      source.top,
      "bundle",
      "create",
      "--quiet",
      file,
      `${since}..refs/heads/${source.branch}`,
    ),
    { timeoutMs: BUNDLE_TIMEOUT_MS },
    { tool: "Git", doing: "pack the branch" },
  );
  await checkBundle(process, source, file);
  return file;
}
