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
import { assertSafeDataPath, dataRoot } from "./data-paths";

/**
 * The session signing key lives in World's vault (server/src/vault/vault.ts)
 * as `session.secret`: its state (the key and the fingerprint of the
 * credentials it signs for) as JSON. Older releases kept that state in
 * plain `session-secret.json`; a file still there is read first and moved
 * into the vault, then removed. The file's lock (`session-secret.json.lock`)
 * still keeps one rotation decision whole across processes; the vault takes
 * its own lock inside it, never the other way round.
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
function readLegacySessionSecret(path: string): SessionSecretState | undefined {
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

/** The vault of the data folder that holds `path`. */
function sessionVault(path: string) {
  return worldVault(dirname(path), {
    legacy: {
      "session.secret": {
        read: () => {
          const state = readLegacySessionSecret(path);
          return state && JSON.stringify(state);
        },
        remove: () => removeLegacySessionSecret(path),
      },
    },
  });
}

/**
 * The signing state: an older file first (moved into the vault when it can
 * be), then the vault. Invalid state fails closed, never replaced.
 */
function readSessionSecret(path: string): SessionSecretState | undefined {
  const legacy = readLegacySessionSecret(path);
  const vault = sessionVault(path);
  if (legacy) {
    // A locked vault leaves the file in place; it is moved on a later start.
    vault.migrate();
    return legacy;
  }
  const stored = vault.get("session.secret");
  if (stored === undefined) return undefined;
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
 * Keep new signing state in the vault. With the vault locked it lives only
 * in this process: browsers sign in again after the next restart.
 */
function writeSessionSecret(path: string, state: SessionSecretState): void {
  try {
    sessionVault(path).set("session.secret", JSON.stringify(state));
  } catch (error) {
    if (!(error instanceof VaultUnavailableError)) throw error;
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
    sessionVault(path).set("session.secret", undefined);
    removeLegacySessionSecret(path);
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
    const state = readSessionSecret(path);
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
