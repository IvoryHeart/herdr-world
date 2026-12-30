import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";
import {
  closeSync,
  constants,
  fchmodSync,
  fstatSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  renameSync,
  rmSync,
} from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { lockSync } from "proper-lockfile";
import type {
  VaultSecretStatus,
  VaultStatus,
} from "../../../shared/worldVault";
import {
  assertSafeDataPath,
  publishDataFile,
  replaceDataFile,
} from "../config/data-paths";
import { type KeyStore, systemKeyStore } from "./keychain";

/**
 * World's one vault: every secret World keeps, and the only way to them.
 * Values stay in the service and its CLI; the browser, logs and CLI output
 * learn only which names are set.
 *
 * The secrets sit in `vault.json` in World's data folder, encrypted with
 * AES-256-GCM. Its key is kept outside that file:
 *
 * - in the system keychain when one is unlocked and reachable without a
 *   prompt (keychain.ts). Then a copy of the data folder, a backup or a
 *   stolen disk image without the keychain reveals nothing.
 * - otherwise (no screen, a locked keychain, `HERDR_WORLD_VAULT_KEYCHAIN=off`)
 *   in `vault.key`, a separate owner-only file beside it. That keeps the
 *   vault file alone unreadable (pasted into a report, synced or backed up
 *   on its own), but anyone who can read your files can read both.
 *
 * Where the key lives is chosen once, when the vault is made, and kept: a
 * service started at boot before anyone unlocks the keychain would
 * otherwise lose its secrets. A keychain that is locked later makes the
 * vault wait (reads find nothing, writes are refused) and World tries
 * again on the next read; it never waits for an answer to a prompt.
 *
 * A vault World can't open (a damaged file, a missing or different key) is
 * never written over: it stays as it is, writes are refused and the status
 * says why, so putting the right key back brings every secret back. Only an
 * explicit `herdr-world vault reset` sets it aside, under a numbered name
 * (`vault.unreadable-<n>.json`, with its `vault.key`), and the next write
 * starts a new vault.
 *
 * Every change is one transaction across processes: the service and a CLI
 * command (`auth rotate`) each take `vault.json.lock` before they read the
 * vault and hold it until the new file is in place, so neither can bring
 * back the other's old value.
 *
 * Older releases kept the Jira token in `source-secrets*.json`, the sign-in
 * recovery key in `auth-token`, the session signing key in
 * `session-secret.json` and the Web Push private key in `web-push.json`.
 * Moving a secret in removes it from its old file, so an old value still
 * present was written later, by an older release, and wins: it is read
 * until it is moved in again.
 */

/**
 * Every secret World may keep. `perInstance`: each settings file names an
 * instance, which keeps its own value. A new secret is added here, and its
 * integration reads and writes it only through `Vault`.
 */
const VAULT_SECRETS = {
  "jira.token": {
    label: "Jira API token",
    usedBy: "source:jira",
    perInstance: true,
  },
  "login.token": {
    label: "Sign-in recovery key",
    usedBy: "sign-in",
    perInstance: false,
  },
  "session.secret": {
    label: "Session signing key",
    usedBy: "sign-in",
    perInstance: false,
  },
  "push.vapid": {
    label: "Web Push private key",
    usedBy: "notifications",
    perInstance: false,
  },
} as const;

export type VaultSecretName = keyof typeof VAULT_SECRETS;

/** The vault can't be read or written right now; try again later. */
export class VaultUnavailableError extends Error {}

/**
 * The vault can't be opened (damaged, or its key is gone or different). It is
 * kept as it is: World refuses to write over it until the owner sets it
 * aside (`reset`).
 */
export class VaultUnreadableError extends VaultUnavailableError {}

/** What `herdr-world vault reset` tells the owner to do instead. */
export const VAULT_RESET_COMMAND = "herdr-world vault reset";

