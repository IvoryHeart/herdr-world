import { createHmac } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import { assertSafeDataPath, replaceDataFile } from "../config/data-paths";

/**
 * The signed-in devices, the chosen password and the sign-in history, kept
 * in `sign-in.json` in the data folder: owner-only (0600), replaced
 * atomically, never holding a session secret itself. Each device keeps only
 * a SHA-256 digest of its session token, and the password only its Argon2id
 * hash. A file store, unlike a `world.sqlite` table, needs no schema step,
 * so an older World that ignores it can still open the data folder.
 */

/** How a device signed in. `earlier`: before devices were listed. */
export type SignInHow =
  "computer" | "paired" | "password" | "key" | "pin" | "earlier";

export type DeviceRecord = {
  id: string;
  /**
   * SHA-256 of the session token (pushSessionBinding, so Web Push devices
   * can be revoked with it); the token itself is never stored.
   */
  tokenHash: string;
  name: string;
  how: SignInHow;
  addedAt: number;
  lastSeenAt: number;
  /** The session token's own expiry. */
  expiresAt: number;
  /** Signed in before the list existed: tombstoned when signed out. */
  legacy?: true;
};

/** `changed`: the password or network access, not one device. */
type AuditEvent = "added" | "signed-out" | "refused" | "changed";

export type AuditEntry = {
  at: number;
  event: AuditEvent;
  /** A device name, never a secret. */
  device?: string;
  how?: SignInHow;
  /** A short code: `link`, `code`, `password`, `idle`, `all`, … */
  reason: string;
  /** The client address the request came from. */
  address?: string;
  /** Identical refusals from one address coalesce into one entry. */
  count?: number;
};

/**
 * The devices of another session signing key, kept while that key is away.
 * A stand-in key (a locked keychain) must not sign them out for good: when
 * the key they belong to comes back, they come back. Their session tokens
 * are signed by that key, so no other key ever accepts them.
 */
export type PausedDevices = {
  secretId: string;
  legacyBefore: number;
  devices: DeviceRecord[];
  tombstones: { tokenHash: string; expiresAt: number }[];
};

export type SignInState = {
  version: 1;
  /** Which session signing secret the devices belong to. */
  secretId: string;
  /**
   * Sessions issued before this time (ms) joined no list yet: they are
   * adopted on first use. Zero once every device must be listed.
   */
  legacyBefore: number;
  devices: DeviceRecord[];
  /** Signed-out legacy sessions, so they are never adopted again. */
  tombstones: { tokenHash: string; expiresAt: number }[];
  password: { hash: string; setAt: number } | null;
  /**
   * "Let devices on my network connect" for a World started by hand, which
   * otherwise listens on this computer only. Off unless turned on.
   */
  network: boolean;
  audit: AuditEntry[];
  /** Devices of other signing keys, newest first, until they expire. */
  paused: PausedDevices[];
};

/** Where the state lives; tests keep it in memory. */
export type SignInStorage = {
  read(): unknown;
  write(state: SignInState): void;
};

const SIGN_IN_FILE_MAX_BYTES = 512 * 1024;
/** pushSessionBinding: base64url SHA-256. */
const HASH = /^[A-Za-z0-9_-]{43}$/;
const HOWS: readonly SignInHow[] = [
  "computer",
  "paired",
  "password",
  "key",
  "pin",
  "earlier",
];
const EVENTS: readonly AuditEvent[] = [
  "added",
  "signed-out",
  "refused",
  "changed",
];

/** A stable id for the session signing secret that tells nothing about it. */
export function signInSecretId(sessionSecret: string): string {
  return createHmac("sha256", Buffer.from(sessionSecret, "hex"))
    .update("herdr-world:sign-in-store:v1\0")
    .digest("hex")
    .slice(0, 32);
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);
const isTime = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0;
const shortText = (value: unknown, max = 120): value is string =>
  typeof value === "string" && value.length <= max;

