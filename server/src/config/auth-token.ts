import { lstatSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { randomBytes } from "node:crypto";
import {
  legacyAuthToken,
  type Vault,
  VaultUnavailableError,
  VaultUnreadableError,
  worldVault,
} from "../vault/vault";
import {
  defaultDataFile,
  assertSafeDataPath,
  replaceDataFile,
} from "./data-paths";

const AUTH_TOKEN_PATTERN = /^[a-f0-9]{64}$/;
export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 1024;
// Shorter passwords are accepted, but startup warns about them.
export const RECOMMENDED_PASSWORD_LENGTH = 15;

export function assertValidAuthPassword(password: string): void {
  const length = Array.from(password).length;
  if (length < MIN_PASSWORD_LENGTH || length > MAX_PASSWORD_LENGTH) {
    throw new Error(
      `Login password must contain at least ${MIN_PASSWORD_LENGTH} characters and at most ${MAX_PASSWORD_LENGTH} characters (--password or HERDR_WORLD_PASSWORD).`,
    );
  }
}

export function isShortAuthPassword(password: string): boolean {
  return Array.from(password).length < RECOMMENDED_PASSWORD_LENGTH;
}

export function assertValidAuthPin(pin: string): void {
  if (!/^[0-9]{6,12}$/.test(pin)) {
    throw new Error("HERDR_WORLD_PIN must contain 6 to 12 ASCII digits.");
  }
}

export function defaultAuthTokenPath(
  homeDir = homedir(),
  platform = process.platform,
  appDataDir = process.env.APPDATA,
  environment: Record<string, string | undefined> = process.env,
): string {
  return defaultDataFile(
    "auth-token",
    homeDir,
    platform,
    appDataDir,
    environment,
  );
}

/**
 * The host command that prints the recovery key, for the login page. The
 * key is encrypted in World's vault, so no file can be read for it.
 */
export const AUTH_TOKEN_PRINT_COMMAND = "herdr-world auth show --reveal";

/** The vault file that keeps the recovery key of `path` (an `auth-token` path). */
export function authTokenVaultPath(path: string): string {
  return join(dirname(path), "vault.json");
}

/**
 * The sign-in recovery key lives in World's vault (vault/vault.ts), in the
 * data folder of `path`; `path` names the `auth-token` file an older release
 * kept it in, which is read first while it is there. Only the World service
 * that owns the data folder moves it in and removes it, once it holds the
 * folder's lock (`moveIntoVault` in sources/secrets.ts): a World of an older
 * release may still be running on that folder and reading the file.
 */
function tokenVault(path: string): Vault {
  return worldVault(dirname(path), {
    legacy: { "login.token": legacyAuthToken(path) },
  });
}

function assertToken(token: string): string {
  if (!AUTH_TOKEN_PATTERN.test(token))
    throw new Error(
      "invalid generated auth token in World's vault; run `herdr-world auth rotate` to replace it",
    );
  return token;
}

/**
 * The recovery key, or undefined when none was made yet. Throws when an
 * older token file is invalid, or VaultUnavailableError while the vault's
 * keychain is locked or the vault can't be opened (VaultUnreadableError).
 */
export function findAuthToken(path: string): string | undefined {
  assertSafeDataPath(path);
  const old = legacyAuthToken(path).read();
  if (old) return old;
  const vault = tokenVault(path);
  const token = vault.get("login.token");
  if (token) return assertToken(token);
  const state = vault.state();
  if (state === "locked")
    throw new VaultUnavailableError(
      "the sign-in recovery key is in World's vault, whose keychain is locked or out of reach",
    );
  if (state === "unreadable")
    throw new VaultUnreadableError(
      `the sign-in recovery key is in World's vault, which World can't open; see \`herdr-world vault show\``,
    );
  return undefined;
}

/**
 * The recovery key, or a new one kept in the vault. An older file is read
 * where it is, never moved: World moves it once it owns the folder.
 */
export function loadOrCreateAuthToken(path = defaultAuthTokenPath()): string {
  assertSafeDataPath(path);
  const token = findAuthToken(path);
  if (token) return token;
  const fresh = randomBytes(32).toString("hex");
  tokenVault(path).set("login.token", fresh);
  return assertToken(findAuthToken(path) ?? "");
}

function pathTaken(path: string): boolean {
  try {
    lstatSync(path);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
}

/**
 * Replace the generated token; running servers keep the old one until
 * restart. While an older file is still there (World of this release hasn't
 * moved it in yet, or an older World still runs on the folder), the new key
 * replaces it in place, where that World reads it; it is never moved here.
 */
export function rotateAuthToken(path = defaultAuthTokenPath()): string {
  assertSafeDataPath(path);
  const fresh = randomBytes(32).toString("hex");
  if (pathTaken(path)) replaceDataFile(path, `${fresh}\n`);
  else tokenVault(path).set("login.token", fresh);
  return assertToken(findAuthToken(path) ?? "");
}