export interface Vault {
  get(name: VaultSecretName): string | undefined;
  /** Store a value, or remove it with `undefined` or an empty string. */
  set(name: VaultSecretName, value: string | undefined): void;
  /** Move secrets older releases left in their own files; names moved. */
  migrate(): VaultSecretName[];
  /** `locked`: its key is in a keychain out of reach now; try later. */
  state(): VaultState;
  status(): VaultStatus;
  /**
   * Set an unreadable vault aside, kept under a numbered name, so the next
   * write starts a new one: the owner's explicit choice, never automatic.
   * Returns the files' new names, or null when the vault is not unreadable.
   */
  reset(): string[] | null;
}

type VaultState = "open" | "empty" | "locked" | "unreadable";

/** A secret's file from an older release. */
export type LegacySecret = {
  read(): string | undefined;
  remove(): void;
};

type VaultOptions = {
  /** `vault.json`; `vault.key` sits beside it. */
  path: string;
  /** Null: the key is always kept in `vault.key`. */
  keyStore: KeyStore | null;
  /** Scopes per-instance names; absent for the data folder's own instance. */
  instance?: string;
  legacy?: Partial<Record<VaultSecretName, LegacySecret>>;
  writable?: () => boolean;
};

const VERSION = 3;
const MAX_BYTES = 64 * 1024;
const KEY_LABEL = "Herdr World vault key";
type KeyPlace = "keychain" | "file";

type Header = { place: KeyPlace; id: string; nonce: string; data: string };
type Values = Record<string, string>;
type Key = { id: string; key: Buffer };

/**
 * - `open`: read and decrypted.
 * - `empty`: no vault yet; the first write makes one.
 * - `locked`: its key is in a keychain World can't reach now.
 * - `unreadable`: damaged, or its key is gone or different; kept as it is,
 *   and writes are refused until the owner sets it aside (`reset`).
 */
type Loaded =
  | { state: "open"; place: KeyPlace; key: Key; values: Values }
  | { state: "empty" }
  | { state: "locked"; place: "keychain" }
  | { state: "unreadable"; place?: KeyPlace; reason: string };

/** Keys already read in this process, by vault file and key id. */
const keyCache = new Map<string, Key>();
/** Entries this process moved in from older files, by vault file. */
const movedIn = new Map<string, Set<string>>();

const changeListeners = new Set<(path: string) => void>();

/**
 * Hear of every write this process makes to a vault (its `vault.json`
 * path), so World publishes the new status at once; writes by another World
 * process are seen by reading the files again (vault-watch.ts).
 */
export function onVaultChange(listener: (path: string) => void): () => void {
  changeListeners.add(listener);
  return () => void changeListeners.delete(listener);
}

/**
 * A vault transaction waits this many times this long for another process's
 * (`LOCK_PAUSE_MS`); each holds the lock only to read, change and replace one
 * small file. A lock left by a process that died is taken over once it is
 * `LOCK_STALE_MS` old, longer than any transaction with its keychain helpers.
 */
const LOCK_ATTEMPTS = 200;
const LOCK_PAUSE_MS = 25;
const LOCK_STALE_MS = 60_000;
const lockPause = new Int32Array(new SharedArrayBuffer(4));

/** Hold the vault's lock across processes; returns its release. */
function lockVault(path: string): () => void {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const lockPath = `${path}.lock`;
  for (let attempt = 0; ; attempt++) {
    assertSafeDataPath(path);
    try {
      const stat = lstatSync(lockPath);
      if (stat.isSymbolicLink() || !stat.isDirectory())
        throw new Error(`Invalid World vault lock: ${basename(lockPath)}`);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
    try {
      return lockSync(path, {
        realpath: false,
        retries: 0,
        stale: LOCK_STALE_MS,
      });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ELOCKED") throw error;
      if (attempt >= LOCK_ATTEMPTS)
        throw new VaultUnavailableError(
          "World's vault is busy with another World process; try again.",
        );
      Atomics.wait(lockPause, 0, 0, LOCK_PAUSE_MS);
    }
  }
}

const keyId = (key: Buffer) =>
  createHash("sha256")
    .update("herdr-world:vault-key-id\0")
    .update(key)
    .digest("hex")
    .slice(0, 16);

const additionalData = (place: KeyPlace, id: string) =>
  Buffer.from(`herdr-world:vault:v${VERSION}\0${place}\0${id}`);

function readPrivate(path: string, maxBytes: number): string | undefined {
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
    if (!stat.isFile() || stat.nlink !== 1 || stat.size > maxBytes)
      throw new Error(`Invalid World vault file: ${basename(path)}`);
    if (process.platform !== "win32" && (stat.mode & 0o077) !== 0)
      fchmodSync(fd, 0o600);
    return readFileSync(fd, "utf8");
  } finally {
    closeSync(fd);
  }
}

