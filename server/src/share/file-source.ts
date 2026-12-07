/**
 * The file side of a copy-in on this computer (openspec share-world, D3,
 * task 2.4): one chosen regular file, read once through a descriptor that
 * refuses a link, into World's own temporary folder. The scan and the copy
 * both use that one staged copy, so what is scanned is exactly what enters
 * the container, even if the original changes meanwhile.
 */
import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { open, realpath, writeFile } from "node:fs/promises";
import { basename, join, normalize } from "node:path";
import { exposesHomeSecrets } from "../containers/run-spec";
import { isFullPath, isPlainName } from "./copy-in-items";
import { CopyInError, errorCode, refuse } from "./copy-step";
import { secretFileKind, secretKindsIn } from "./secret-scan";

/** @internal Largest file one copy-in item may carry. */
export const MAX_COPY_FILE_BYTES = 16 * 1024 * 1024;

/** A file read into World's temporary folder, ready to scan and send. */
export type StagedFile = {
  /** The name it gets in the container. */
  name: string;
  /** The staged copy in World's temporary folder. */
  staged: string;
  bytes: Uint8Array;
};

/** Open the file itself, never through a link at its last part. */
async function openNoFollow(path: string) {
  try {
    return await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  } catch (error) {
    const code = errorCode(error);
    if (code === "ELOOP")
      refuse(`${path} is a link; choose the file it points to.`);
    if (code === "ENOENT") refuse(`${path} doesn't exist.`);
    if (code === "EACCES" || code === "EPERM")
      refuse(`World may not read ${path}.`);
    throw new CopyInError("failed", `World couldn't read ${path}.`);
  }
}

/**
 * Check and stage one file: a full path, outside the home folder's hidden
 * folders (also after following any folder link on the way), a regular file
 * (not a link, folder or device) no larger than `MAX_COPY_FILE_BYTES`, with a
 * plain name.
 */
export async function stageFile(
  input: { path: string; homeDir: string },
  dir: string,
): Promise<StagedFile> {
  const { path } = input;
  if (!isFullPath(path)) refuse("Choose the file by its full path.");
  const home = normalize(input.homeDir);
  const hidden = `${path} is in your home folder's hidden folders (keys and logins); World never copies those.`;
  if (exposesHomeSecrets(path, home)) refuse(hidden);
  const name = basename(path);
  if (!isPlainName(name))
    refuse(
      `The file name "${name}" must be plain letters, digits, dots, dashes or underscores.`,
    );
  const handle = await openNoFollow(path);
  try {
    const info = await handle.stat();
    if (!info.isFile()) refuse(`${path} isn't a regular file.`);
    if (info.size > MAX_COPY_FILE_BYTES)
      refuse(
        `${path} is larger than ${MAX_COPY_FILE_BYTES / 1024 / 1024} MB; World copies files up to that size.`,
      );
    // A folder link on the way could lead into a hidden folder; the real
    // path is checked too.
    if (exposesHomeSecrets(await realpath(path), home)) refuse(hidden);
    // One byte past its size shows a file that grew while it was read.
    const buffer = Buffer.alloc(info.size + 1);
    let length = 0;
    for (;;) {
      const { bytesRead } = await handle.read(
        buffer,
        length,
        buffer.length - length,
        null,
      );
      if (bytesRead === 0) break;
      length += bytesRead;
      if (length > info.size)
        refuse(`${path} changed while World read it; try again.`);
    }
    const bytes = buffer.subarray(0, length);
    const staged = join(dir, name);
    await writeFile(staged, bytes, { mode: 0o600, flag: "wx" });
    return { name, staged, bytes };
  } finally {
    await handle.close();
  }
}

/** The secrets in a staged file, each as "path: kind". Binary files are scanned too. */
export function scanFile(path: string, file: StagedFile): string[] {
  const findings: string[] = [];
  const kind = secretFileKind(path);
  if (kind) findings.push(`${path}: ${kind}`);
  // latin1 keeps every byte, so a key inside a binary file is still seen.
  for (const found of secretKindsIn(Buffer.from(file.bytes).toString("latin1")))
    findings.push(`${path}: ${found}`);
  return findings;
}

/** The SHA-256 of some bytes, as lowercase hex. */
export function sha256Of(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}
