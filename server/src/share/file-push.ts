/**
 * Pushing a newer version of a copied file into the share container
 * (openspec share-world, D3 and decision 2, task 2.4a). The file on this
 * computer is checked, read once and scanned exactly as copy-in does; the
 * container's file at `/workspace/shared/<name>` is replaced only if its
 * content still has the hash read for the preview, checked again right
 * before the staged copy is renamed over it.
 */
import type { CopyInPorts } from "./copy-in";
import { findingsReason, refuseFindings, withStaged } from "./copy-in";
import { refuse } from "./copy-step";
import { type StagedFile, scanFile, sha256Of, stageFile } from "./file-source";
import { COPY_IN_PATHS, type PairBoxCopy } from "./pair-box-copy";
import type { PairBoxUpdate } from "./pair-box-update";
import type {
  FileChange,
  FilePushExpected,
  PushItem,
} from "./share-update-items";
import { textChange } from "./text-change";

type FileItem = Extract<PushItem, { kind: "file" }>;

/** A checked file push: what would change, and what the scan found. */
type FilePushPlan = {
  file: StagedFile;
  dest: string;
  change: FileChange;
  expected: FilePushExpected;
  findings: string[];
};

/** The shared file's content hash now; refuses when it is gone. */
async function containerHash(
  update: PairBoxUpdate,
  dest: string,
  name: string,
): Promise<{ sha256: string; bytes: Uint8Array }> {
  const current = await update.readFile(dest);
  if (!current)
    refuse(
      `No file named ${name} is in the container's shared folder; copy it in first.`,
    );
  return { sha256: sha256Of(current.bytes), bytes: current.bytes };
}

/** Check a file push and work out what it would change. */
export async function planFilePush(
  item: FileItem,
  ports: CopyInPorts,
  update: PairBoxUpdate,
  dir: string,
): Promise<FilePushPlan> {
  const file = await stageFile(
    { path: item.path, homeDir: ports.homeDir },
    dir,
  );
  const dest = `${COPY_IN_PATHS.shared}/${file.name}`;
  const current = await containerHash(update, dest, file.name);
  const local = sha256Of(file.bytes);
  const differs = local !== current.sha256;
  return {
    file,
    dest,
    change: {
      kind: "file",
      size_before: current.bytes.byteLength,
      size_after: file.bytes.byteLength,
      differs,
      text: differs ? textChange(current.bytes, file.bytes) : null,
    },
    expected: { container_sha256: current.sha256, local_sha256: local },
    findings: scanFile(item.path, file),
  };
}

/** A preview's status and reason for a plan. */
export function filePushVerdict(plan: FilePushPlan) {
  const reason = findingsReason(plan.findings, "pushed");
  if (reason) return { status: "refused", reason } as const;
  return plan.change.differs
    ? ({ status: "ready" } as const)
    : ({ status: "unchanged" } as const);
}

/**
 * Apply a previewed file push: refuse when either side changed since the
 * preview, then stream the staged copy in and rename it over the shared
 * file. Returns whether anything was replaced.
 */
export async function applyFilePush(
  item: FileItem,
  expected: FilePushExpected,
  ports: CopyInPorts,
  tools: { update: PairBoxUpdate; copier: PairBoxCopy; dir: string },
): Promise<{ plan: FilePushPlan; pushed: boolean }> {
  const plan = await planFilePush(item, ports, tools.update, tools.dir);
  const { file, dest } = plan;
  const moved = `The shared copy of ${file.name} changed since you saw it; pull first.`;
  if (plan.expected.container_sha256 !== expected.container_sha256)
    refuse(moved);
  if (plan.expected.local_sha256 !== expected.local_sha256)
    refuse(`${item.path} changed since you saw it; preview again.`);
  if (!plan.change.differs) return { plan, pushed: false };
  refuseFindings(plan.findings, "pushed");
  await withStaged(tools.copier, file.staged, async (remote) => {
    const now = await containerHash(tools.update, dest, file.name);
    if (now.sha256 !== expected.container_sha256) refuse(moved);
    await tools.update.replaceFile(remote, dest);
  });
  return { plan, pushed: true };
}
