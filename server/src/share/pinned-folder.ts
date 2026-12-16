/**
 * A local folder World holds by its open descriptor while data it is waiting
 * for arrives (openspec share-world, D3a, review of PR #1836). A pull
 * checks the chosen folder, then waits for the container; if the folder were
 * replaced meanwhile (renamed away, a link put in its place), a create by
 * path would land in whatever now has that name. Here the folder is opened
 * once, right after the check, and compared by device and inode with what
 * the check saw. Everything after that is relative to the descriptor:
 *
 * - The bytes are written to a private name of World's own in the pinned
 *   folder (`openat` with exclusive create and no link followed), so a
 *   half-written file never has the person's name.
 * - The finished file is published under the person's name with `linkat`,
 *   which never replaces anything: a name taken meanwhile, by a sync client
 *   or anyone, refuses the pull and is left exactly as it is.
 * - World only ever removes its own private name, never the person's name:
 *   a file that replaced World's right after publication is not World's to
 *   remove, and is not reported as the pull's output.
 *
 * Before the write the path is compared with the pinned folder again; a
 * folder that no longer has its path gets nothing. After publication the
 * path and the new file are compared once more, to say truthfully where the
 * file is. The new file gets the mode a plain create would (0666 less the
 * umask); on Apple's arm64 `openat`'s mode can't be passed through FFI, so it
 * is set on the descriptor right after the create.
 *
 * `openat`, `linkat` and `unlinkat` come from the C library through
 * `bun:ffi`, as the workspace's exclusive rename does. Where they aren't
 * available (Windows, or a library that can't be opened) there is no safe
 * way to create a file only in the pinned folder, so the pull is refused
 * (`ENOTSUP`) rather than made by path (review R2-C8).
 */

import { dlopen, FFIType, type Pointer, ptr, read } from "bun:ffi";
import { randomUUID } from "node:crypto";
import {
  closeSync,
  constants,
  fchmodSync,
  fstatSync,
  lstatSync,
  openSync,
  writeSync,
} from "node:fs";
import { join } from "node:path";
import { getSystemErrorName } from "node:util";

/** What the pinned folder's path names now. */
type FolderState = "same" | "changed";

/**
 * Where a new file ended up: "same" (where the path says), "changed" (not
 * written: the folder no longer had its path), "moved" (written into the
 * pinned folder, whose path changed meanwhile) or "replaced" (written, but
 * its name already leads to another file World doesn't claim).
 */
export type CreateOutcome = "same" | "changed" | "moved" | "replaced";

/** @internal The C library calls a pinned folder uses. */
export type Libc = {
  openat(dirfd: number, name: string, flags: number, mode: number): number;
  linkat(dirfd: number, from: string, todirfd: number, to: string): number;
  unlinkat(dirfd: number, name: string): number;
  errno(): number;
};

let libc: Libc | null | undefined;

const OPENAT = {
  args: [FFIType.i32, FFIType.ptr, FFIType.i32, FFIType.u32],
  returns: FFIType.i32,
} as const;
const LINKAT = {
  args: [FFIType.i32, FFIType.ptr, FFIType.i32, FFIType.ptr, FFIType.i32],
  returns: FFIType.i32,
} as const;
const UNLINKAT = {
  args: [FFIType.i32, FFIType.ptr, FFIType.i32],
  returns: FFIType.i32,
} as const;
const NO_ARGS = { args: [], returns: FFIType.ptr } as const;

/** The C library's `openat` and `unlinkat` on macOS and Linux, or null. */
function loadLibc(): Libc | null {
  if (libc !== undefined) return libc;
  libc = null;
  try {
    if (process.platform === "darwin") {
      const { symbols } = dlopen("/usr/lib/libSystem.B.dylib", {
        openat: OPENAT,
        linkat: LINKAT,
        unlinkat: UNLINKAT,
        __error: NO_ARGS,
      });
      libc = {
        openat: (dirfd, name, flags, mode) =>
          symbols.openat(dirfd, ptr(Buffer.from(`${name}\0`)), flags, mode),
        linkat: (dirfd, from, todirfd, to) =>
          symbols.linkat(
            dirfd,
            ptr(Buffer.from(`${from}\0`)),
            todirfd,
            ptr(Buffer.from(`${to}\0`)),
            0,
          ),
        unlinkat: (dirfd, name) =>
          symbols.unlinkat(dirfd, ptr(Buffer.from(`${name}\0`)), 0),
        errno: () => read.i32(symbols.__error() as Pointer),
      };
    } else if (process.platform === "linux") {
      const definitions = {
        openat: OPENAT,
        linkat: LINKAT,
        unlinkat: UNLINKAT,
        __errno_location: NO_ARGS,
      } as const;
      let library: ReturnType<typeof dlopen<typeof definitions>>;
      try {
        library = dlopen("libc.so.6", definitions);
      } catch {
        library = dlopen(
          `/lib/ld-musl-${process.arch === "arm64" ? "aarch64" : "x86_64"}.so.1`,
          definitions,
        );
      }
      const { symbols } = library;
      libc = {
        openat: (dirfd, name, flags, mode) =>
          symbols.openat(dirfd, ptr(Buffer.from(`${name}\0`)), flags, mode),
        linkat: (dirfd, from, todirfd, to) =>
          symbols.linkat(
            dirfd,
            ptr(Buffer.from(`${from}\0`)),
            todirfd,
            ptr(Buffer.from(`${to}\0`)),
            0,
          ),
        unlinkat: (dirfd, name) =>
          symbols.unlinkat(dirfd, ptr(Buffer.from(`${name}\0`)), 0),
        errno: () => read.i32(symbols.__errno_location() as Pointer),
      };
    }
  } catch {
    libc = null;
  }
  return libc;
}

