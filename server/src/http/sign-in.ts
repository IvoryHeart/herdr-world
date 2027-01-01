import {
  createHash,
  randomBytes,
  randomInt,
  randomUUID,
  timingSafeEqual,
} from "node:crypto";
import { pushSessionBinding } from "../notifications/web-push";
import type { Clock } from "../service/clock";
import {
  type AuditEntry,
  type DeviceRecord,
  type PausedDevices,
  parseSignInState,
  type SignInHow,
  type SignInState,
  type SignInStorage,
} from "./sign-in-store";

export type { SignInHow } from "./sign-in-store";

/**
 * Sign-in without typing a secret: one-time links for this computer, a QR
 * code or six digits for another device, a password the person chose, and
 * the list of signed-in devices. Links and codes live in memory for two
 * minutes; devices, the password hash and the history live in the store.
 */

/**
 * Sign-in and device requests only World's own pages send: another site's
 * page cannot add it without a preflight this server never grants.
 */
export const SIGN_IN_HEADER = "x-herdr-world-sign-in";
/** How long a link or a code works. @internal */
export const SIGN_IN_TTL_MS = 2 * 60_000;
/** Wrong codes, from anywhere, before the digits stop working. @internal */
export const CODE_MAX_WRONG = 5;
/** A device unused this long is signed out. @internal */
export const DEVICE_IDLE_MS = 14 * 24 * 60 * 60_000;
/** Code and link attempts per minute from all clients together. @internal */
export const GLOBAL_ATTEMPTS_PER_MINUTE = 30;
const CHOSEN_PASSWORD_MIN = 15;
const CHOSEN_PASSWORD_MAX = 1024;
/** Fewer different characters than this is "aaaa…" or "121212…". */
const CHOSEN_PASSWORD_MIN_DISTINCT = 6;
/** Links a person can have waiting at once; the oldest goes first. */
const MAX_LINKS = 8;
/** Signed-in browsers kept; the one unused longest is signed out first. */
const MAX_DEVICES = 64;
const MAX_TOMBSTONES = 256;
const MAX_AUDIT = 200;
/** Signing secrets whose devices wait for it to come back. */
const MAX_PAUSED = 4;
/** Every session signed before the device list has expired after this. */
const LEGACY_MS = 31 * 86_400_000;
/** Identical refusals from one address within this join one entry. */
const AUDIT_COALESCE_MS = 10 * 60_000;
/** Last-seen times reach the store at most this often per device. */
const SEEN_WRITE_MS = 60 * 60_000;
/** Password checks allowed to wait for their turn. */
const MAX_WAITING_CHECKS = 16;
const SECRET_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const ARGON2 = { algorithm: "argon2id", memoryCost: 19_456, timeCost: 2 };

type Pairing = {
  id: string;
  secretDigest: string;
  codeDigest: Buffer;
  expiresAt: number;
  wrong: number;
  /** The device that used it; the pairing is spent. */
  usedBy?: string;
};

export type PairingState =
  | { state: "waiting"; expires_in: number; code_off: boolean }
  | { state: "used"; device: string }
  | { state: "expired" };

export type DeviceView = {
  id: string;
  name: string;
  how: SignInHow;
  current: boolean;
  added_at: number;
  seen_at: number;
};

const digest = (value: string) =>
  createHash("sha256").update(`herdr-world:sign-in:v1\0${value}`).digest();
const hex = (value: string) => digest(value).toString("hex");
/** A session token's digest: the same one Web Push binds its devices to. */
const tokenHash = (token: string) => pushSessionBinding(token);

/**
 * A plain name from the browser's own description of itself. Only words from
 * these lists are shown, so the header cannot put its own text in the list.
 */
