import {
  closeSync,
  constants,
  fchmodSync,
  fstatSync,
  openSync,
  readFileSync,
} from "node:fs";
import { harnessEntry } from "../../../shared/harnessRegistry";
import type { VaultStatus } from "../../../shared/integrations";
import { assertSafeDataPath, replaceDataFile } from "../config/data-paths";
import { isCanonicalHarness } from "./harness-tokens";

/**
 * The one place World keeps the tokens integrations need. Values stay in the
 * service: callers outside it learn only which names are set.
 *
 * The backend is a private file in World's data folder: owner-only (0600),
 * no symlinks or hard links, written atomically. A file with wider modes is
 * narrowed back to 0600 when read. An OS keychain backend can implement the
 * same interface later; World runs headless as a user service, where a
 * keychain prompt has nobody to answer it.
 */

/**
 * `jira.token`, this World's key for direct connections to the people it
 * shares with, or a registered harness's token for shared runs and its kind.
 */
export type VaultSecretName =
  | "jira.token"
  | "share.direct_key"
  | `harness.${string}.token`
  | `harness.${string}.token.kind`;

type SecretInfo = { label: string; usedBy: string; hidden?: boolean };

const HARNESS_SECRET = /^harness\.([a-z0-9-]+)\.token(\.kind)?$/u;

/**
 * Every secret World may keep, with the integration that uses it: Jira's
 * token, the secret key of this World's direct connections (share-world,
 * D14), and for each harness in the registry (by its canonical id, never an
 * alias) its token for shared runs plus that token's kind (not a secret, so
 * status hides it). Anything else is unknown and dropped.
 */
function vaultSecretInfo(name: string): SecretInfo | undefined {
  if (name === "jira.token")
    return { label: "Jira API token", usedBy: "source:jira" };
  // Made by World, never typed in; the status lists only what a person set.
  if (name === "share.direct_key")
    return { label: "Direct connection key", usedBy: "Sharing", hidden: true };
  const match = HARNESS_SECRET.exec(name);
  const id = match?.[1];
  if (!match || !isCanonicalHarness(id)) return undefined;
  const harness = harnessEntry(id).name;
  return match[2]
    ? { label: `${harness} token kind`, usedBy: "Shared runs", hidden: true }
    : { label: `${harness} token for shared runs`, usedBy: "Shared runs" };
}

/** What the vault itself reports; the service adds each harness's token row. */
type VaultFileStatus = Omit<VaultStatus, "harnessTokens">;

/** A change to the vault, or the plain reason it was refused. */
class VaultError extends Error {}

/** The write would pass what the vault can read back; nothing was written. */
export class VaultFullError extends VaultError {}

/** The file on disk can't be read, so no write may replace it. */
export class VaultUnreadableError extends VaultError {}

/** Secrets to store (a value) or remove (`undefined` or an empty string). */
type VaultChanges = Partial<Record<VaultSecretName, string | undefined>>;

export interface Vault {
  get(name: VaultSecretName): string | undefined;
  /** Store a value, or remove it with `undefined` or an empty string. */
  set(name: VaultSecretName, value: string | undefined): void;
  /** Apply several changes in one write: all of them, or none. */
  update(changes: VaultChanges): void;
  status(): VaultFileStatus;
}

/**
 * The most the vault file may hold. A write that would pass it is refused,
 * so the vault never holds more than it can read back.
 */
const MAX_BYTES = 8 * 1024;
const VERSION = 2;

function isSecretName(name: string): name is VaultSecretName {
  return vaultSecretInfo(name) !== undefined;
}

type Values = Partial<Record<VaultSecretName, string>>;

/** Parse either format: v2 `{secrets:{name:value}}` or v1 `{jira_token}`. */
function parseValues(value: unknown): Values {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const state = value as Record<string, unknown>;
  const values: Values = {};
  const stored = state.secrets;
  if (stored && typeof stored === "object" && !Array.isArray(stored)) {
    for (const [name, secret] of Object.entries(stored)) {
      if (isSecretName(name) && typeof secret === "string" && secret)
        values[name] = secret;
    }
  }
  if (
    !values["jira.token"] &&
    typeof state.jira_token === "string" &&
    state.jira_token
  )
    values["jira.token"] = state.jira_token;
  return values;
}

function readValues(path: string): Values {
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
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return {};
    throw error;
  }
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile() || stat.nlink !== 1 || stat.size > MAX_BYTES)
      throw new Error(`Invalid World vault file: ${path}`);
    if (process.platform !== "win32" && (stat.mode & 0o077) !== 0)
      fchmodSync(fd, 0o600);
    return parseValues(JSON.parse(readFileSync(fd, "utf8")));
  } finally {
    closeSync(fd);
  }
}

/** The file's text for these values, refusing one `readValues` couldn't read. */
function serialize(values: Values): string {
  const secrets: Values = {};
  for (const name of (Object.keys(values) as VaultSecretName[]).sort()) {
    if (values[name] && isSecretName(name)) secrets[name] = values[name];
  }
  const text = `${JSON.stringify({ version: VERSION, secrets })}\n`;
  if (Buffer.byteLength(text) > MAX_BYTES)
    throw new VaultFullError(
      `The vault holds at most ${MAX_BYTES / 1024} KiB; remove a token before adding this one`,
    );
  return text;
}

/** The stored values for a change; an unreadable file is never replaced. */
function readForChange(path: string): Values {
  try {
    return readValues(path);
  } catch {
    throw new VaultUnreadableError(
      "World can't read its vault file, so it won't overwrite it; fix or remove the file first",
    );
  }
}

function applyChanges(values: Values, changes: VaultChanges): Values {
  const next = { ...values };
  for (const name of Object.keys(changes) as VaultSecretName[]) {
    const value = changes[name];
    if (value) next[name] = value;
    else delete next[name];
  }
  return next;
}

/** A vault in one private file; see the module comment for its protections. */
export function fileVault(
  path: string,
  options: { writable?: () => boolean } = {},
): Vault {
  const update = (changes: VaultChanges) => {
    if (options.writable && !options.writable())
      throw new Error("World storage is closed");
    const text = serialize(applyChanges(readForChange(path), changes));
    replaceDataFile(path, text);
  };
  return {
    get: (name) => readValues(path)[name],
    set: (name, value) => update({ [name]: value }),
    update,
    status: () => {
      let values: Values = {};
      let detail =
        "A private file in World's data folder that only your user can read.";
      try {
        values = readValues(path);
      } catch {
        detail =
          "World can't read its vault file; fix or remove it before setting tokens.";
      }
      return {
        backend: "file",
        label: "Private file",
        detail,
        secrets: (Object.keys(values) as VaultSecretName[]).flatMap((name) => {
          const info = vaultSecretInfo(name);
          return info && !info.hidden
            ? [{ name, label: info.label, usedBy: info.usedBy }]
            : [];
        }),
      };
    },
  };
}
