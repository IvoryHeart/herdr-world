import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import {
  chmodSync,
  closeSync,
  constants,
  fchmodSync,
  fstatSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { lockSync } from "proper-lockfile";
import { VaultUnavailableError, worldVault } from "../vault/vault";
import { assertSafeDataPath, dataRoot, replaceDataFile } from "./data-paths";

/**
 * The session signing key lives in World's vault (server/src/vault/vault.ts)
 * as `session.secret`: its state (the key and the fingerprint of the
 * credentials it signs for) as JSON. Older releases kept that state in
 * plain `session-secret.json`; a file still there is read first. Only the
 * World service that owns the data folder (a listener's start, under the
 * data-folder and session locks) moves it into the vault and removes it:
 * the CLI may be reading the folder of a World of an older release, which
 * keeps signing with that file's key and whose own CLI still reads it, so
 * the CLI only reads and never writes, moves or removes it. The file's lock (`session-secret.json.lock`)
 * still keeps one rotation decision whole across processes; the vault takes
 * its own lock inside it, never the other way round.
 *
 * While the vault can't keep it (World can't open the vault, a version 3
 * keychain vault is locked, or another process holds the vault too long),
 * a new key is a stand-in kept in owner-only `session-standin.json`, so the
 * CLI on this computer (`herdr-world open`, `pair`, agents' commands) signs
 * with the same key as the running World. It protects as much as `vault.key`
 * does: anyone who can read your files can read it. Once the vault gives a
 * key back, the vault's key wins and the stand-in file is removed; a vault
 * that opens without one (a new vault after `herdr-world vault reset`)
 * takes the stand-in in.
 */

const SECRET_PATTERN = /^[a-f0-9]{64}$/;
const LOCK_WAIT_MS = 5_000;
const lockWait = new Int32Array(new SharedArrayBuffer(4));

type SessionSecretState = {
  version: 1;
  secret: string;
  credentialFingerprint: string;
};

function credentialFingerprint(
  secret: string,
  credentials: readonly string[],
): string {
  // Length-delimited JSON avoids concatenation collisions. Order and duplicate
  // credentials do not change the set of credentials that can authenticate.
  return createHmac("sha256", Buffer.from(secret, "hex"))
    .update("herdr-world:session-credentials:v1\0")
    .update(JSON.stringify([...new Set(credentials)].sort()))
    .digest("hex");
}

function parseSessionState(value: unknown, where: string): SessionSecretState {
  const state = value as Record<string, unknown> | null;
  if (
    !state ||
    typeof state !== "object" ||
    Array.isArray(state) ||
    Object.keys(state).length !== 3 ||
    state.version !== 1 ||
    typeof state.secret !== "string" ||
    !SECRET_PATTERN.test(state.secret) ||
    typeof state.credentialFingerprint !== "string" ||
    !SECRET_PATTERN.test(state.credentialFingerprint)
  ) {
    throw new Error(`Invalid session signing state in ${where}`);
  }
  return state as SessionSecretState;
}

/** An older release's plain `session-secret.json`, if one is still there. */
function readLegacySessionSecret(
  path: string,
  owned = false,
): SessionSecretState | undefined {
  return readStateFile(path, owned);
}

/** The stand-in key's file beside `path`. */
function standInPath(path: string): string {
  return join(dirname(resolve(path)), "session-standin.json");
}

/**
 * A plain owner-only signing state file, if it is there. `repair`: narrow
 * its mode back to owner-only; only the service that owns the folder does,
 * every other reader leaves the file exactly as it is.
 */
function readStateFile(
  path: string,
  repair = false,
): SessionSecretState | undefined {
  assertSafeDataPath(path);
  let fd: number;
  try {
    fd = openSync(
      path,
      constants.O_RDONLY |
        (constants.O_NOFOLLOW ?? 0) |
        (constants.O_NONBLOCK ?? 0),
    );
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile() || stat.nlink !== 1 || stat.size > 4096) {
      throw new Error(`Invalid session signing state file: ${path}`);
    }
    let state: unknown;
    try {
      state = JSON.parse(readFileSync(fd, "utf8"));
    } catch (error) {
      throw new Error(`Invalid session signing state in ${path}`, {
        cause: error,
      });
    }
    const valid = parseSessionState(state, path);
    if (repair && process.platform !== "win32" && (stat.mode & 0o077) !== 0)
      fchmodSync(fd, 0o600);
    return valid;
  } finally {
    closeSync(fd);
  }
}

