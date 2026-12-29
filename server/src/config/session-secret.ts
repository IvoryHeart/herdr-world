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
import { assertSafeDataPath, dataRoot, replaceDataFile } from "./data-paths";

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

function readSessionSecret(path: string): SessionSecretState | undefined {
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
    if (
      !state ||
      typeof state !== "object" ||
      Array.isArray(state) ||
      Object.keys(state).length !== 3 ||
      !("version" in state) ||
      state.version !== 1 ||
      !("secret" in state) ||
      typeof state.secret !== "string" ||
      !SECRET_PATTERN.test(state.secret) ||
      !("credentialFingerprint" in state) ||
      typeof state.credentialFingerprint !== "string" ||
      !SECRET_PATTERN.test(state.credentialFingerprint)
    ) {
      throw new Error(`Invalid session signing state in ${path}`);
    }
    fchmodSync(fd, 0o600);
    return state as SessionSecretState;
  } finally {
    closeSync(fd);
  }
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

function writeSessionSecret(path: string, state: SessionSecretState): void {
  replaceDataFile(path, `${JSON.stringify(state)}\n`);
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
    rmSync(path);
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