/** An error with an errno code, as `node:fs` throws, from a failed libc call. */
function failure(errno: number, what: string) {
  const code = getSystemErrorName(-errno);
  return Object.assign(new Error(`${code}: ${what}`), { code, errno });
}

/** A folder pinned by its open descriptor; `close` it when done. */
export type PinnedFolder = {
  /** Whether the folder's path still names the pinned folder (same device and inode, no link). */
  state(): FolderState;
  /**
   * Create `name` in the pinned folder with `bytes`, only if nothing has
   * that name (EEXIST otherwise, and nothing there changes). ENOTSUP when
   * this system can't create relative to the folder. See `CreateOutcome`.
   */
  createNew(name: string, bytes: Uint8Array): CreateOutcome;
  close(): void;
};

/** @internal Test seams: no C library, a failing write, or a step right before or after publication. */
export type PinOptions = {
  native?: Libc | null;
  write?: (fd: number, bytes: Uint8Array) => void;
  beforePublish?: () => void;
  afterPublish?: () => void;
};

function writeAll(fd: number, bytes: Uint8Array) {
  let at = 0;
  while (at < bytes.length) at += writeSync(fd, bytes, at, bytes.length - at);
}

/**
 * Pin `folder`, which a check just saw as a real folder with this device and
 * inode. Returns null when the folder is no longer that one (replaced
 * between the check and now). `folder` is its real path.
 */
export function pinFolder(
  folder: string,
  seen: { dev: bigint; ino: bigint },
  options: PinOptions = {},
): PinnedFolder | null {
  const dirfd = openSync(
    folder,
    constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW,
  );
  const same = (info: { dev: bigint; ino: bigint }) =>
    info.dev === seen.dev && info.ino === seen.ino;
  const now = fstatSync(dirfd, { bigint: true });
  if (!same(now)) {
    closeSync(dirfd);
    return null;
  }
  const bigint = true;
  const pathState = (): FolderState => {
    try {
      const info = lstatSync(folder, { bigint });
      return info.isDirectory() && !info.isSymbolicLink() && same(info)
        ? "same"
        : "changed";
    } catch {
      return "changed";
    }
  };
  const lib = options.native === undefined ? loadLibc() : options.native;
  const write = options.write ?? writeAll;
  const flags =
    constants.O_WRONLY |
    constants.O_CREAT |
    constants.O_EXCL |
    constants.O_NOFOLLOW;
  return {
    state: pathState,
    createNew(name, bytes) {
      if (!lib)
        throw Object.assign(
          new Error("ENOTSUP: no descriptor-relative create"),
          {
            code: "ENOTSUP",
          },
        );
      if (pathState() === "changed") return "changed";
      // World's own name for the bytes until they are whole; only this name
      // is ever removed.
      const own = `.${name}.herdr-pull-${randomUUID()}`;
      const mode = 0o666 & ~process.umask();
      const fd = lib.openat(dirfd, own, flags, mode);
      if (fd < 0) throw failure(lib.errno(), `cannot create ${name}`);
      let made: { dev: bigint; ino: bigint };
      try {
        // `openat`'s mode is a variadic argument, which FFI can't pass on
        // Apple's arm64 ABI, so the mode is set on the descriptor now. A
        // file made here is the person's own, as a plain create would make it.
        fchmodSync(fd, mode);
        write(fd, bytes);
        made = fstatSync(fd, { bigint });
      } catch (error) {
        closeSync(fd);
        lib.unlinkat(dirfd, own);
        throw error;
      }
      closeSync(fd);
      try {
        options.beforePublish?.();
        // Never replaces: a name taken meanwhile fails with EEXIST.
        if (lib.linkat(dirfd, own, dirfd, name) !== 0)
          throw failure(lib.errno(), `cannot create ${name}`);
      } finally {
        lib.unlinkat(dirfd, own);
      }
      options.afterPublish?.();
      let there: boolean;
      try {
        const info = lstatSync(join(folder, name), { bigint });
        there = info.dev === made.dev && info.ino === made.ino;
      } catch {
        there = false;
      }
      if (pathState() === "changed") return "moved";
      return there ? "same" : "replaced";
    },
    close() {
      closeSync(dirfd);
    },
  };
}