function removeLegacySessionSecret(path: string): void {
  assertSafeDataPath(path);
  rmSync(path, { force: true });
}

function removeStandIn(path: string): void {
  removeLegacySessionSecret(standInPath(path));
}

/** The vault of the data folder that holds `path`. */
function sessionVault(path: string) {
  return worldVault(dirname(path), {
    legacy: {
      "session.secret": {
        read: () => {
          const state = readLegacySessionSecret(path, true);
          return state && JSON.stringify(state);
        },
        remove: () => removeLegacySessionSecret(path),
      },
    },
  });
}

/**
 * The signing state: an older file first, then the vault, then a stand-in
 * kept while the vault couldn't take it. Invalid state fails closed, never
 * replaced. `owned`: the caller is the listener's start, which holds the
 * data-folder and session locks, so it alone moves an older file into the
 * vault and drops or takes in the stand-in. Any other reader (the CLI) only
 * reads: it takes a stand-in first, since only a start removes it, so while
 * it is there the running World still signs with it, even after the
 * vault's key came back; and it never moves an older file, which a running
 * World of an older release still signs with.
 */
function readSessionSecret(
  path: string,
  owned = false,
): SessionSecretState | undefined {
  const legacy = readLegacySessionSecret(path, owned);
  const vault = sessionVault(path);
  if (legacy) {
    // A locked vault leaves the file in place; it is moved on a later start.
    if (owned) vault.migrate();
    return legacy;
  }
  if (!owned) {
    const standIn = readStateFile(standInPath(path));
    if (standIn) return standIn;
  }
  const stored = vault.get("session.secret");
  if (stored === undefined) {
    if (!owned) return undefined;
    const standIn = readStateFile(standInPath(path), true);
    if (!standIn) return standIn;
    // A vault that opens (or keeps sign-in keys apart while locked) takes it.
    if (vault.state() !== "unreadable") {
      try {
        vault.set("session.secret", JSON.stringify(standIn));
        removeStandIn(path);
      } catch (error) {
        if (!(error instanceof VaultUnavailableError)) throw error;
      }
    }
    return standIn;
  }
  if (owned) removeStandIn(path);
  let value: unknown;
  try {
    value = JSON.parse(stored);
  } catch (error) {
    throw new Error("Invalid session signing state in World's vault", {
      cause: error,
    });
  }
  return parseSessionState(value, "World's vault");
}

