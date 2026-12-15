/**
 * Pushing a newer version of a copied file into the share container
 * (openspec share-world, D3 and decision 2, task 2.4a). The file on this
 * computer is checked, read once and scanned exactly as copy-in does, before
 * anything about its content is worked out: a file the scan refuses has no
 * diff, so a preview never shows a line that holds a secret. The container's
 * file at `/workspace/shared/<name>` is replaced only if its content still
 * has the hash read for the preview, compared and renamed over in one step
 * under the lock every World push takes (`pair-box-update.ts`), so of two
 * pushes from the same version one goes through and the other is refused,
 * its version still on its own computer.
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
  /** What would change; absent when the scan found anything. */
  change?: FileChange;
  differs: boolean;
  expected: FilePushExpected;
  findings: string[];
};

/** The shared file's content hash now; refuses when it is gone. */
async function containerHash(
  update: PairBoxUpdate,
  name: string,
): Promise<{ sha256: string; bytes: Uint8Array }> {
  const current = await update.readFile(COPY_IN_PATHS.shared, name);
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
    {
      path: item.path,
      homeDir: ports.homeDir,
      afterOpen: ports.afterSourceOpen,
    },
    dir,
  );
  const dest = `${COPY_IN_PATHS.shared}/${file.name}`;
  // Scanned before anything is compared, so a refusal carries no content.
  const findings = scanFile(item.path, file);
  const current = await containerHash(update, file.name);
  const local = sha256Of(file.bytes);
  const differs = local !== current.sha256;
  return {
    file,
    dest,
    differs,
    ...(findings.length
      ? {}
      : {
          change: {
            kind: "file",
            size_before: current.bytes.byteLength,
            size_after: file.bytes.byteLength,
            differs,
            text: differs ? textChange(current.bytes, file.bytes) : null,
          },
        }),
    expected: { container_sha256: current.sha256, local_sha256: local },
    findings,
  };
}

/** A preview's status and reason for a plan. */
export function filePushVerdict(plan: FilePushPlan) {
  const reason = findingsReason(plan.findings, "pushed");
  if (reason) return { status: "refused", reason } as const;
  return plan.differs
    ? ({ status: "ready" } as const)
    : ({ status: "unchanged" } as const);
}

/**
 * Apply a previewed file push: refuse when either side changed since the
 * preview, then stream the staged copy in and, in one step in the
 * container, check the shared file is still the previewed version and
 * rename the copy over it. Returns whether anything was replaced, and a
 * note when someone changed the replaced version during the replace.
 */
export async function applyFilePush(
  item: FileItem,
  expected: FilePushExpected,
  ports: CopyInPorts,
  tools: { update: PairBoxUpdate; copier: PairBoxCopy; dir: string },
): Promise<{ plan: FilePushPlan; pushed: boolean; note?: string }> {
  const plan = await planFilePush(item, ports, tools.update, tools.dir);
  const { file } = plan;
  refuseFindings(plan.findings, "pushed");
  const moved = `The shared copy of ${file.name} changed since you saw it; pull first.`;
  if (plan.expected.container_sha256 !== expected.container_sha256)
    refuse(moved);
  if (plan.expected.local_sha256 !== expected.local_sha256)
    refuse(`${item.path} changed since you saw it; preview again.`);
  if (!plan.differs) return { plan, pushed: false };
  const keep = `${file.name}.replaced-${ports.newId()}`;
  const outcome = await withStaged(tools.copier, file.staged, (remote) =>
    tools.update.replaceFile({
      staged: remote,
      dir: COPY_IN_PATHS.shared,
      name: file.name,
      expected: expected.container_sha256,
      keep,
    }),
  );
  if (outcome === "conflict") refuse(moved);
  return {
    plan,
    pushed: true,
    ...(outcome === "kept"
      ? {
          note: `Someone changed ${file.name} in the container while World replaced it; that version is kept as ${COPY_IN_PATHS.shared}/${keep}.`,
        }
      : {}),
  };
}
