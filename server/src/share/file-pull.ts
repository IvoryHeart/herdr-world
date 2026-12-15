/**
 * Pulling a shared file from the share container into a folder on this
 * computer (openspec share-world, decision 2, task 2.4a). The container's
 * `/workspace/shared/<name>` is read without following a link, as a regular
 * file within the size limit, and written as a new file only: a name that
 * already exists in the chosen folder is refused, never replaced, and the
 * folder must be a real folder (not a link) outside the home folder's hidden
 * folders. The file is written only relative to the folder as pinned right
 * after that check, and published under its name only when whole
 * (`pinned-folder.ts`); a system that can't do that refuses the pull.
 * Nothing is scanned: it arrives in the person's own World.
 */
import { lstat, realpath } from "node:fs/promises";
import { join, normalize } from "node:path";
import { exposesHomeSecrets } from "../containers/run-spec";
import type { CopyInPorts } from "./copy-in";
import { isFullPath, isPlainName } from "./copy-in-items";
import { CopyInError, errorCode, refuse } from "./copy-step";
import { sha256Of } from "./file-source";
import { COPY_IN_PATHS } from "./pair-box-copy";
import type { PairBoxUpdate } from "./pair-box-update";
import {
  type CreateOutcome,
  type PinnedFolder,
  pinFolder,
} from "./pinned-folder";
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
  /** The folder as pinned by its descriptor right after the check; apply only. */
  pinned: PinnedFolder | null;
  /** The new file's name in that folder. */
  name: string;
  bytes: Uint8Array;
  change: FileChange;
  expected: FilePullExpected;
};

/** What is at `path` without following a link there, or null when nothing is. */
async function lstatOrNull(path: string) {
  try {
    return await lstat(path, { bigint: true });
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
  pin: boolean,
): Promise<{ dest: string; pinned: PinnedFolder | null }> {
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
  const real = await realpath(folder);
  if (exposesHomeSecrets(join(real, name), home)) refuse(hidden);
  if (await lstatOrNull(dest))
    refuse(`${dest} already exists; World never replaces a file when pulling.`);
  if (!pin) return { dest, pinned: null };
  // Pinned before anything is awaited from the container: the file is
  // created in this very folder or not at all (`pinned-folder.ts`).
  const pinned = pinFolder(real, info);
  if (!pinned) refuse(CHANGED(folder));
  return { dest, pinned };
}

const CHANGED = (folder: string) =>
  `${folder} changed while World was getting the file; nothing was written. Preview again.`;

/** Check a file pull and work out what it would bring. */
export async function planFilePull(
  item: FileItem,
  ports: CopyInPorts,
  update: PairBoxUpdate,
  pin = false,
): Promise<FilePullPlan> {
  if (!isPlainName(item.name))
    refuse(`"${item.name}" isn't a file name World can pull.`);
  const { dest, pinned } = await checkDestination(
    item.folder,
    item.name,
    ports.homeDir,
    pin,
  );
  try {
    const current = await update.readFile(COPY_IN_PATHS.shared, item.name);
    if (!current)
      refuse(`No file named ${item.name} is in the container's shared folder.`);
    return planOf(dest, pinned, item.name, current.bytes);
  } catch (error) {
    pinned?.close();
    throw error;
  }
}

function planOf(
  dest: string,
  pinned: PinnedFolder | null,
  name: string,
  bytes: Uint8Array,
): FilePullPlan {
  return {
    dest,
    pinned,
    name,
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
  const plan = await planFilePull(item, ports, update, true);
  const { pinned } = plan;
  if (!pinned)
    throw new CopyInError("failed", `World couldn't write ${plan.dest}.`);
  try {
    if (plan.expected.sha256 !== expected.sha256)
      refuse(
        `The shared copy of ${item.name} changed since you saw it; preview again.`,
      );
    // Written privately inside the pinned folder, then published under its
    // name without replacing anything: an existing name, or a link there, is
    // refused and left as it is; a folder replaced meanwhile gets nothing.
    let landed: CreateOutcome;
    try {
      landed = pinned.createNew(plan.name, plan.bytes);
    } catch (error) {
      if (errorCode(error) === "EEXIST")
        refuse(
          `${plan.dest} already exists; World never replaces a file when pulling.`,
        );
      if (errorCode(error) === "ENOTSUP")
        refuse(
          "World can't write into a folder safely on this system, so it pulls no files here; nothing was written.",
        );
      throw new CopyInError("failed", `World couldn't write ${plan.dest}.`);
    }
    if (landed === "changed") refuse(CHANGED(item.folder));
    if (landed === "moved")
      refuse(
        `${item.folder} was moved or renamed while World wrote ${plan.name}; the file is in that folder, wherever it is now.`,
      );
    if (landed === "replaced")
      refuse(
        `Something replaced ${plan.dest} right after World wrote it; World doesn't claim that file as the pull's.`,
      );
  } finally {
    pinned.close();
  }
  return { plan };
}
