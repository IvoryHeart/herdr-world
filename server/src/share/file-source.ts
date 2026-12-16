/**
 * The file side of a copy-in on this computer (openspec share-world, D3,
 * task 2.4): one chosen regular file, read once through a descriptor that
 * refuses a link, into World's own temporary folder. The scan and the copy
 * both use that one staged copy, so what is scanned is exactly what enters
 * the container, even if the original changes meanwhile.
 */
import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { lstat, open, realpath, writeFile } from "node:fs/promises";
import { basename, join, normalize } from "node:path";
import { exposesHomeSecrets } from "../containers/run-spec";
import { isFullPath, isPlainName } from "./copy-in-items";
import { CopyInError, errorCode, refuse } from "./copy-step";
import { contentKindsIn, pathFindings, shownPath } from "./secret-scan";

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

/**
 * Open the file itself, never through a link at its last part, and without
 * waiting: a named pipe with no writer opens at once (and is then refused as
 * not a regular file) instead of holding the copy until someone writes.
 */
async function openNoFollow(path: string) {
  try {
    return await open(
      path,
      constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
    );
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

const changed = (path: string) =>
  `${path} changed while World read it; try again.`;

async function realpathOrNull(path: string): Promise<string | null> {
  try {
    return await realpath(path);
  } catch {
    return null;
  }
}

/** Whether `path` (not following a link there) is the file with this device and inode. */
async function sameFile(
  path: string,
  open: { dev: number; ino: number },
): Promise<boolean> {
  try {
    const info = await lstat(path);
    return info.isFile() && info.dev === open.dev && info.ino === open.ino;
  } catch {
    return false;
  }
}

/**
 * Check and stage one file: a full path, outside the home folder's hidden
 * folders (also after following any folder link on the way), a regular file
 * (not a link, folder or device) no larger than `MAX_COPY_FILE_BYTES`, with a
 * plain name.
 */
export async function stageFile(
  input: {
    path: string;
    homeDir: string;
    /** @internal Tests run this between the open and the path check. */
    afterOpen?: () => Promise<void>;
  },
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
    await input.afterOpen?.();
    if (!info.isFile()) refuse(`${path} isn't a regular file.`);
    if (info.size > MAX_COPY_FILE_BYTES)
      refuse(
        `${path} is larger than ${MAX_COPY_FILE_BYTES / 1024 / 1024} MB; World copies files up to that size.`,
      );
    // A folder link on the way could lead into a hidden folder; the real
    // path is checked too, and it must name the very file that is open: a
    // folder on the way swapped between the open and this check would make
    // the check look at one file while the bytes come from another.
    const real = await realpathOrNull(path);
    if (real === null) refuse(changed(path));
    if (exposesHomeSecrets(real, home)) refuse(hidden);
    if (!(await sameFile(real, info))) refuse(changed(path));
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
      if (length > info.size) refuse(changed(path));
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
  const findings = pathFindings(path);
  const shown = shownPath(path);
  for (const found of contentKindsIn(file.bytes))
    findings.push(`${shown}: ${found}`);
  return findings;
}

/** The SHA-256 of some bytes, as lowercase hex. */
export function sha256Of(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}