function parseHeader(text: string): Header | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const { version, key, nonce, data } = value as Record<string, unknown>;
  const place = (key as { place?: unknown } | null)?.place;
  const id = (key as { id?: unknown } | null)?.id;
  if (
    version !== VERSION ||
    (place !== "keychain" && place !== "file") ||
    typeof id !== "string" ||
    !/^[a-f0-9]{16}$/.test(id) ||
    typeof nonce !== "string" ||
    typeof data !== "string"
  )
    return null;
  return { place, id, nonce, data };
}

function decrypt(header: Header, key: Key): Values | null {
  try {
    const sealed = Buffer.from(header.data, "base64");
    const decipher = createDecipheriv(
      "aes-256-gcm",
      key.key,
      Buffer.from(header.nonce, "base64"),
    );
    decipher.setAAD(additionalData(header.place, header.id));
    decipher.setAuthTag(sealed.subarray(sealed.length - 16));
    const plain = Buffer.concat([
      decipher.update(sealed.subarray(0, sealed.length - 16)),
      decipher.final(),
    ]).toString("utf8");
    const parsed = JSON.parse(plain) as { secrets?: unknown };
    const values: Values = {};
    if (parsed.secrets && typeof parsed.secrets === "object")
      for (const [name, secret] of Object.entries(parsed.secrets))
        if (typeof secret === "string" && secret) values[name] = secret;
    return values;
  } catch {
    return null;
  }
}

function seal(place: KeyPlace, key: Key, values: Values): string {
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key.key, nonce);
  cipher.setAAD(additionalData(place, key.id));
  const sealed = Buffer.concat([
    cipher.update(JSON.stringify({ secrets: values }), "utf8"),
    cipher.final(),
    cipher.getAuthTag(),
  ]);
  return `${JSON.stringify({
    version: VERSION,
    key: { place, id: key.id },
    nonce: nonce.toString("base64"),
    data: sealed.toString("base64"),
  })}\n`;
}

/** The keychain item of one key: the service plus the key's own id. */
const keychainAccount = (id: string) => `vault-${id}`;

function parseKey(text: string | undefined): Key | null {
  const hex = text?.trim();
  if (!hex || !/^[a-f0-9]{64}$/.test(hex)) return null;
  const key = Buffer.from(hex, "hex");
  return { id: keyId(key), key };
}

