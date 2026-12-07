/**
 * Pulling a shared file from the share container into a folder on this
 * computer (openspec share-world, decision 2, task 2.4a). The container's
 * `/workspace/shared/<name>` is read without following a link, as a regular
 * file within the size limit, and written as a new file only: a name that
 * already exists in the chosen folder is refused, never replaced, and the
 * folder must be a real folder (not a link) outside the home folder's hidden
 * folders. Nothing is scanned: it arrives in the person's own World.
 */
import { lstat, realpath, writeFile } from "node:fs/promises";
import { join, normalize } from "node:path";
import { exposesHomeSecrets } from "../containers/run-spec";
import type { CopyInPorts } from "./copy-in";
import { isFullPath, isPlainName } from "./copy-in-items";
import { CopyInError, errorCode, refuse } from "./copy-step";
import { sha256Of } from "./file-source";
import { COPY_IN_PATHS } from "./pair-box-copy";
import type { PairBoxUpdate } from "./pair-box-update";
import type {
  FileChange,
  FilePullExpected,
  PullItem,
} from "./share-update-items";
import { textChange } from "./text-change";

type FileItem = Extract<PullItem, { kind: "file" }>;

/** A checked file pull: the bytes read and where they would go. */
type FilePullPlan = {
  dest: string;
  bytes: Uint8Array;
  change: FileChange;
  expected: FilePullExpected;
};

/** What is at `path` without following a link there, or null when nothing is. */
async function lstatOrNull(path: string) {
  try {
    return await lstat(path);
  } catch (error) {
    if (errorCode(error) === "ENOENT") return null;
    throw new CopyInError("failed", `World couldn't look at ${path}.`);
  }
}

/**
 * Check the local folder and the new file's path: a full path to a real
 * folder (not a link), outside the home folder's hidden folders, also after
 * following any folder link on the way, with nothing named `name` in it yet.
 */
async function checkDestination(
  folder: string,
  name: string,
  homeDir: string,
): Promise<string> {
  if (!isFullPath(folder)) refuse("Choose the folder by its full path.");
  const home = normalize(homeDir);
  // The new file's own path is checked: the home folder itself is fine,
  // its hidden folders (keys and logins) are not.
  const hidden = `${folder} is in your home folder's hidden folders (keys and logins); World never writes there.`;
  const dest = join(folder, name);
  if (exposesHomeSecrets(dest, home)) refuse(hidden);
  const info = await lstatOrNull(folder);
  if (!info) refuse(`${folder} doesn't exist.`);
  if (info.isSymbolicLink())
    refuse(`${folder} is a link; choose the folder it points to.`);
  if (!info.isDirectory()) refuse(`${folder} isn't a folder.`);
  if (exposesHomeSecrets(join(await realpath(folder), name), home))
    refuse(hidden);
  if (await lstatOrNull(dest))
    refuse(`${dest} already exists; World never replaces a file when pulling.`);
  return dest;
}

/** Check a file pull and work out what it would bring. */
export async function planFilePull(
  item: FileItem,
  ports: CopyInPorts,
  update: PairBoxUpdate,
): Promise<FilePullPlan> {
  if (!isPlainName(item.name))
    refuse(`"${item.name}" isn't a file name World can pull.`);
  const dest = await checkDestination(item.folder, item.name, ports.homeDir);
  const source = `${COPY_IN_PATHS.shared}/${item.name}`;
  const current = await update.readFile(source);
  if (!current)
    refuse(`No file named ${item.name} is in the container's shared folder.`);
  const { bytes } = current;
  return {
    dest,
    bytes,
    change: {
      kind: "file",
      size_before: null,
      size_after: bytes.byteLength,
      differs: true,
      text: textChange(new Uint8Array(), bytes),
    },
    expected: { sha256: sha256Of(bytes) },
  };
}

/**
 * Apply a previewed file pull: refuse when the shared file changed since the
 * preview, then create the new file (never replacing one that appeared
 * meanwhile). Returns where it was written.
 */
export async function applyFilePull(
  item: FileItem,
  expected: FilePullExpected,
  ports: CopyInPorts,
  update: PairBoxUpdate,
): Promise<{ plan: FilePullPlan }> {
  const plan = await planFilePull(item, ports, update);
  if (plan.expected.sha256 !== expected.sha256)
    refuse(
      `The shared copy of ${item.name} changed since you saw it; preview again.`,
    );
  try {
    // "wx" creates only: an existing name, or a link there, is refused.
    await writeFile(plan.dest, plan.bytes, { flag: "wx" });
  } catch (error) {
    if (errorCode(error) === "EEXIST")
      refuse(
        `${plan.dest} already exists; World never replaces a file when pulling.`,
      );
    throw new CopyInError("failed", `World couldn't write ${plan.dest}.`);
  }
  return { plan };
}
