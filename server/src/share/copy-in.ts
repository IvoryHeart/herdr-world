/**
 * Copy-in (openspec share-world, D3, task 2.4): copy the person's chosen
 * repository branches and files from this computer into a running share
 * container, once. Each item is checked and scanned for secrets on its own;
 * a refused or failed item never stops the others.
 *
 * - A repository is packed with `git bundle` here, streamed into the
 *   container and cloned there as `/workspace/<name>`, so no network or
 *   credential is needed. The scan reads the branch's tracked files at the
 *   commit that is packed; its history is not scanned in this step.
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
import { CopyInError } from "./copy-step";
import { scanFile, stageFile } from "./file-source";
import {
  COPY_IN_PATHS,
  type CopyTarget,
  type PairBoxCopy as Copier,
  pairBoxCopy,
} from "./pair-box-copy";
import {
  bundleBranch,
  findingsSentence,
  inspectRepository,
  scanBranch,
} from "./repository-source";

export type CopyInPorts = {
  process: CopyProcess;
  /** The home folder, only to refuse its hidden folders. */
  homeDir: string;
  /** Where World makes its temporary folders (the system's, in the service). */
  tempRoot: string;
  /** A fresh unique name part for staged files. */
  newId: () => string;
};

/** Refuse an item whose scan found anything, naming each path and kind. */
function refuseFindings(findings: string[]): void {
  if (findings.length)
    throw new CopyInError(
      "refused",
      `World found what looks like a secret, so this wasn't copied: ${findingsSentence(findings)}.`,
    );
}

/** Run `work` with a staged path in the container, removed afterwards either way. */
async function withStaged<T>(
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
  await copier.requireFree(dest, `A folder named ${source.name}`);
  refuseFindings(await scanBranch(ports.process, source));
  const bundle = await bundleBranch(ports.process, source, dir);
  await withStaged(copier, bundle, (remote) =>
    copier.clone(remote, source.branch, dest),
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
    { path: item.path, homeDir: ports.homeDir },
    dir,
  );
  const dest = `${COPY_IN_PATHS.shared}/${file.name}`;
  await copier.requireFree(dest, `A file named ${file.name}`);
  refuseFindings(scanFile(item.path, file));
  await withStaged(copier, file.staged, (remote) => copier.place(remote, dest));
  return dest;
}

async function copyOne(
  item: CopyInItem,
  ports: CopyInPorts,
  copier: Copier,
): Promise<CopyInResult> {
  const dir = await mkdtemp(join(ports.tempRoot, "herdr-world-copy-in-"));
  try {
    const destination =
      item.kind === "repository"
        ? await copyRepository(item, ports, copier, dir)
        : await copyFile(item, ports, copier, dir);
    return { item, status: "copied", destination };
  } catch (error) {
    return error instanceof CopyInError
      ? { item, status: error.status, reason: error.message }
      : { item, status: "failed", reason: "World couldn't copy this item." };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** Copy each item into the target container in order; one result per item. */
export async function copyIn(
  items: readonly CopyInItem[],
  target: CopyTarget,
  ports: CopyInPorts,
): Promise<CopyInResult[]> {
  const copier = pairBoxCopy(ports.process, target, ports.newId);
  const results: CopyInResult[] = [];
  for (const item of items) results.push(await copyOne(item, ports, copier));
  return results;
}
