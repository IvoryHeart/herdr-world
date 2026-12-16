/**
 * Copy-in (openspec share-world, D3, task 2.4): copy the person's chosen
 * repository branches and files from this computer into a running share
 * container, once. Each item is checked and scanned for secrets on its own;
 * a refused or failed item never stops the others.
 *
 * - A repository is packed with `git bundle` here, streamed into the
 *   container and cloned there as `/workspace/<name>`, so no network or
 *   credential is needed. Only the branch's current commit is packed (same
 *   commit id, no parent, no older object: `bundleTip`), so the scan of that
 *   commit's files covers everything that enters; a secret committed and
 *   later deleted never does. The container's copy is shallow at that commit.
 * - A file is read once into World's temporary folder, scanned, streamed in
 *   and named `/workspace/shared/<name>`.
 *
 * World's temporary folder for an item is removed when the item ends, and a
 * staged file in the container is removed whether or not the copy worked.
 */
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import type { CopyInItem, CopyInResult } from "./copy-in-items";
import type { CopyProcess } from "./copy-process";
import { CopyInError, failureOf } from "./copy-step";
import { scanFile, stageFile } from "./file-source";
import {
  COPY_IN_PATHS,
  type PairBoxCopy as Copier,
  type CopyTarget,
  pairBoxCopy,
} from "./pair-box-copy";
import {
  bundleTip,
  findingsSentence,
  inspectRepository,
  scanBranch,
} from "./repository-source";
import { OPAQUE_KIND } from "./secret-scan";

export type CopyInPorts = {
  process: CopyProcess;
  /** The home folder, only to refuse its hidden folders. */
  homeDir: string;
  /** Where World makes its temporary folders (the system's, in the service). */
  tempRoot: string;
  /** A fresh unique name part for staged files. */
  newId: () => string;
  /** @internal Tests run this between a chosen file's open and its path check. */
  afterSourceOpen?: () => Promise<void>;
};

/**
 * The refusal for an item whose scan found anything ("so this wasn't
 * <done>"), or null when it found nothing.
 */
export function findingsReason(
  findings: string[],
  done = "copied",
): string | null {
  if (findings.length === 0) return null;
  if (findings.every((finding) => finding.endsWith(OPAQUE_KIND)))
    return `World can't look inside compressed archives to check them for secrets, so this wasn't ${done}: ${findingsSentence(findings)}.`;
  return `World found what looks like a secret, so this wasn't ${done}: ${findingsSentence(findings)}.`;
}

/** Refuse an item whose scan found anything, naming each path and kind. */
export function refuseFindings(findings: string[], done = "copied"): void {
  const reason = findingsReason(findings, done);
  if (reason) throw new CopyInError("refused", reason);
}

/** Run `work` with a staged path in the container, removed afterwards either way. */
export async function withStaged<T>(
  copier: Copier,
  local: string,
  work: (remote: string) => Promise<T>,
): Promise<T> {
  const remote = await copier.send(local);
  try {
    return await work(remote);
  } finally {
    await copier.remove(remote).catch(() => {});
  }
}

async function copyRepository(
  item: Extract<CopyInItem, { kind: "repository" }>,
  ports: CopyInPorts,
  copier: Copier,
  dir: string,
): Promise<string> {
  const source = await inspectRepository(ports.process, {
    path: item.path,
    branch: item.branch,
    homeDir: ports.homeDir,
  });
  const dest = `${COPY_IN_PATHS.workspace}/${source.name}`;
  const what = `A folder named ${source.name}`;
  await copier.requireFree(dest, what);
  refuseFindings(await scanBranch(ports.process, source));
  const bundle = await bundleTip(ports.process, source, dir);
  await withStaged(copier, bundle, (remote) =>
    copier.cloneTip(
      remote,
      { branch: source.branch, commit: source.commit },
      dest,
      what,
    ),
  );
  return dest;
}

async function copyFile(
  item: Extract<CopyInItem, { kind: "file" }>,
  ports: CopyInPorts,
  copier: Copier,
  dir: string,
): Promise<string> {
  const file = await stageFile(
    {
      path: item.path,
      homeDir: ports.homeDir,
      afterOpen: ports.afterSourceOpen,
    },
    dir,
  );
  const dest = `${COPY_IN_PATHS.shared}/${file.name}`;
  await copier.requireFree(dest, `A file named ${file.name}`);
  refuseFindings(scanFile(item.path, file));
  await withStaged(copier, file.staged, (remote) => copier.place(remote, dest));
  return dest;
}

/** Run `work` in a fresh World temporary folder, removed afterwards either way. */
export async function withTempFolder<T>(
  tempRoot: string,
  prefix: string,
  work: (dir: string) => Promise<T>,
): Promise<T> {
  const dir = await mkdtemp(join(tempRoot, prefix));
  try {
    return await work(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function copyOne(
  item: CopyInItem,
  ports: CopyInPorts,
  copier: Copier,
): Promise<CopyInResult> {
  return withTempFolder(ports.tempRoot, "herdr-world-copy-in-", async (dir) => {
    try {
      const destination =
        item.kind === "repository"
          ? await copyRepository(item, ports, copier, dir)
          : await copyFile(item, ports, copier, dir);
      return { item, status: "copied", destination };
    } catch (error) {
      return { item, ...failureOf(error, "World couldn't copy this item.") };
    }
  });
}

/** Copy each item into the target container in order; one result per item. */
export async function copyIn(
  items: readonly CopyInItem[],
  target: CopyTarget,
  ports: CopyInPorts,
): Promise<CopyInResult[]> {
  const copier = pairBoxCopy(ports.process, target, ports.newId);
  // Tidying is a courtesy: a failure here is no reason not to copy.
  await copier.clearStale().catch(() => {});
  const results: CopyInResult[] = [];
  for (const item of items) results.push(await copyOne(item, ports, copier));
  return results;
}