/** @internal */
export function openVault(options: VaultOptions): Vault {
  const path = resolve(options.path);
  const keyPath = join(dirname(path), "vault.key");
  const legacy = options.legacy ?? {};

  const entry = (name: VaultSecretName) =>
    VAULT_SECRETS[name].perInstance && options.instance
      ? `${name}@${options.instance}`
      : name;
  const nameOf = (stored: string): VaultSecretName | null => {
    const [name, instance] = stored.split("@", 2) as [string, string?];
    if (!Object.hasOwn(VAULT_SECRETS, name)) return null;
    const secret = name as VaultSecretName;
    if (!VAULT_SECRETS[secret].perInstance) return instance ? null : secret;
    return (instance ?? undefined) === (options.instance || undefined)
      ? secret
      : null;
  };

  function fileKey(): Key | null {
    return parseKey(readPrivate(keyPath, 1024));
  }

  /** A sound key file is there, but it is not this vault's. */
  function differentFileKey(): boolean {
    try {
      return fileKey() !== null;
    } catch {
      return false;
    }
  }

  function keyFor(header: Header): Key | "locked" | null {
    const cached = keyCache.get(`${path}\0${header.id}`);
    if (cached) return cached;
    let key: Key | null;
    if (header.place === "file") {
      key = fileKey();
    } else {
      const store = options.keyStore;
      if (!store || store.probe() !== "unlocked") return "locked";
      let text: string | null;
      try {
        text = store.read(keychainAccount(header.id));
      } catch {
        // A helper that failed or timed out: try again on the next read.
        return "locked";
      }
      key = parseKey(text ?? undefined);
    }
    if (!key || key.id !== header.id) return null;
    keyCache.set(`${path}\0${key.id}`, key);
    return key;
  }

  function load(): Loaded {
    let text: string | undefined;
    try {
      text = readPrivate(path, MAX_BYTES);
    } catch (error) {
      return { state: "unreadable", reason: (error as Error).message };
    }
    if (text === undefined) return { state: "empty" };
    const header = parseHeader(text);
    if (!header)
      return { state: "unreadable", reason: "the vault file is damaged" };
    let key: Key | "locked" | null;
    try {
      key = keyFor(header);
    } catch (error) {
      return {
        state: "unreadable",
        place: header.place,
        reason: (error as Error).message,
      };
    }
    if (key === "locked") return { state: "locked", place: "keychain" };
    if (!key)
      return {
        state: "unreadable",
        place: header.place,
        reason:
          header.place === "keychain"
            ? "its key is missing from the system keychain"
            : differentFileKey()
              ? "its key file (vault.key) holds a different key"
              : "its key file (vault.key) is missing or damaged",
      };
    const values = decrypt(header, key);
    if (!values)
      return {
        state: "unreadable",
        place: header.place,
        reason: "its key does not open it",
      };
    return { state: "open", place: header.place, key, values };
  }

  /** A new key: in the keychain when it takes one without asking. */
  function makeKey(): { place: KeyPlace; key: Key } {
    const store = options.keyStore;
    if (store?.probe() === "unlocked") {
      const raw = randomBytes(32);
      const key = { id: keyId(raw), key: raw };
      try {
        store.write(keychainAccount(key.id), raw.toString("hex"), KEY_LABEL);
        // Keep it only once it reads back: the next start must find it.
        if (
          parseKey(store.read(keychainAccount(key.id)) ?? undefined)?.id ===
          key.id
        ) {
          keyCache.set(`${path}\0${key.id}`, key);
          return { place: "keychain", key };
        }
      } catch {
        // Fall through to the file.
      }
      try {
        store.remove(keychainAccount(key.id));
      } catch {
        // Nothing was stored.
      }
    }
    let key = fileKey();
    if (!key) {
      const raw = randomBytes(32);
      try {
        publishDataFile(keyPath, `${raw.toString("hex")}\n`);
      } catch (error) {
        // Another process made it first, or a damaged one is in the way.
        if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
        if (!fileKey()) replaceDataFile(keyPath, `${raw.toString("hex")}\n`);
      }
      key = fileKey();
      if (!key) throw new Error("World could not keep its vault key");
    }
    keyCache.set(`${path}\0${key.id}`, key);
    return { place: "file", key };
  }

  function assertWritable() {
    if (options.writable && !options.writable())
      throw new Error("World storage is closed");
  }

  /** One change, read and written under the vault's lock. */
  function write(change: (values: Values) => void) {
    assertWritable();
    const release = lockVault(path);
    try {
      writeLocked(change);
    } finally {
      release();
    }
    for (const listener of changeListeners) listener(path);
  }

  function writeLocked(change: (values: Values) => void) {
    const loaded = load();
    if (loaded.state === "locked")
      throw new VaultUnavailableError(
        "World's vault key is in the system keychain, which is locked or out of reach. Unlock it on this computer and try again.",
      );
    if (loaded.state === "open") {
      const values = { ...loaded.values };
      change(values);
      replaceDataFile(path, seal(loaded.place, loaded.key, values));
      return;
    }
    // Never write over a vault World can't open: its right key may come back.
    if (loaded.state === "unreadable")
      throw new VaultUnreadableError(
        `World can't open its vault: ${loaded.reason}. It is kept as it is; put its key back and restart World, or run \`${VAULT_RESET_COMMAND}\` to set it aside and start a new one.`,
      );
    // No vault yet: make one.
    const values: Values = {};
    change(values);
    const made = makeKey();
    replaceDataFile(path, seal(made.place, made.key, values));
  }

  /** Move the vault and its key file aside under the first free number. */
  function setAside(): string[] {
    const folder = dirname(path);
    const exists = (file: string) => {
      try {
        lstatSync(file);
        return true;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
        throw error;
      }
    };
    let n = 1;
    while (
      exists(join(folder, `vault.unreadable-${n}.json`)) ||
      exists(join(folder, `vault.unreadable-${n}.key`))
    )
      n++;
    const kept: string[] = [];
    for (const [from, to] of [
      [path, `vault.unreadable-${n}.json`],
      [keyPath, `vault.unreadable-${n}.key`],
    ] as const) {
      if (!exists(from)) continue;
      assertSafeDataPath(join(folder, to));
      renameSync(from, join(folder, to));
      kept.push(to);
    }
    return kept;
  }

  function legacyValue(name: VaultSecretName): string | undefined {
    try {
      return legacy[name]?.read() || undefined;
    } catch {
      return undefined;
    }
  }

  const vault: Vault = {
    state: () => load().state,
    reset() {
      assertWritable();
      const release = lockVault(path);
      let kept: string[] | null = null;
      try {
        if (load().state === "unreadable") kept = setAside();
      } finally {
        release();
      }
      if (kept) for (const listener of changeListeners) listener(path);
      return kept;
    },
    get(name) {
      const old = legacyValue(name);
      if (old) return old;
      const loaded = load();
      return loaded.state === "open" ? loaded.values[entry(name)] : undefined;
    },
    set(name, value) {
      write((values) => {
        if (value) values[entry(name)] = value;
        else delete values[entry(name)];
      });
      // The vault holds it now; an old file would shadow it.
      try {
        legacy[name]?.remove();
      } catch {
        // Read again and moved on the next start.
      }
    },
    migrate() {
      const done: VaultSecretName[] = [];
      for (const name of Object.keys(legacy) as VaultSecretName[]) {
        const value = legacyValue(name);
        if (!value) continue;
        try {
          write((values) => {
            values[entry(name)] = value;
          });
          const loaded = load();
          // Remove the old file only once the vault gives the value back.
          if (loaded.state !== "open" || loaded.values[entry(name)] !== value)
            continue;
          legacy[name]?.remove();
          done.push(name);
          const moved = movedIn.get(path) ?? new Set<string>();
          moved.add(entry(name));
          movedIn.set(path, moved);
        } catch {
          // Locked or closed: the old file is still read; try next start.
        }
      }
      return done;
    },
    status() {
      const loaded = load();
      const place =
        loaded.state === "open" || loaded.state === "locked"
          ? loaded.place
          : loaded.state === "unreadable" && loaded.place
            ? loaded.place
            : options.keyStore?.probe() === "unlocked"
              ? "keychain"
              : "file";
      const stored = new Set<VaultSecretName>();
      if (loaded.state === "open")
        for (const key of Object.keys(loaded.values)) {
          const name = nameOf(key);
          if (name) stored.add(name);
        }
      for (const name of Object.keys(legacy) as VaultSecretName[])
        if (legacyValue(name)) stored.add(name);
      const secrets: VaultSecretStatus[] = (
        Object.keys(VAULT_SECRETS) as VaultSecretName[]
      )
        .filter((name) => stored.has(name))
        .map((name) => ({
          name,
          label: VAULT_SECRETS[name].label,
          usedBy: VAULT_SECRETS[name].usedBy,
        }));
      const moved = [...(movedIn.get(path) ?? [])]
        .map(nameOf)
        .filter((name): name is VaultSecretName => name !== null);
      const where =
        options.keyStore?.label ?? "this computer's system keychain";
      const detail =
        loaded.state === "locked"
          ? `Its key is in ${where}, which is locked or out of reach right now, so World can't read the secrets. Unlock it on this computer; World tries again on its own. The sign-in recovery key works again once World restarts.`
          : loaded.state === "unreadable"
            ? `World can't open its vault: ${loaded.reason}. It is kept as it is, and secrets can't be saved until it opens: put its key back and restart World, or run \`${VAULT_RESET_COMMAND}\` on this computer to set it aside and start a new one (then enter your tokens again).`
            : place === "keychain"
              ? `Secrets are encrypted in World's data folder; the key is kept in ${where}. A copy of the folder alone reveals nothing.`
              : "Secrets are encrypted in World's data folder; the key is in a separate owner-only file there. A copied vault file alone stays unreadable, but anyone who can read your files can read both.";
      return {
        backend: place,
        label:
          place === "keychain"
            ? "System keychain"
            : "Encrypted file on this computer",
        state: loaded.state === "empty" ? "open" : loaded.state,
        detail,
        secrets,
        ...(moved.length
          ? { moved: moved.map((name) => VAULT_SECRETS[name].label) }
          : {}),
      };
    },
  };
  return vault;
}