export function deviceName(userAgent: string | null): string {
  const agent = userAgent ?? "";
  const first = (list: readonly (readonly [RegExp, string])[]) =>
    list.find(([pattern]) => pattern.test(agent))?.[1];
  const browser = first([
    [/\bEdg(e|A|iOS)?\//, "Edge"],
    [/\bOPR\//, "Opera"],
    [/\bSamsungBrowser\//, "Samsung Internet"],
    [/\b(Firefox|FxiOS)\//, "Firefox"],
    [/\b(Chrome|CriOS)\//, "Chrome"],
    [/\bSafari\//, "Safari"],
  ]);
  const system = first([
    [/\biPhone\b/, "iPhone"],
    [/\biPad\b/, "iPad"],
    [/\bAndroid\b/, "Android"],
    [/\bWindows\b/, "Windows"],
    [/\bMacintosh\b/, "Mac"],
    [/\bCrOS\b/, "Chromebook"],
    [/\bLinux\b/, "Linux"],
  ]);
  if (browser && system) return `${browser} on ${system}`;
  return browser ?? system ?? "Unknown browser";
}

/** Why a chosen password is refused, in words for the person; null if fine. */
export function chosenPasswordProblem(password: unknown): string | null {
  if (typeof password !== "string" || !password) return "Enter a password.";
  const characters = Array.from(password);
  if (characters.length < CHOSEN_PASSWORD_MIN)
    return `Use at least ${CHOSEN_PASSWORD_MIN} characters. Three or four random words work well.`;
  if (characters.length > CHOSEN_PASSWORD_MAX)
    return `Use at most ${CHOSEN_PASSWORD_MAX} characters.`;
  if (new Set(characters).size < CHOSEN_PASSWORD_MIN_DISTINCT)
    return "That repeats too few characters. Three or four random words work well.";
  return null;
}

/** A fixed-window counter shared by every client. */
function globalLimit(now: () => number, perMinute: number) {
  let windowEndsAt = 0;
  let count = 0;
  return () => {
    if (windowEndsAt <= now()) {
      windowEndsAt = now() + 60_000;
      count = 0;
    }
    return ++count <= perMinute;
  };
}

const pausedSize = (sets: PausedDevices[]) =>
  sets.reduce(
    (size, set) => size + 1 + set.devices.length + set.tombstones.length,
    0,
  );

export function createSignIns(deps: {
  clock: Pick<Clock, "now">;
  storage: SignInStorage;
  /** signInSecretId of the session secret the listener signs with. */
  secretId: string;
  /** Mirrors each history entry into the service log. */
  log?: (entry: AuditEntry) => void;
}) {
  const now = () => deps.clock.now();
  const signedOut = new Set<(binding: string, renewed: boolean) => void>();
  /**
   * Counts credential changes. A password check that began under an earlier
   * count signs nobody in: its answer was about a password that is gone.
   */
  let credentials = 0;
  const links = new Map<string, number>();
  let pairing: Pairing | null = null;
  let checks: Promise<unknown> = Promise.resolve();
  let waitingChecks = 0;
  const codeBudget = globalLimit(now, GLOBAL_ATTEMPTS_PER_MINUTE);
  const linkBudget = globalLimit(now, GLOBAL_ATTEMPTS_PER_MINUTE * 2);
  const state = load();
  const byHash = new Map(state.devices.map((d) => [d.tokenHash, d]));
  const tombstones = new Map(
    state.tombstones.map((t) => [t.tokenHash, t.expiresAt]),
  );
  /** Last-seen times not yet written, by device id. */
  const seenSaved = new Map(state.devices.map((d) => [d.id, d.lastSeenAt]));
  sweep();

  /**
   * The stored state, started fresh when missing. Devices of another signing
   * secret cannot sign in under this one, since their tokens are signed by
   * theirs: a changed password or token rotates the secret. They are kept
   * paused, not dropped, so a stand-in secret (a keychain locked at start)
   * signs nobody out for good; when their secret comes back, so do they.
   */
  function load(): SignInState {
    const raw = deps.storage.read();
    const stored = parseSignInState(raw);
    if (stored && stored.secretId === deps.secretId) {
      stored.paused = livePaused(stored.paused);
      return stored;
    }
    const away: PausedDevices[] = stored
      ? [
          {
            secretId: stored.secretId,
            legacyBefore: stored.legacyBefore,
            devices: stored.devices,
            tombstones: stored.tombstones,
          },
          ...stored.paused,
        ]
      : [];
    const back = away.find((set) => set.secretId === deps.secretId);
    const fresh: SignInState = {
      version: 1,
      secretId: deps.secretId,
      // Sessions signed before the list existed join it on first use; when
      // the file was unreadable or the secret changed, none are trusted.
      // Whole seconds, as session tokens count: one signed later never
      // counts as earlier.
      legacyBefore:
        back?.legacyBefore ??
        (raw === undefined ? Math.floor(now() / 1000) * 1000 : 0),
      devices: back?.devices ?? [],
      tombstones: back?.tombstones ?? [],
      password: stored?.password ?? null,
      network: stored?.network ?? false,
      audit: stored?.audit ?? [],
      paused: livePaused(away.filter((set) => set !== back)),
    };
    if (stored?.devices.length)
      audit(fresh, { event: "signed-out", reason: "credentials" });
    else if (raw !== undefined && !stored)
      audit(fresh, { event: "signed-out", reason: "unreadable" });
    if (back?.devices.some((device) => !expired(device)))
      audit(fresh, { event: "changed", reason: "devices-back" });
    deps.storage.write(fresh);
    return fresh;
  }

  /**
   * Paused sets that can still sign anyone in, newest first: expired and
   * idle devices leave, a set with no device left and no earlier session
   * still able to join goes, and a few remain.
   */
  function livePaused(sets: PausedDevices[]): PausedDevices[] {
    return sets
      .map((set) => ({
        ...set,
        devices: set.devices.filter((device) => !expired(device)),
        tombstones: set.tombstones.filter((t) => t.expiresAt > now()),
      }))
      .filter((set) => set.devices.length > 0 || legacyOpen(set.legacyBefore))
      .slice(0, MAX_PAUSED);
  }

  /** Sessions signed before `legacyBefore` may still be unexpired. */
  function legacyOpen(legacyBefore: number): boolean {
    return legacyBefore > 0 && now() - legacyBefore <= LEGACY_MS;
  }

  function save() {
    state.devices = [...byHash.values()];
    state.tombstones = [...tombstones].map(([hash, expiresAt]) => ({
      tokenHash: hash,
      expiresAt,
    }));
    for (const device of state.devices)
      seenSaved.set(device.id, device.lastSeenAt);
    deps.storage.write(state);
  }

  function audit(
    target: SignInState,
    entry: Omit<AuditEntry, "at">,
  ): AuditEntry {
    const last = target.audit.at(-1);
    if (
      entry.event === "refused" &&
      last?.event === "refused" &&
      last.reason === entry.reason &&
      last.address === entry.address &&
      now() - last.at < AUDIT_COALESCE_MS
    ) {
      last.count = (last.count ?? 1) + 1;
      last.at = now();
      return last;
    }
    const full = { at: now(), ...entry };
    target.audit.push(full);
    if (target.audit.length > MAX_AUDIT)
      target.audit.splice(0, target.audit.length - MAX_AUDIT);
    deps.log?.(full);
    return full;
  }

  /**
   * `renewed`: the browser that asked gets a new session at once, so its
   * open pages reconnect instead of signing out.
   */
  function signOut(device: DeviceRecord, reason: string, renewed = false) {
    byHash.delete(device.tokenHash);
    for (const listener of signedOut) listener(device.tokenHash, renewed);
    seenSaved.delete(device.id);
    if (device.legacy && state.legacyBefore) {
      tombstones.set(device.tokenHash, device.expiresAt);
      while (tombstones.size > MAX_TOMBSTONES)
        tombstones.delete(tombstones.keys().next().value as string);
    }
    audit(state, {
      event: "signed-out",
      device: device.name,
      how: device.how,
      reason,
    });
  }

  /** Every later session must be listed: none adopted, none tombstoned. */
  function endAdoption() {
    state.legacyBefore = 0;
    tombstones.clear();
  }

  /**
   * Every device is signed out: the devices of a signing secret that is
   * away too, so they never come back.
   */
  function endPaused(reason: string) {
    if (state.paused.length)
      audit(state, {
        event: "signed-out",
        device: "Devices of an earlier signing key",
        reason,
      });
    state.paused = [];
  }

  function expired(device: DeviceRecord): string | null {
    if (device.expiresAt <= now()) return "expired";
    if (now() - device.lastSeenAt > DEVICE_IDLE_MS) return "idle";
    return null;
  }

  /** Sign out expired and idle devices; drop spent tombstones. */
  function sweep() {
    let changed = false;
    for (const device of [...byHash.values()]) {
      const reason = expired(device);
      if (!reason) continue;
      signOut(device, reason);
      changed = true;
    }
    for (const [hash, expiresAt] of tombstones)
      if (expiresAt <= now()) {
        tombstones.delete(hash);
        changed = true;
      }
    const paused = livePaused(state.paused);
    if (pausedSize(paused) !== pausedSize(state.paused)) {
      state.paused = paused;
      changed = true;
    }
    if (state.legacyBefore && !legacyOpen(state.legacyBefore)) {
      // Every session signed before the list has expired by now.
      endAdoption();
      changed = true;
    }
    if (changed) save();
  }

  function add(
    token: string,
    how: SignInHow,
    name: string,
    expiresAt: number,
    address?: string,
    legacy = false,
  ): DeviceRecord {
    while (byHash.size >= MAX_DEVICES) {
      const oldest = [...byHash.values()].sort(
        (left, right) => left.lastSeenAt - right.lastSeenAt,
      )[0]!;
      signOut(oldest, "too-many");
    }
    const device: DeviceRecord = {
      id: randomUUID(),
      tokenHash: tokenHash(token),
      name,
      how,
      addedAt: now(),
      lastSeenAt: now(),
      expiresAt,
      ...(legacy ? { legacy: true as const } : {}),
    };
    byHash.set(device.tokenHash, device);
    audit(state, { event: "added", device: name, how, reason: how, address });
    save();
    return device;
  }

  function livePairing(): Pairing | null {
    return pairing && !pairing.usedBy && pairing.expiresAt > now()
      ? pairing
      : null;
  }

  function refuse(reason: string, address?: string) {
    const entry = audit(state, { event: "refused", reason, address });
    // A coalesced refusal only counts; it reaches the store with the next
    // write, so a burst of guesses never becomes a burst of writes.
    if (entry.count === undefined) save();
  }

  return {
    /** A link that signs one browser in, once, for the local CLI. */
    openLink(): { secret: string; expires_in: number } {
      for (const [key, expiresAt] of links)
        if (expiresAt <= now()) links.delete(key);
      while (links.size >= MAX_LINKS)
        links.delete(links.keys().next().value as string);
      const secret = randomBytes(32).toString("base64url");
      links.set(hex(secret), now() + SIGN_IN_TTL_MS);
      return { secret, expires_in: SIGN_IN_TTL_MS / 1000 };
    },

    /**
     * A QR secret and six digits for one other device. One pairing at a
     * time: a new one ends the last, so few guesses are ever possible.
     */
    startPairing() {
      const secret = randomBytes(32).toString("base64url");
      const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
      pairing = {
        id: randomUUID(),
        secretDigest: hex(secret),
        codeDigest: digest(code),
        expiresAt: now() + SIGN_IN_TTL_MS,
        wrong: 0,
      };
      return {
        id: pairing.id,
        secret,
        code,
        expires_in: SIGN_IN_TTL_MS / 1000,
      };
    },

    pairingState(id: string): PairingState {
      if (!pairing || pairing.id !== id) return { state: "expired" };
      if (pairing.usedBy) return { state: "used", device: pairing.usedBy };
      const left = pairing.expiresAt - now();
      if (left <= 0) return { state: "expired" };
      return {
        state: "waiting",
        expires_in: Math.ceil(left / 1000),
        code_off: pairing.wrong >= CODE_MAX_WRONG,
      };
    },

    cancelPairing(id: string) {
      if (pairing?.id === id && !pairing.usedBy) pairing = null;
    },

    /**
     * Spend a link or a QR secret: how it signs in, null when unknown, used
     * or expired, or "busy" past the shared limit.
     */
    redeemLink(
      secret: unknown,
      name: string,
      address?: string,
      /** A signed-in browser reopening a spent link is no refusal. */
      signedIn = false,
    ): SignInHow | null | "busy" {
      if (!linkBudget()) return "busy";
      if (typeof secret === "string" && SECRET_PATTERN.test(secret)) {
        const key = hex(secret);
        const expiresAt = links.get(key);
        if (expiresAt !== undefined) {
          links.delete(key);
          if (expiresAt > now()) return "computer";
        }
        const live = livePairing();
        if (live && live.secretDigest === key) {
          live.usedBy = name;
          return "paired";
        }
      }
      if (!signedIn) refuse("link", address);
      return null;
    },

    /**
     * Spend the six digits; a wrong one counts against the code itself, so
     * five wrong tries end these digits (from any address) and the next code
     * shown works at once. "off" says the digits shown now stopped working.
     */
    redeemCode(
      code: unknown,
      name: string,
      address?: string,
    ): SignInHow | null | "busy" | "off" {
      if (!codeBudget()) return "busy";
      const live = livePairing();
      const typed = typeof code === "string" ? code.replace(/[\s-]/g, "") : "";
      if (live && live.wrong < CODE_MAX_WRONG) {
        if (timingSafeEqual(digest(typed), live.codeDigest)) {
          live.usedBy = name;
          return "paired";
        }
        live.wrong++;
      }
      refuse("code", address);
      return live && live.wrong >= CODE_MAX_WRONG ? "off" : null;
    },

    /** Record a wrong password, recovery key or PIN. */
    refusePassword(address?: string, reason = "password") {
      refuse(reason, address);
    },

    /** List a freshly signed session token. */
    admit(
      token: string,
      how: SignInHow,
      userAgent: string | null,
      expiresAt: number,
      address?: string,
    ) {
      add(token, how, deviceName(userAgent), expiresAt, address);
    },

    /**
     * Whether a signed, unexpired session token still signs in, marking its
     * device as just used. A token signed before the list existed joins it.
     */
    allows(
      token: string,
      issuedAt: number,
      expiresAt: number,
      userAgent: string | null,
    ): boolean {
      const hash = tokenHash(token);
      const device = byHash.get(hash);
      if (device) {
        const reason = expired(device);
        if (reason) {
          signOut(device, reason);
          save();
          return false;
        }
        device.lastSeenAt = now();
        if (now() - (seenSaved.get(device.id) ?? 0) >= SEEN_WRITE_MS) save();
        return true;
      }
      if (tombstones.has(hash) || issuedAt >= state.legacyBefore) return false;
      add(token, "earlier", deviceName(userAgent), expiresAt, undefined, true);
      return true;
    },

    list(current: string | null): DeviceView[] {
      sweep();
      const currentHash = current ? tokenHash(current) : null;
      return [...byHash.values()]
        .map((device) => ({
          id: device.id,
          name: device.name,
          how: device.how,
          current: device.tokenHash === currentHash,
          added_at: device.addedAt,
          seen_at: device.lastSeenAt,
        }))
        .sort(
          (left, right) =>
            Number(right.current) - Number(left.current) ||
            right.seen_at - left.seen_at,
        );
    },

    /** Newest first. */
    history(): AuditEntry[] {
      return [...state.audit].reverse();
    },

    /**
     * Run `listener` with the session digest of every device signed out,
     * however it went, so its sockets and alerts end at once. `renewed`
     * marks the session of the browser that changed the password: it is
     * signed out too, and signed in again with a new session.
     */
    onSignedOut(listener: (binding: string, renewed: boolean) => void) {
      signedOut.add(listener);
      return () => signedOut.delete(listener);
    },

    /** Sign out expired and idle devices now. */
    sweep,

    /** Sign one device out, or with "all" every device but `current`. */
    remove(id: string, current: string | null): number {
      const currentHash = current ? tokenHash(current) : null;
      const out = [...byHash.values()].filter((device) =>
        id === "all" ? device.tokenHash !== currentHash : device.id === id,
      );
      for (const device of out)
        signOut(
          device,
          id === "all"
            ? "all"
            : device.tokenHash === currentHash
              ? "self"
              : "removed",
        );
      if (id === "all") {
        endAdoption();
        endPaused("all");
      }
      if (out.length || id === "all") save();
      return out.length;
    },

    /** This browser logged out. */
    forget(token: string) {
      const device = byHash.get(tokenHash(token));
      if (!device) return;
      signOut(device, "logout");
      save();
    },

    hasPassword: () => state.password !== null,

    /** Whether devices on this computer's network may connect. */
    network: () => state.network,

    /** Turn network access on or off; one history entry. */
    setNetwork(on: boolean) {
      if (state.network === on) return;
      state.network = on;
      audit(state, {
        event: "changed",
        reason: on ? "network-on" : "network-off",
      });
      save();
    },

    /**
     * Keep a new password (or none). Every device is signed out, the asking
     * browser's session too, so no copy of any earlier session still works;
     * links and codes not yet used end as well. Returns how the asking
     * browser had signed in, for the new session the caller then gives it.
     */
    async setPassword(
      password: string | null,
      current: string | null,
    ): Promise<SignInHow | null> {
      const hash =
        password === null
          ? null
          : await Bun.password.hash(password.normalize("NFC"), ARGON2 as never);
      // From here on nothing waits: the change, the sign-outs and the new
      // count land together, before any other request runs.
      credentials++;
      state.password = hash === null ? null : { hash, setAt: now() };
      links.clear();
      pairing = null;
      const currentHash = current ? tokenHash(current) : null;
      const asking = currentHash ? byHash.get(currentHash) : undefined;
      for (const device of [...byHash.values()])
        signOut(device, "password", device === asking);
      endAdoption();
      endPaused("password");
      audit(state, {
        event: "changed",
        reason: hash ? "password-set" : "password-removed",
      });
      save();
      return asking?.how ?? null;
    },

    /**
     * The credential count now. A sign-in that awaited a password check
     * admits only while the count it read before the check is current.
     */
    credentials: () => credentials,

    /**
     * Check a typed password, one at a time, so a burst cannot outrun the
     * attempt limit or fill the memory. `admitted` runs just before the check.
     */
    async checkPassword(
      password: unknown,
      admitted: () => boolean,
    ): Promise<boolean | "busy"> {
      if (state.password === null || typeof password !== "string") return false;
      if (waitingChecks >= MAX_WAITING_CHECKS) return "busy";
      waitingChecks++;
      const check = checks.then(async () => {
        const stored = state.password;
        if (!admitted() || stored === null) return false;
        const right = await Bun.password.verify(
          password.normalize("NFC"),
          stored.hash,
        );
        // Changed or removed while it was checked: the answer is stale.
        return right && state.password === stored;
      });
      checks = check.catch(() => false);
      try {
        return await check;
      } finally {
        waitingChecks--;
      }
    },
  };
}

export type SignIns = ReturnType<typeof createSignIns>;