function acquireSessionLock(path: string): () => void {
  const lockPath = `${path}.lock`;
  const deadline = performance.now() + LOCK_WAIT_MS;
  while (true) {
    assertSafeDataPath(path);
    try {
      const stat = lstatSync(lockPath);
      if (stat.isSymbolicLink() || !stat.isDirectory()) {
        throw new Error(`Invalid session signing state lock: ${lockPath}`);
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
    try {
      return lockSync(path, {
        realpath: false,
        retries: 0,
        // This critical section is synchronous and cannot heartbeat during a
        // stalled fsync. Never steal its lock based only on elapsed time.
        stale: Number.POSITIVE_INFINITY,
        update: 1_000,
      });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ELOCKED") throw error;
      if (performance.now() >= deadline) {
        throw new Error(
          `Session signing state is locked: ${lockPath}; if a startup was interrupted, remove this lock only after stopping all processes sharing this state`,
          { cause: error },
        );
      }
      Atomics.wait(lockWait, 0, 0, 25);
    }
  }
}

/**
 * Keep new signing state in the vault; while the vault can't take it, in
 * the stand-in file, so this computer's CLI signs with the same key.
 */
function writeSessionSecret(path: string, state: SessionSecretState): void {
  try {
    sessionVault(path).set("session.secret", JSON.stringify(state));
    removeStandIn(path);
  } catch (error) {
    if (!(error instanceof VaultUnavailableError)) throw error;
    replaceDataFile(standInPath(path), `${JSON.stringify(state)}\n`);
  }
}

/**
 * The agent CLI's bearer token (`/api/world/cli`): derived from the session
 * signing secret, so it rotates with the login credential, and accepted only
 * by that endpoint, so it cannot log a browser in.
 */
export function worldCliToken(secret: string): string {
  return createHmac("sha256", Buffer.from(secret, "hex"))
    .update("herdr-world:agent-cli:v1")
    .digest("hex");
}

/** The CLI token of the service whose secret is at `path`, if it has one. */
export function readWorldCliToken(path = sessionSecretPath()): string | null {
  const state = readSessionSecret(path);
  return state && SECRET_PATTERN.test(state.secret)
    ? worldCliToken(state.secret)
    : null;
}

/**
 * Why World's vault can't give this data folder's session key now, for the
 * CLI's messages: `herdr-world vault show` says more and how to fix it.
 */
export function sessionVaultProblem(
  path = sessionSecretPath(),
): "unreadable" | "locked" | null {
  try {
    const state = sessionVault(path).state();
    return state === "unreadable" || state === "locked" ? state : null;
  } catch {
    return "unreadable";
  }
}

/** World's vault, which keeps the signing secret of the data folder of `path`. */
export function sessionSecretVaultPath(path = sessionSecretPath()): string {
  return join(dirname(resolve(path)), "vault.json");
}

/** One signing secret per data folder, which one listener owns at a time. */
export function sessionSecretPath(root = dataRoot()): string {
  return resolve(join(root, "session-secret.json"));
}

/**
 * Discard the signing secret so the next startup signs with fresh material and
 * every existing browser session becomes invalid. Returns false when absent.
 * Throws VaultUnavailableError, changing nothing, while World can't open its
 * vault or a version 3 keychain vault is locked: the vault's key would come
 * back with its key or unlock, and with it every browser signed in before.
 */
export function revokeSessionSecret(path = sessionSecretPath()): boolean {
  path = resolve(path);
  assertSafeDataPath(path);
  try {
    lstatSync(dirname(path));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
  const release = acquireSessionLock(path);
  try {
    if (!readSessionSecret(path)) return false;
    const vault = sessionVault(path);
    // A vault that can't be read or written now may hold a key it would give
    // back later: removing it refuses (VaultUnavailableError) before the
    // stand-in or an older file goes, so nothing is half revoked.
    const state = vault.state();
    if (
      vault.get("session.secret") !== undefined ||
      state === "unreadable" ||
      state === "locked"
    )
      vault.set("session.secret", undefined);
    removeLegacySessionSecret(path);
    removeStandIn(path);
    return true;
  } finally {
    release();
  }
}

/**
 * Persist independent signing material, rotating it when login credentials
 * change. `keep`: a credential can't be read now (World's vault is locked),
 * so an existing secret is kept rather than signing every browser out.
 */
export function loadOrCreateSessionSecret(
  credentials: readonly string[],
  path?: string,
  keep = false,
): string {
  path = resolve(path ?? sessionSecretPath());
  assertSafeDataPath(path);
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const release = acquireSessionLock(path);
  try {
    chmodSync(`${path}.lock`, 0o700);
    const state = readSessionSecret(path, true);
    if (state && keep) return state.secret;
    if (
      state &&
      timingSafeEqual(
        Buffer.from(state.credentialFingerprint, "hex"),
        Buffer.from(credentialFingerprint(state.secret, credentials), "hex"),
      )
    ) {
      return state.secret;
    }
    // Never derive a signing key from a password or token. Each rotation is
    // fresh, so changing credentials A -> B -> A cannot revive old cookies.
    const secret = randomBytes(32).toString("hex");
    writeSessionSecret(path, {
      version: 1,
      secret,
      credentialFingerprint: credentialFingerprint(secret, credentials),
    });
    return secret;
  } finally {
    release();
  }
}

/**
 * The listener's signing secret. Only a listener startup may rotate sessions;
 * the secret is empty when login is not required.
 */
export function listenerSessionSecret(
  config: {
    authRequired: boolean;
    password: string;
    pin?: string;
    /** The recovery key is in a locked vault; `password` is a stand-in. */
    generatedAuthTokenLocked?: boolean;
  },
  path: string,
): string {
  if (!config.authRequired) return "";
  try {
    return loadOrCreateSessionSecret(
      [config.password, ...(config.pin ? [config.pin] : [])],
      path,
      config.generatedAuthTokenLocked === true,
    );
  } catch (cause) {
    throw new Error(
      `could not load the session signing secret: ${(cause as Error).message}`,
      { cause },
    );
  }
}
