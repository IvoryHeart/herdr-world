import { randomBytes } from "node:crypto";
import {
  lstatSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { hostname } from "node:os";
import { basename, dirname, join } from "node:path";
import { assertSafeDataPath } from "../config/data-paths";

/**
 * The vault's lock across processes: the directory `vault.json.lock`.
 *
 * A holder makes the directory under a name of its own with an `owner`
 * record inside (host, process id and a random mark), then renames it into
 * place. So a lock never appears without its owner: one without (made by
 * hand, or by an older build) is left over once it is two seconds old, a
 * lock whose owner is a process on this computer that has died is left over
 * at once, and any other once it is older than `LOCK_STALE_MS` (longer than
 * any transaction with its keychain helpers). Ages are read from the file
 * system's own times.
 *
 * Only one process takes a lock over at a time: it first holds
 * `vault.json.lock.takeover`, made the same way, and moves the old lock
 * aside only after checking it is still the one it found left over, so two
 * processes that found the same old lock can never remove each other's new
 * one. Releasing moves the lock aside too, and puts back any lock that
 * turns out not to be its own.
 *
 * A transaction waits `LOCK_ATTEMPTS` times `LOCK_PAUSE_MS` for another
 * process's lock; each holds it only to read, change and replace one small
 * file.
 */
const LOCK_ATTEMPTS = 200;
const LOCK_PAUSE_MS = 25;
const LOCK_STALE_MS = 60_000;
/** The takeover guard is held for a few file operations. */
const GUARD_STALE_MS = 10_000;
/** Above a coarse file system's one-second times. */
const OWNERLESS_MS = 2_000;
const lockPause = new Int32Array(new SharedArrayBuffer(4));

/** A name of this process's own beside `path`, for a lock on its way in or out. */
const ownName = (path: string, kind: "new" | "gone") =>
  `${path}.${process.pid}-${randomBytes(6).toString("hex")}.${kind}`;

/** What a lock directory holds: its owner record, null when it has none. */
type Found = { owner: string | null; mtimeMs: number };

/** The lock directory at `path`, or null when there is none. */
function find(path: string): Found | null {
  let mtimeMs: number;
  try {
    const stat = lstatSync(path);
    if (stat.isSymbolicLink() || !stat.isDirectory())
      throw new Error(`Invalid World vault lock: ${basename(path)}`);
    mtimeMs = stat.mtimeMs;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
  return { owner: readOwner(path), mtimeMs };
}

function readOwner(dir: string): string | null {
  try {
    return readFileSync(join(dir, "owner"), "utf8");
  } catch {
    return null;
  }
}

/** Whether `owner` names a process on this computer that has died. */
function ownerDied(owner: string): boolean {
  const [host, id] = owner.trim().split(" ");
  const pid = Number(id);
  if (host !== hostname() || !Number.isSafeInteger(pid) || pid <= 0)
    return false;
  if (pid === process.pid) return false;
  try {
    process.kill(pid, 0);
    return false;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "ESRCH";
  }
}

/**
 * `now`: the time of a directory this process has just made. A lock seen
 * without its record may be one being released as it was read, so it must
 * also be `OWNERLESS_MS` old; a live lock is held for milliseconds.
 */
function leftOver(found: Found, now: number, staleMs: number): boolean {
  const age = now - found.mtimeMs;
  return found.owner === null
    ? age > OWNERLESS_MS
    : ownerDied(found.owner) || age > staleMs;
}

/**
 * Make a directory with an owner record and rename it to `path`. Returns
 * its record and time, or null when another directory is already there.
 */
function claim(path: string): { owner: string; mtimeMs: number } | null {
  const fresh = ownName(path, "new");
  const owner = `${hostname()} ${process.pid} ${randomBytes(8).toString("hex")}\n`;
  mkdirSync(fresh, { mode: 0o700 });
  let mtimeMs: number;
  try {
    writeFileSync(join(fresh, "owner"), owner, { mode: 0o600, flag: "wx" });
    mtimeMs = lstatSync(fresh).mtimeMs;
    renameSync(fresh, path);
    return { owner, mtimeMs };
  } catch (error) {
    rmSync(fresh, { recursive: true, force: true });
    const code = (error as NodeJS.ErrnoException).code;
    // Another directory was there (it may be gone already: try again).
    // Linux and macOS refuse a full directory, Windows any directory.
    if (code === "ENOTEMPTY" || code === "EEXIST") return null;
    if (process.platform === "win32" && (code === "EPERM" || code === "EACCES"))
      return null;
    throw error;
  }
}

/**
 * Move the lock at `path` aside when its owner record is still `owner` (the
 * one found), and remove it; otherwise put it back. Returns whether it was
 * the one.
 */
function moveAside(path: string, owner: string | null): boolean {
  const gone = ownName(path, "gone");
  try {
    renameSync(path, gone);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
  if (readOwner(gone) === owner) {
    rmSync(gone, { recursive: true, force: true });
    return true;
  }
  // Another process's lock, made after ours was found: give it back.
  try {
    renameSync(gone, path);
  } catch {
    rmSync(gone, { recursive: true, force: true });
  }
  return false;
}

/**
 * Take a left-over lock at `lockPath` over, holding the takeover guard.
 * Returns whether the lock is gone now.
 */
function takeOver(lockPath: string): boolean {
  const guardPath = `${lockPath}.takeover`;
  const guard = claim(guardPath);
  if (!guard) {
    const found = find(guardPath);
    // A guard left by a process that died while holding it.
    if (found && leftOver(found, freshTime(guardPath), GUARD_STALE_MS))
      moveAside(guardPath, found.owner);
    return false;
  }
  try {
    const found = find(lockPath);
    if (!found) return true;
    if (!leftOver(found, guard.mtimeMs, LOCK_STALE_MS)) return false;
    return moveAside(lockPath, found.owner);
  } finally {
    moveAside(guardPath, guard.owner);
  }
}

/** The file system's time now: the time of a directory made and removed. */
function freshTime(beside: string): number {
  const probe = ownName(beside, "new");
  mkdirSync(probe, { mode: 0o700 });
  try {
    return lstatSync(probe).mtimeMs;
  } finally {
    rmSync(probe, { recursive: true, force: true });
  }
}

/**
 * Hold the vault's lock across processes; returns its release. `busy` is
 * the error when another process keeps it past every attempt.
 */
export function lockVault(path: string, busy: () => Error): () => void {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const lockPath = `${path}.lock`;
  for (let attempt = 0; ; attempt++) {
    assertSafeDataPath(path);
    // A file or link in the way is refused, never replaced.
    find(lockPath);
    const held = claim(lockPath);
    if (held) return () => void moveAside(lockPath, held.owner);
    const found = find(lockPath);
    if (found && leftOver(found, freshTime(lockPath), LOCK_STALE_MS)) {
      if (takeOver(lockPath)) continue;
    }
    if (attempt >= LOCK_ATTEMPTS) throw busy();
    Atomics.wait(lockPause, 0, 0, LOCK_PAUSE_MS);
  }
}
