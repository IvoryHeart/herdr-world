/**
 * A local folder World holds by its open descriptor while data it is waiting
 * for arrives (openspec share-world, D3a, review of PR #1836). A pull
 * checks the chosen folder, then waits for the container; if the folder were
 * replaced meanwhile (renamed away, a link put in its place), a create by
 * path would land in whatever now has that name. Here the folder is opened
 * once, right after the check, and compared by device and inode with what
 * the check saw. The new file is then created relative to that descriptor
 * (`openat` with exclusive create and no link followed), so it can only land
 * in the folder that was checked. Before and after the create the path is
 * compared with the pinned folder again; if it no longer names the same
 * folder, or the new file is not where the path says, the file is removed
 * through the descriptor and the pull is refused. The new file gets the mode
 * a plain create would (0666 less the umask); on Apple's arm64 `openat`'s mode
 * can't be passed through FFI, so it is set on the descriptor right after the
 * create, and the file is briefly created with an unset mode inside a folder
 * the person chose.
 *
 * `openat` and `unlinkat` come from the C library through `bun:ffi`, as the
 * workspace's exclusive rename does. Where they aren't available (Windows,
 * or a library that can't be opened) the create is by path with the same
 * before-and-after checks; the window that leaves is the time between the
 * last check and the create, and a file that lands elsewhere in it is only
 * detected, not removed.
 */
import {
  closeSync,
  constants,
  fchmodSync,
  fstatSync,
  lstatSync,
  openSync,
  unlinkSync,
  writeSync,
} from "node:fs";
import { join } from "node:path";
import { dlopen, FFIType, type Pointer, ptr, read } from "bun:ffi";
import { getSystemErrorName } from "node:util";

/** What the pinned folder's path names now. */
export type FolderState = "same" | "changed";

type Libc = {
  openat(dirfd: number, name: string, flags: number, mode: number): number;
  unlinkat(dirfd: number, name: string): number;
  errno(): number;
};

let libc: Libc | null | undefined;

const OPENAT = {
  args: [FFIType.i32, FFIType.ptr, FFIType.i32, FFIType.u32],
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
        unlinkat: UNLINKAT,
        __error: NO_ARGS,
      });
      libc = {
        openat: (dirfd, name, flags, mode) =>
          symbols.openat(dirfd, ptr(Buffer.from(`${name}\0`)), flags, mode),
        unlinkat: (dirfd, name) =>
          symbols.unlinkat(dirfd, ptr(Buffer.from(`${name}\0`)), 0),
        errno: () => read.i32(symbols.__error() as Pointer),
      };
    } else if (process.platform === "linux") {
      const definitions = {
        openat: OPENAT,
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
   * Create `name` in the pinned folder with `bytes`, only if nothing is
   * there (EEXIST otherwise). Returns "same" when the folder's path still
   * names the pinned folder and the file is where the path says; otherwise
   * the file is removed and "changed" is returned.
   */
  createNew(name: string, bytes: Uint8Array): FolderState;
  close(): void;
};

/**
 * Pin `folder`, which a check just saw as a real folder with this device and
 * inode. Returns null when the folder is no longer that one (replaced
 * between the check and now). `folder` is its real path.
 */
export function pinFolder(
  folder: string,
  seen: { dev: bigint; ino: bigint },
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
  const lib = loadLibc();
  const flags =
    constants.O_WRONLY |
    constants.O_CREAT |
    constants.O_EXCL |
    constants.O_NOFOLLOW;
  return {
    state: pathState,
    createNew(name, bytes) {
      if (pathState() === "changed") return "changed";
      const mode = 0o666 & ~process.umask();
      let fd: number;
      if (lib) {
        fd = lib.openat(dirfd, name, flags, mode);
        if (fd < 0) throw failure(lib.errno(), `cannot create ${name}`);
        // `openat`'s mode is a variadic argument, which FFI can't pass on
        // Apple's arm64 ABI, so the mode is set on the descriptor now. A
        // file made here is the person's own, as a plain create would make it.
        fchmodSync(fd, mode);
      } else {
        fd = openSync(join(folder, name), flags, mode);
      }
      let landedOk = false;
      let ours = false;
      try {
        let at = 0;
        while (at < bytes.length)
          at += writeSync(fd, bytes, at, bytes.length - at);
        const made = fstatSync(fd, { bigint });
        // The folder's path must still name the pinned folder, and the path
        // of the new file must lead to this very file.
        let there = false;
        try {
          const info = lstatSync(join(folder, name), { bigint });
          there = info.dev === made.dev && info.ino === made.ino;
        } catch {
          there = false;
        }
        ours = there;
        landedOk = pathState() === "same" && there;
      } finally {
        closeSync(fd);
        if (!landedOk) {
          // Through the descriptor, the file is removed from the folder it
          // was really created in; the by-path fallback removes what the
          // path names only when it is the file just made.
          if (lib) lib.unlinkat(dirfd, name);
          else if (ours)
            try {
              unlinkSync(join(folder, name));
            } catch {
              // Nothing more World can safely remove.
            }
        }
      }
      return landedOk ? "same" : "changed";
    },
    close() {
      closeSync(dirfd);
    },
  };
}