function parseDevice(value: unknown): DeviceRecord | null {
  if (!isRecord(value)) return null;
  const { id, tokenHash, name, how, addedAt, lastSeenAt, expiresAt, legacy } =
    value;
  if (
    !shortText(id, 64) ||
    typeof tokenHash !== "string" ||
    !HASH.test(tokenHash) ||
    !shortText(name) ||
    !HOWS.includes(how as SignInHow) ||
    !isTime(addedAt) ||
    !isTime(lastSeenAt) ||
    !isTime(expiresAt)
  )
    return null;
  return {
    id,
    tokenHash,
    name,
    how: how as SignInHow,
    addedAt,
    lastSeenAt,
    expiresAt,
    ...(legacy === true ? { legacy: true as const } : {}),
  };
}

function parseAudit(value: unknown): AuditEntry | null {
  if (!isRecord(value)) return null;
  const { at, event, device, how, reason, address, count } = value;
  if (
    !isTime(at) ||
    !EVENTS.includes(event as AuditEvent) ||
    !shortText(reason, 32) ||
    (device !== undefined && !shortText(device)) ||
    (how !== undefined && !HOWS.includes(how as SignInHow)) ||
    (address !== undefined && !shortText(address, 64)) ||
    (count !== undefined && !isTime(count))
  )
    return null;
  return {
    at,
    event: event as AuditEvent,
    reason,
    ...(device === undefined ? {} : { device }),
    ...(how === undefined ? {} : { how: how as SignInHow }),
    ...(address === undefined ? {} : { address }),
    ...(count === undefined ? {} : { count }),
  };
}

/**
 * The stored state, or null when it is missing or unreadable. Entries that
 * do not parse are left out, so one bad record never signs everyone out.
 */
export function parseSignInState(value: unknown): SignInState | null {
  if (!isRecord(value) || value.version !== 1) return null;
  const {
    secretId,
    legacyBefore,
    devices,
    tombstones,
    password,
    network,
    audit,
    paused,
  } = value;
  if (
    typeof secretId !== "string" ||
    !isTime(legacyBefore) ||
    !Array.isArray(devices) ||
    !Array.isArray(tombstones) ||
    !Array.isArray(audit)
  )
    return null;
  const parsedPassword =
    isRecord(password) &&
    typeof password.hash === "string" &&
    password.hash.startsWith("$argon2id$") &&
    password.hash.length <= 512 &&
    isTime(password.setAt)
      ? { hash: password.hash, setAt: password.setAt }
      : null;
  return {
    version: 1,
    secretId,
    legacyBefore,
    devices: devices.map(parseDevice).filter((d) => d !== null),
    tombstones: parseTombstones(tombstones),
    password: parsedPassword,
    network: network === true,
    audit: audit.map(parseAudit).filter((a) => a !== null),
    paused: (Array.isArray(paused) ? paused : []).flatMap((set) =>
      isRecord(set) &&
      typeof set.secretId === "string" &&
      isTime(set.legacyBefore) &&
      Array.isArray(set.devices) &&
      Array.isArray(set.tombstones)
        ? [
            {
              secretId: set.secretId,
              legacyBefore: set.legacyBefore,
              devices: set.devices.map(parseDevice).filter((d) => d !== null),
              tombstones: parseTombstones(set.tombstones),
            },
          ]
        : [],
    ),
  };
}

function parseTombstones(
  value: unknown[],
): { tokenHash: string; expiresAt: number }[] {
  return value.filter(
    (t): t is { tokenHash: string; expiresAt: number } =>
      isRecord(t) &&
      typeof t.tokenHash === "string" &&
      HASH.test(t.tokenHash) &&
      isTime(t.expiresAt),
  );
}

/** `sign-in.json` in the data folder, owner-only. */
export function signInFileStorage(path: string): SignInStorage {
  return {
    read() {
      assertSafeDataPath(path);
      let size: number;
      try {
        size = statSync(path).size;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT")
          return undefined;
        throw error;
      }
      if (size > SIGN_IN_FILE_MAX_BYTES) return null;
      try {
        return JSON.parse(readFileSync(path, "utf8"));
      } catch {
        return null;
      }
    },
    write(state) {
      replaceDataFile(path, `${JSON.stringify(state)}\n`, 0o600);
    },
  };
}

/** @internal State kept in memory, for tests. */
export function memorySignInStorage(initial?: unknown) {
  let stored: unknown = initial;
  return {
    read: () => stored,
    write(state: SignInState) {
      stored = structuredClone(state);
    },
    get state() {
      return stored as SignInState | undefined;
    },
  };
}
