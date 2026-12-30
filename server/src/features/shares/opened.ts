import {
  close as closeCallback,
  constants,
  fstat as fstatCallback,
  open as openCallback,
  read as readCallback,
  type BigIntStats,
} from "node:fs";
import { isAbsolute, normalize } from "node:path";

/**
 * Opening a named file, and a shared file's copy, without following a
 * symbolic link anywhere in the path (#1837): the share store copies with
 * it and the share route serves with it. Kept apart from the store, which
 * needs the upload code, so the route and its tests need only this.
 */

/** Linux's O_PATH: a folder handle that only names it. */
const O_PATH = 0o10000000;
/** macOS's O_NOFOLLOW_ANY: no symbolic link anywhere in the path. */
const O_NOFOLLOW_ANY = 0x20000000;
const READ = constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK;

/*
 * Plain descriptors, not FileHandles: a response body a client never reads
 * must not leave a handle for the garbage collector, which Bun treats as an
 * error. Every descriptor here is closed by its owner.
 */
const openFd = (path: string, flags: number) =>
  new Promise<number>((resolve, reject) =>
    openCallback(path, flags, (error, fd) =>
      error ? reject(error) : resolve(fd),
    ),
  );
export const statFd = (fd: number) =>
  new Promise<BigIntStats>((resolve, reject) =>
    fstatCallback(fd, { bigint: true }, (error, stats) =>
      error ? reject(error) : resolve(stats),
    ),
  );
/** Reads the next bytes of an opened copy or source; 0 at its end. */
export const readFd = (fd: number, buffer: Uint8Array) =>
  new Promise<number>((resolve, reject) =>
    readCallback(fd, buffer, 0, buffer.length, null, (error, bytes) =>
      error ? reject(error) : resolve(bytes),
    ),
  );
/** Closes a descriptor this module opened; closing twice is harmless. */
export const closeFd = (fd: number) =>
  new Promise<void>((resolve) => closeCallback(fd, () => resolve()));

/** Why a path could not be opened without a link: which part, and the code. */
export class LinkFreeOpenError extends Error {
  constructor(
    readonly code: string,
    readonly part: "folder" | "file",
  ) {
    super(code);
  }
}

/**
 * Opens an absolute, plain path for reading without following a symbolic
 * link in any part of it. On Linux each folder is opened from the handle of
 * the one before (through /proc/self/fd), so a folder renamed or replaced
 * with a link while World opens the path cannot redirect it; on macOS the
 * system refuses a link anywhere in the path. `paused` is a test seam.
 */
export async function openWithoutLinks(
  path: string,
  paused?: (opened: string) => Promise<void>,
): Promise<number> {
  const codeOf = (error: unknown) =>
    (error as NodeJS.ErrnoException).code ?? "error";
  if (process.platform === "darwin") {
    try {
      return await openFd(path, READ | O_NOFOLLOW_ANY);
    } catch (error) {
      throw new LinkFreeOpenError(codeOf(error), "file");
    }
  }
  if (process.platform !== "linux")
    throw new LinkFreeOpenError("ENOSYS", "file");
  const parts = path.split("/").slice(1);
  let folder = await openFd("/", O_PATH | constants.O_DIRECTORY);
  try {
    for (const [index, name] of parts.slice(0, -1).entries()) {
      let next;
      try {
        next = await openFd(
          `/proc/self/fd/${folder}/${name}`,
          O_PATH | constants.O_DIRECTORY | constants.O_NOFOLLOW,
        );
      } catch (error) {
        throw new LinkFreeOpenError(codeOf(error), "folder");
      }
      await closeFd(folder);
      folder = next;
      await paused?.(`/${parts.slice(0, index + 1).join("/")}`);
    }
    try {
      return await openFd(`/proc/self/fd/${folder}/${parts.at(-1)}`, READ);
    } catch (error) {
      throw new LinkFreeOpenError(codeOf(error), "file");
    }
  } finally {
    await closeFd(folder);
  }
}

/** A plain absolute path: no `.` or `..` part, no empty part, no NUL. */
export const plainPath = (path: string) =>
  isAbsolute(path) &&
  path.length <= 4096 &&
  !path.includes("\0") &&
  normalize(path) === path &&
  path !== "/" &&
  !path.endsWith("/");

/**
 * A copy's identity on disk, recorded with the share: device, inode and
 * change time, so a later file that reuses the inode is not taken for it.
 */
export const fileIdentity = (info: BigIntStats) =>
  `${info.dev}:${info.ino}:${info.ctimeNs}`;

/**
 * The copy World made, opened, if it is still that file: a path of the form
 * `<root>/upload-<id>/<name>`, opened without following a link anywhere, a
 * regular file with the identity recorded at the copy.
 * The caller reads this descriptor (never the path again) and closes it.
 */
export async function openStoredCopy(
  stored: string,
  identity: string,
  root: string,
): Promise<{ fd: number; size: number } | null> {
  const parts = stored.startsWith(`${root}/`)
    ? stored.slice(root.length + 1).split("/")
    : [];
  if (
    parts.length !== 2 ||
    !parts[0]!.startsWith("upload-") ||
    !plainPath(stored) ||
    !plainPath(root)
  )
    return null;
  let fd;
  try {
    fd = await openWithoutLinks(stored);
  } catch {
    return null;
  }
  try {
    const info = await statFd(fd);
    if (info.isFile() && fileIdentity(info) === identity)
      return { fd, size: Number(info.size) };
  } catch {
    // Closed below.
  }
  await closeFd(fd);
  return null;
}
