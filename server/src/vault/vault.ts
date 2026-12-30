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
  writeFileSync,
} from "node:fs";
import { hostname } from "node:os";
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
 * otherwise lose its secrets. It never waits for an answer to a prompt.
 *
 * The sign-in keys (`unattended`: the recovery key and the session signing
 * key) are needed on every start and by every CLI command, so with the key
 * in the keychain they are sealed apart, in the same file, with the key in
 * `vault.key`. A keychain that is locked when World starts, or locks while
 * it runs, then holds back only the other secrets (integration tokens, the
 * Web Push key): reads of those find nothing and writes are refused until
 * it is unlocked, and World tries again on the next read. Sign-in, signed-in
 * devices and the CLI keep working. The cost: anyone who can read your files
 * can read the sign-in keys, as with the file key; integration tokens stay
 * behind the keychain.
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
 * instance, which keeps its own value. `unattended`: needed to start World
 * and run its CLI, so never held back by a locked keychain (sealed with the
 * key file). A new secret is added here, and its
 * integration reads and writes it only through `Vault`.
 */
const VAULT_SECRETS = {
  "jira.token": {
    label: "Jira API token",
    usedBy: "source:jira",
    perInstance: true,
    unattended: false,
  },
  "login.token": {
    label: "Sign-in recovery key",
    usedBy: "sign-in",
    perInstance: false,
    unattended: true,
  },
  "session.secret": {
    label: "Session signing key",
    usedBy: "sign-in",
    perInstance: false,
    unattended: true,
  },
  "push.vapid": {
    label: "Web Push private key",
    usedBy: "notifications",
    perInstance: false,
    unattended: false,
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

/**
 * 4 added the `service` section; 3 (no section) is still read and becomes 4
 * on the next write. The main section's sealed data is the same in both.
 */
const VERSION = 4;
/** The newest vault.json format this executable reads. */
export const VAULT_FORMAT = VERSION;
const MAX_BYTES = 64 * 1024;
const KEY_LABEL = "Herdr World vault key";
type KeyPlace = "keychain" | "file";

/** One sealed part of the file: its key's id, nonce and AES-GCM data. */
type Sealed = { id: string; nonce: string; data: string };
/**
 * `vault.json`: the main section, sealed with the key at `place`, and, when
 * that is the keychain, the `service` section of the unattended secrets,
 * sealed with the key file.
 */
type Header = Sealed & { place: KeyPlace; service?: Sealed };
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
  /** `misplaced`: a version 3 keychain vault keeps sign-in keys in its main section. */
  | {
      state: "open";
      place: KeyPlace;
      key: Key;
      values: Values;
      misplaced?: boolean;
    }
  | { state: "empty" }
  /** `values`: the unattended secrets, which the key file still opens. */
  | { state: "locked"; place: "keychain"; header: Header; values: Values }
  | { state: "unreadable"; place?: KeyPlace; reason: string };

/** Keys already read in this process, by vault file and key id. */
const keyCache = new Map<string, Key>();
/** Entries this process moved in from older files, by vault file. */
const movedIn = new Map<string, Set<string>>();
/** Entries whose older file this process could not read, by vault file. */
const notMovedIn = new Map<string, Set<string>>();

function mark(marks: Map<string, Set<string>>, path: string, entry: string) {
  const set = marks.get(path) ?? new Set<string>();
  set.add(entry);
  marks.set(path, set);
}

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

/** Another World process holds the vault's lock; try again. */
class VaultBusyError extends VaultUnavailableError {}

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

/** Hold the vault's lock across processes; returns its release. */
function lockVault(path: string): () => void {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const lockPath = `${path}.lock`;
  const ownerPath = join(lockPath, "owner");
  let takenOver = false;
  for (let attempt = 0; ; attempt++) {
    assertSafeDataPath(path);
    try {
      const stat = lstatSync(lockPath);
      if (stat.isSymbolicLink() || !stat.isDirectory())
        throw new Error(`Invalid World vault lock: ${basename(lockPath)}`);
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
      if ((error as NodeJS.ErrnoException).code !== "ELOCKED") throw error;
      const dead = takenOver ? null : deadLock(lockPath);
      // Still the same lock directory: nobody took it over meanwhile.
      if (dead !== null && inode(lockPath) === dead) {
        rmSync(lockPath, { recursive: true, force: true });
        takenOver = true;
        continue;
      }
      if (attempt >= LOCK_ATTEMPTS)
        throw new VaultBusyError(
          "World's vault is busy with another World process; try again.",
        );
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

const keyId = (key: Buffer) =>
  createHash("sha256")
    .update("herdr-world:vault-key-id\0")
    .update(key)
    .digest("hex")
    .slice(0, 16);

// Fixed at 3, so a main section sealed by version 3 opens unchanged in 4.
const additionalData = (place: KeyPlace, id: string) =>
  Buffer.from(`herdr-world:vault:v3\0${place}\0${id}`);
const serviceData = (id: string) =>
  Buffer.from(`herdr-world:vault:v4\0service\0${id}`);

const KEY_ID = /^[a-f0-9]{16}$/;

/** Whether `stored` (a name, or `name@instance`) is an unattended secret. */
function unattended(stored: string): boolean {
  const name = stored.split("@", 1)[0] ?? "";
  return (
    Object.hasOwn(VAULT_SECRETS, name) &&
    VAULT_SECRETS[name as VaultSecretName].unattended
  );
}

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

function parseSealed(value: unknown): Sealed | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const { id, nonce, data } = value as Record<string, unknown>;
  return typeof id === "string" &&
    KEY_ID.test(id) &&
    typeof nonce === "string" &&
    typeof data === "string"
    ? { id, nonce, data }
    : null;
}

function parseHeader(text: string): Header | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const { version, key, nonce, data, service } = value as Record<
    string,
    unknown
  >;
  const place = (key as { place?: unknown } | null)?.place;
  const main = parseSealed({
    id: (key as { id?: unknown } | null)?.id,
    nonce,
    data,
  });
  if ((version !== 3 && version !== 4) || !main) return null;
  if (place !== "keychain" && place !== "file") return null;
  if (service === undefined) return { place, ...main };
  const sealed = version === 4 && place === "keychain" && parseSealed(service);
  return sealed ? { place, ...main, service: sealed } : null;
}

function unseal(sealed: Sealed, key: Key, aad: Buffer): Values | null {
  try {
    const bytes = Buffer.from(sealed.data, "base64");
    const decipher = createDecipheriv(
      "aes-256-gcm",
      key.key,
      Buffer.from(sealed.nonce, "base64"),
    );
    decipher.setAAD(aad);
    decipher.setAuthTag(bytes.subarray(bytes.length - 16));
    const plain = Buffer.concat([
      decipher.update(bytes.subarray(0, bytes.length - 16)),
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

function sealPart(key: Key, values: Values, aad: Buffer): Sealed {
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key.key, nonce);
  cipher.setAAD(aad);
  const sealed = Buffer.concat([
    cipher.update(JSON.stringify({ secrets: values }), "utf8"),
    cipher.final(),
    cipher.getAuthTag(),
  ]);
  return {
    id: key.id,
    nonce: nonce.toString("base64"),
    data: sealed.toString("base64"),
  };
}

function fileText(place: KeyPlace, main: Sealed, service?: Sealed): string {
  return `${JSON.stringify({
    version: VERSION,
    key: { place, id: main.id },
    nonce: main.nonce,
    data: main.data,
    ...(service ? { service } : {}),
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

  /** The key file's key, when it is the one with this id. */
  function keyFileKey(id: string): Key | null {
    const cached = keyCache.get(`${path}\0${id}`);
    if (cached) return cached;
    const key = fileKey();
    if (!key || key.id !== id) return null;
    keyCache.set(`${path}\0${id}`, key);
    return key;
  }

  const keyFileProblem = () =>
    differentFileKey()
      ? "its key file (vault.key) holds a different key"
      : "its key file (vault.key) is missing or damaged";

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
    const unreadable = (reason: string): Loaded => ({
      state: "unreadable",
      place: header.place,
      reason,
    });
    let service: Values = {};
    if (header.service) {
      let key: Key | null;
      try {
        key = keyFileKey(header.service.id);
      } catch (error) {
        return unreadable((error as Error).message);
      }
      if (!key) return unreadable(keyFileProblem());
      const values = unseal(header.service, key, serviceData(key.id));
      if (!values)
        return unreadable("its key file (vault.key) does not open it");
      service = values;
    }
    let key: Key | "locked" | null;
    try {
      key = keyFor(header);
    } catch (error) {
      return unreadable((error as Error).message);
    }
    if (key === "locked")
      return { state: "locked", place: "keychain", header, values: service };
    if (!key)
      return unreadable(
        header.place === "keychain"
          ? "its key is missing from the system keychain"
          : keyFileProblem(),
      );
    const values = unseal(header, key, additionalData(header.place, key.id));
    if (!values) return unreadable("its key does not open it");
    const misplaced =
      header.place === "keychain" && Object.keys(values).some(unattended);
    // A sign-in key written while the keychain was locked is the newer one.
    return {
      state: "open",
      place: header.place,
      key,
      values: { ...values, ...service },
      ...(misplaced ? { misplaced } : {}),
    };
  }

  /** The key file's key, made when there is none yet. */
  function ensureFileKey(): Key {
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
    return key;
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
    return { place: "file", key: ensureFileKey() };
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

  const pick = (values: Values, service: boolean): Values =>
    Object.fromEntries(
      Object.entries(values).filter(([name]) => unattended(name) === service),
    );

  /** The unattended secrets, sealed with the key file; none, no section. */
  function sealService(values: Values): Sealed | undefined {
    const part = pick(values, true);
    if (!Object.keys(part).length) return undefined;
    const key = ensureFileKey();
    return sealPart(key, part, serviceData(key.id));
  }

  function sealAll(place: KeyPlace, key: Key, values: Values): string {
    if (place === "file")
      return fileText(
        place,
        sealPart(key, values, additionalData(place, key.id)),
      );
    return fileText(
      place,
      sealPart(key, pick(values, false), additionalData(place, key.id)),
      sealService(values),
    );
  }

  function writeLocked(change: (values: Values) => void) {
    const loaded = load();
    // Never write over a vault World can't open: its right key may come back.
    if (loaded.state === "unreadable")
      throw new VaultUnreadableError(
        `World can't open its vault: ${loaded.reason}. It is kept as it is; put its key back and restart World, or run \`${VAULT_RESET_COMMAND}\` to set it aside and start a new one.`,
      );
    if (loaded.state === "locked") {
      const values = { ...loaded.values };
      change(values);
      const changed = Object.keys({ ...values, ...loaded.values }).filter(
        (name) => values[name] !== loaded.values[name],
      );
      if (changed.some((name) => !unattended(name)))
        throw new VaultUnavailableError(
          "World's vault key is in the system keychain, which is locked or out of reach. Unlock it on this computer and try again.",
        );
      // Only the key file's section changes; the keychain's stays sealed.
      replaceDataFile(
        path,
        fileText("keychain", loaded.header, sealService(values)),
      );
      return;
    }
    const values: Values = loaded.state === "open" ? { ...loaded.values } : {};
    change(values);
    // No vault yet: make one.
    const { place, key } = loaded.state === "open" ? loaded : makeKey();
    replaceDataFile(path, sealAll(place, key, values));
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
      return loaded.state === "open" || loaded.state === "locked"
        ? loaded.values[entry(name)]
        : undefined;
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
        let value: string | undefined;
        try {
          value = legacy[name]?.read() || undefined;
        } catch {
          // Damaged, or not a plain file: left in place, and said so.
          mark(notMovedIn, path, entry(name));
          continue;
        }
        notMovedIn.get(path)?.delete(entry(name));
        if (!value) continue;
        try {
          write((values) => {
            values[entry(name)] = value;
          });
          const loaded = load();
          // Remove the old file only once the vault gives the value back.
          if (
            (loaded.state !== "open" && loaded.state !== "locked") ||
            loaded.values[entry(name)] !== value
          )
            continue;
          legacy[name]?.remove();
          done.push(name);
          mark(movedIn, path, entry(name));
        } catch {
          // Locked or closed: the old file is still read; try next start.
        }
      }
      // A version 3 keychain vault: seal its sign-in keys with the key file.
      try {
        const loaded = load();
        if (loaded.state === "open" && loaded.misplaced) write(() => {});
      } catch {
        // Tried again on the next start.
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
      if (loaded.state === "open" || loaded.state === "locked")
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
      const labels = (marks: Map<string, Set<string>>) =>
        [...(marks.get(path) ?? [])]
          .map(nameOf)
          .filter((name): name is VaultSecretName => name !== null)
          .map((name) => VAULT_SECRETS[name].label);
      const moved = labels(movedIn);
      const notMoved = labels(notMovedIn);
      const where =
        options.keyStore?.label ?? "this computer's system keychain";
      const detail =
        loaded.state === "locked"
          ? `Its key is in ${where}, which is locked or out of reach right now, so World can't read integration tokens or the Web Push key. Unlock it on this computer; World tries again on its own. Sign-in and the CLI keep working: their keys are sealed with the key file.`
          : loaded.state === "unreadable"
            ? `World can't open its vault: ${loaded.reason}. It is kept as it is, and secrets can't be saved until it opens: put its key back and restart World, or run \`${VAULT_RESET_COMMAND}\` on this computer to set it aside and start a new one (then enter your tokens again).`
            : place === "keychain"
              ? `Secrets are encrypted in World's data folder; the key is kept in ${where}, so a copy of the folder alone reveals no integration token. The sign-in keys are sealed with a separate owner-only key file there, so World and its CLI work while the keychain is locked; anyone who can read your files can read those.`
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
        ...(moved.length ? { moved } : {}),
        ...(notMoved.length ? { notMoved } : {}),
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
