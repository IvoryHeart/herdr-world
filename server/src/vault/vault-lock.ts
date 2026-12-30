import {
  lstatSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { hostname } from "node:os";
import { basename, dirname, join } from "node:path";
import { lockSync } from "proper-lockfile";
import { assertSafeDataPath } from "../config/data-paths";

/**
 * A vault transaction waits this many times this long for another process's
 * (`LOCK_PAUSE_MS`); each holds the lock only to read, change and replace one
 * small file. The holder writes `owner` (host and process id) into the lock,
 * so a lock left by a process on this computer that has died is taken over
 * at once; any other is taken over once it is `LOCK_STALE_MS` old, longer
 * than any transaction with its keychain helpers.
 */
const LOCK_ATTEMPTS = 200;
const LOCK_PAUSE_MS = 25;
const LOCK_STALE_MS = 60_000;
const lockPause = new Int32Array(new SharedArrayBuffer(4));

const lockOwner = () => `${hostname()} ${process.pid}\n`;

/** The lock's directory, when its owner was a process here that has died. */
function deadLock(lockPath: string): number | null {
  const ino = inode(lockPath);
  let text: string;
  try {
    text = readFileSync(join(lockPath, "owner"), "utf8");
  } catch {
    return null;
  }
  if (ino === null) return null;
  const [host, id] = text.trim().split(" ");
  const pid = Number(id);
  if (host !== hostname() || !Number.isSafeInteger(pid) || pid <= 0)
    return null;
  if (pid === process.pid) return null;
  try {
    process.kill(pid, 0);
    return null;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "ESRCH" ? ino : null;
  }
}

function inode(file: string): number | null {
  try {
    return lstatSync(file).ino;
  } catch {
    return null;
  }
}

/**
 * Hold the vault's lock across processes; returns its release. `busy` is
 * the error when another process keeps it past every attempt.
 */
export function lockVault(path: string, busy: () => Error): () => void {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const lockPath = `${path}.lock`;
  const ownerPath = join(lockPath, "owner");
  let takenOver = false;
  for (let attempt = 0; ; attempt++) {
    assertSafeDataPath(path);
    let held: number | null = null;
    try {
      const stat = lstatSync(lockPath);
      if (stat.isSymbolicLink() || !stat.isDirectory())
        throw new Error(`Invalid World vault lock: ${basename(lockPath)}`);
      held = stat.ino;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
    let release: () => void;
    try {
      release = lockSync(path, {
        realpath: false,
        retries: 0,
        stale: LOCK_STALE_MS,
      });
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      // A stale lock: proper-lockfile's rmdir fails on its owner file.
      if (
        code === "ENOTEMPTY" &&
        !takenOver &&
        held !== null &&
        inode(lockPath) === held
      ) {
        rmSync(lockPath, { recursive: true, force: true });
        takenOver = true;
        continue;
      }
      if (code !== "ELOCKED") throw error;
      const dead = takenOver ? null : deadLock(lockPath);
      // Still the same lock directory: nobody took it over meanwhile.
      if (dead !== null && inode(lockPath) === dead) {
        rmSync(lockPath, { recursive: true, force: true });
        takenOver = true;
        continue;
      }
      if (attempt >= LOCK_ATTEMPTS) throw busy();
      Atomics.wait(lockPause, 0, 0, LOCK_PAUSE_MS);
      continue;
    }
    try {
      writeFileSync(ownerPath, lockOwner(), { mode: 0o600, flag: "wx" });
    } catch {
      // Without it, a lock left behind waits until it is stale.
    }
    return () => {
      rmSync(ownerPath, { force: true });
      release();
    };
  }
}
