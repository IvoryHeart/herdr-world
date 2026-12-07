/**
 * The repository side of a copy-in on this computer (openspec share-world,
 * D3, task 2.4): check the chosen work tree and branch, scan the branch's
 * tracked files for secrets, and pack the branch into a `git bundle`, so the
 * container can clone it with no network and no credentials.
 *
 * The scan reads the branch's tip as committed (not the working folder, and
 * not its history), bounded by file count and size; binary files are
 * skipped. Every git call is a fixed argv through the injected process.
 */
import { stat } from "node:fs/promises";
import { basename, isAbsolute, join, normalize } from "node:path";
import { exposesHomeSecrets } from "../containers/run-spec";
import { isFullPath, isPlainBranch, isPlainName } from "./copy-in-items";
import type { CopyProcess } from "./copy-process";
import { CopyInError, refuse, runStep, textOf } from "./copy-step";
import { secretFileKind, secretKindsIn } from "./secret-scan";

/** @internal Most tracked files the scan reads; a larger branch is refused. */
export const MAX_SCAN_FILES = 20_000;
/** @internal Most bytes of tracked files the scan reads; a larger branch is refused. */
export const MAX_SCAN_BYTES = 64 * 1024 * 1024;
/** Largest bundle World streams into a container in one copy. */
const MAX_BUNDLE_BYTES = 512 * 1024 * 1024;
/** Most findings a refusal lists; the rest are counted. */
const MAX_LISTED_FINDINGS = 10;

const GIT_TIMEOUT_MS = 30_000;
const BUNDLE_TIMEOUT_MS = 120_000;
/** Git's own test for binary content: a NUL in the first 8000 bytes. */
const BINARY_PROBE_BYTES = 8000;
const OBJECT_ID = /^[0-9a-f]{40}([0-9a-f]{24})?$/;

/** A checked repository and the commit its branch names right now. */
export type RepositorySource = {
  /** The work tree's top folder, as git reports it. */
  top: string;
  /** The folder name it gets in the container. */
  name: string;
  branch: string;
  commit: string;
};

const git = (top: string, ...args: string[]) => ["git", "-C", top, ...args];

/**
 * Check that `path` is the top of a git work tree outside the home folder's
 * hidden folders, that its name can be a folder name, and that `branch` is
 * one of its branches.
 */
export async function inspectRepository(
  process: CopyProcess,
  input: { path: string; branch: string; homeDir: string },
): Promise<RepositorySource> {
  const { path, branch } = input;
  if (!isFullPath(path)) refuse("Choose the repository by its full path.");
  if (!isPlainBranch(branch))
    refuse(`"${branch}" isn't a branch name World can copy.`);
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
  const name = basename(top);
  if (!isPlainName(name))
    refuse(
      `The folder name "${name}" must be plain letters, digits, dots, dashes or underscores.`,
    );
  const found = await runStep(
    process,
    git(
      top,
      "rev-parse",
      "--verify",
      "--quiet",
      "--end-of-options",
      `refs/heads/${branch}^{commit}`,
    ),
    { timeoutMs: GIT_TIMEOUT_MS },
    { tool: "Git", doing: "read the branch", allowExit: [1] },
  );
  const commit = textOf(found).trim();
  if (found.code !== 0 || !OBJECT_ID.test(commit))
    refuse(`${name} has no branch "${branch}".`);
  return { top, name, branch, commit };
}

type TrackedFile = { mode: string; oid: string; size: number; path: string };

/** @internal Parses `git ls-tree -r -z -l`: blobs only, symlinks and submodules left out. */
export function parseTree(output: string): TrackedFile[] {
  const files: TrackedFile[] = [];
  for (const record of output.split("\0")) {
    if (!record) continue;
    const tab = record.indexOf("\t");
    const [mode, type, oid, size] = record.slice(0, tab).split(/ +/);
    const path = record.slice(tab + 1);
    // 120000 is a symlink (its "content" is a link target), 160000 a submodule.
    if (type !== "blob" || mode === "120000" || !oid || !size) continue;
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

function isBinary(bytes: Uint8Array): boolean {
  return bytes.subarray(0, BINARY_PROBE_BYTES).includes(0);
}

/** One sentence listing the findings by path and kind, never the secret. */
export function findingsSentence(findings: string[]): string {
  const listed = findings.slice(0, MAX_LISTED_FINDINGS).join("; ");
  const more = findings.length - MAX_LISTED_FINDINGS;
  return more > 0 ? `${listed}; and ${more} more` : listed;
}

/**
 * The secrets in the branch's tracked files at `commit`, each as
 * "path: kind". Refuses a branch past the scan's file or size bounds.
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
  if (files.length > MAX_SCAN_FILES)
    refuse(
      `${source.name} has more than ${MAX_SCAN_FILES} files on "${source.branch}"; World scans at most that many before copying.`,
    );
  const total = files.reduce((sum, file) => sum + file.size, 0);
  if (total > MAX_SCAN_BYTES)
    refuse(
      `${source.name}'s files on "${source.branch}" are larger than ${MAX_SCAN_BYTES / 1024 / 1024} MB in all; World scans at most that much before copying.`,
    );
  const findings: string[] = [];
  for (const file of files) {
    const kind = secretFileKind(file.path);
    if (kind) findings.push(`${file.path}: ${kind}`);
  }
  const oids = [...new Set(files.map((file) => file.oid))];
  if (oids.length === 0) return findings;
  const batch = await runStep(
    process,
    git(source.top, "cat-file", "--batch"),
    {
      timeoutMs: GIT_TIMEOUT_MS,
      stdin: { text: `${oids.join("\n")}\n` },
      maxOutputBytes: total + oids.length * 128 + 1024,
    },
    { tool: "Git", doing: "read the branch's files" },
  );
  const blobs = parseBatch(batch.stdout);
  const decoder = new TextDecoder();
  for (const file of files) {
    const bytes = blobs.get(file.oid);
    if (!bytes)
      throw new CopyInError("failed", `Git couldn't read ${file.path}.`);
    if (isBinary(bytes)) continue;
    for (const kind of secretKindsIn(decoder.decode(bytes)))
      findings.push(`${file.path}: ${kind}`);
  }
  return findings;
}

/**
 * Pack the branch into `<dir>/<name>.bundle` and check the bundle names the
 * commit that was scanned, so what is copied is what was scanned.
 */
export async function bundleBranch(
  process: CopyProcess,
  source: RepositorySource,
  dir: string,
): Promise<string> {
  const file = join(dir, `${source.name}.bundle`);
  const ref = `refs/heads/${source.branch}`;
  await runStep(
    process,
    git(source.top, "bundle", "create", "--quiet", file, ref),
    { timeoutMs: BUNDLE_TIMEOUT_MS },
    { tool: "Git", doing: "pack the branch" },
  );
  const heads = await runStep(
    process,
    git(source.top, "bundle", "list-heads", file),
    { timeoutMs: GIT_TIMEOUT_MS },
    { tool: "Git", doing: "check the packed branch" },
  );
  if (!textOf(heads).split("\n").includes(`${source.commit} ${ref}`))
    refuse(`"${source.branch}" changed while World was copying it; try again.`);
  if ((await stat(file)).size > MAX_BUNDLE_BYTES)
    refuse(
      `${source.name}'s "${source.branch}" is larger than ${MAX_BUNDLE_BYTES / 1024 / 1024} MB packed; World copies at most that much at once.`,
    );
  return file;
}