/** One vault per data folder and instance in a process. */
const opened = new Map<string, Vault>();

/** The instance an older `source-secrets-<hash>.json` name belongs to. */
function instanceOf(sourceSecrets: string | undefined): string | undefined {
  const match = sourceSecrets
    ? /^source-secrets-([a-f0-9]{16})[a-f0-9]*\.json$/.exec(
        basename(sourceSecrets),
      )
    : null;
  return match?.[1];
}

/**
 * World's vault in a data folder. `sourceSecrets` is the instance's older
 * Jira token file (paths.sourceSecrets), which also names the instance.
 */
export function worldVault(
  root: string,
  options: {
    sourceSecrets?: string;
    keyStore?: KeyStore | null;
    legacy?: Partial<Record<VaultSecretName, LegacySecret>>;
  } = {},
): Vault {
  const path = resolve(join(root, "vault.json"));
  const sourceSecrets = resolve(
    options.sourceSecrets ?? join(root, "source-secrets.json"),
  );
  const cacheKey = `${path}\0${sourceSecrets}`;
  const existing =
    options.keyStore === undefined && !options.legacy
      ? opened.get(cacheKey)
      : undefined;
  if (existing) return existing;
  const vault = openVault({
    path,
    keyStore:
      options.keyStore === undefined ? systemKeyStore() : options.keyStore,
    instance: instanceOf(sourceSecrets),
    legacy: options.legacy ?? {
      "jira.token": legacySourceSecrets(sourceSecrets),
      "login.token": legacyAuthToken(join(root, "auth-token")),
    },
  });
  if (options.keyStore === undefined && !options.legacy)
    opened.set(cacheKey, vault);
  return vault;
}

/** The Jira token in an older `source-secrets*.json` (v1 or v2). */
function legacySourceSecrets(path: string): LegacySecret {
  return {
    read() {
      const text = readPrivate(path, 8 * 1024);
      if (text === undefined) return undefined;
      const state = JSON.parse(text) as Record<string, unknown> | null;
      const secrets = state?.secrets as Record<string, unknown> | undefined;
      const value = secrets?.["jira.token"] ?? state?.jira_token;
      return typeof value === "string" && value ? value : undefined;
    },
    remove: () => removeFile(path),
  };
}

const AUTH_TOKEN_PATTERN = /^[a-f0-9]{64}$/;

/** The sign-in recovery key in an older `auth-token` file. */
export function legacyAuthToken(path: string): LegacySecret {
  return {
    read() {
      const token = readPrivate(path, 1024)?.trim();
      if (token === undefined) return undefined;
      if (!AUTH_TOKEN_PATTERN.test(token))
        throw new Error(`invalid generated auth token in ${basename(path)}`);
      return token;
    },
    remove: () => removeFile(path),
  };
}

function removeFile(path: string) {
  assertSafeDataPath(path);
  try {
    rmSync(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
}
