import { afterEach, describe, expect, test } from "bun:test";
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { createCipheriv, createHash, randomBytes } from "node:crypto";
import { hostname, tmpdir } from "node:os";
import { join } from "node:path";
import { readSourceSecrets, writeSourceSecrets } from "../sources/secrets";
import type { KeyStore, KeyStoreProbe } from "./keychain";
import { loadOrCreateAuthToken, findAuthToken } from "../config/auth-token";
import {
  loadOrCreateSessionSecret,
  readWorldCliToken,
  revokeSessionSecret,
  worldCliToken,
} from "../config/session-secret";
import {
  openVault,
  unreadableVaultSignIn,
  type Vault,
  VaultUnavailableError,
  VaultUnreadableError,
  worldVault,
} from "./vault";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0))
    rmSync(dir, { recursive: true, force: true });
});

function folder(): string {
  const root = mkdtempSync(join(tmpdir(), "world-vault-"));
  dirs.push(root);
  return root;
}

/** An in-memory keychain whose lock and failures a test controls. */
function fakeKeyStore(state: KeyStoreProbe = "unlocked") {
  const items = new Map<string, string>();
  const store = {
    label: "the test keychain",
    state,
    failWrites: false,
    probe: () => store.state,
    read: (account: string) => items.get(account) ?? null,
    write(account: string, value: string) {
      if (store.failWrites) throw new Error("The system keychain failed");
      items.set(account, value);
    },
    remove: (account: string) => void items.delete(account),
    items,
  };
  return store satisfies KeyStore;
}

/** The same vault seen by a later World start: a new path, no cached key. */
function restart(root: string, withKeyFile: boolean): string {
  const next = folder();
  copyFileSync(join(root, "vault.json"), join(next, "vault.json"));
  if (withKeyFile)
    copyFileSync(join(root, "vault.key"), join(next, "vault.key"));
  return next;
}

const JIRA_VALUE = "synthetic-jira-token";
const TOKEN = "a".repeat(64);

describe("the encrypted file backend", () => {
  test("keeps secrets encrypted, owner-only, and reports only names", () => {
    const root = folder();
    const vault = worldVault(root, { keyStore: null, legacy: {} });
    expect(vault.status().secrets).toEqual([]);
    vault.set("jira.token", JIRA_VALUE);

    expect(vault.get("jira.token")).toBe(JIRA_VALUE);
    const file = readFileSync(join(root, "vault.json"), "utf8");
    expect(file).not.toContain(JIRA_VALUE);
    expect(JSON.parse(file)).toMatchObject({
      version: 4,
      key: { place: "file" },
    });
    if (process.platform !== "win32") {
      expect(statSync(join(root, "vault.json")).mode & 0o777).toBe(0o600);
      expect(statSync(join(root, "vault.key")).mode & 0o777).toBe(0o600);
    }
    const status = vault.status();
    expect(status).toMatchObject({
      backend: "file",
      label: "Encrypted file on this computer",
      state: "open",
    });
    expect(status.detail).toContain("anyone who can read your files");
    expect(status.secrets).toEqual([
      { name: "jira.token", label: "Jira API token", usedBy: "source:jira" },
    ]);
    expect(JSON.stringify(status)).not.toContain(JIRA_VALUE);

    vault.set("jira.token", undefined);
    expect(vault.get("jira.token")).toBeUndefined();
    expect(vault.status().secrets).toEqual([]);
  });

  test("opens again after a restart, and not without its key file", () => {
    const root = folder();
    worldVault(root, { keyStore: null, legacy: {} }).set(
      "jira.token",
      JIRA_VALUE,
    );

    const later = restart(root, true);
    expect(
      worldVault(later, { keyStore: null, legacy: {} }).get("jira.token"),
    ).toBe(JIRA_VALUE);

    const copied = restart(root, false);
    const alone = worldVault(copied, { keyStore: null, legacy: {} });
    expect(alone.get("jira.token")).toBeUndefined();
    expect(alone.state()).toBe("unreadable");
    expect(alone.status().detail).toContain("can't open its vault");
  });

  test("narrows a readable vault file back to owner-only", () => {
    if (process.platform === "win32") return;
    const root = folder();
    const vault = worldVault(root, { keyStore: null, legacy: {} });
    vault.set("jira.token", JIRA_VALUE);
    chmodSync(join(root, "vault.json"), 0o644);
    expect(vault.get("jira.token")).toBe(JIRA_VALUE);
    expect(statSync(join(root, "vault.json")).mode & 0o777).toBe(0o600);
  });

  test("keeps a damaged vault and refuses a symlinked one", () => {
    const root = folder();
    writeFileSync(join(root, "vault.json"), "{not json", { mode: 0o600 });
    const vault = worldVault(root, { keyStore: null, legacy: {} });
    expect(vault.state()).toBe("unreadable");
    expect(() => vault.set("jira.token", JIRA_VALUE)).toThrow(
      VaultUnreadableError,
    );
    expect(readFileSync(join(root, "vault.json"), "utf8")).toBe("{not json");

    const linked = folder();
    const target = join(linked, "elsewhere.json");
    writeFileSync(target, "{}");
    symlinkSync(target, join(linked, "vault.json"));
    const refused = worldVault(linked, { keyStore: null, legacy: {} });
    expect(refused.get("jira.token")).toBeUndefined();
    expect(() => refused.set("jira.token", JIRA_VALUE)).toThrow("symlink");
    expect(readFileSync(target, "utf8")).toBe("{}");
  });

  test("refuses writes once storage is closed", () => {
    const vault = openVault({
      path: join(folder(), "vault.json"),
      keyStore: null,
      writable: () => false,
    });
    expect(() => vault.set("jira.token", JIRA_VALUE)).toThrow(
      "World storage is closed",
    );
  });
});

describe("the keychain backend", () => {
  test("keeps the key in the keychain and nothing beside the vault", () => {
    const root = folder();
    const store = fakeKeyStore();
    const vault = worldVault(root, { keyStore: store, legacy: {} });
    vault.set("jira.token", JIRA_VALUE);

    expect(existsSync(join(root, "vault.key"))).toBe(false);
    expect([...store.items.keys()]).toEqual([
      expect.stringMatching(/^vault-[a-f0-9]{16}$/),
    ]);
    expect(vault.status()).toMatchObject({
      backend: "keychain",
      label: "System keychain",
      state: "open",
    });
    expect(
      worldVault(restart(root, false), { keyStore: store, legacy: {} }).get(
        "jira.token",
      ),
    ).toBe(JIRA_VALUE);
  });

  test("waits, never prompts, while the keychain is locked", () => {
    const root = folder();
    const store = fakeKeyStore();
    worldVault(root, { keyStore: store, legacy: {} }).set(
      "jira.token",
      JIRA_VALUE,
    );
    const later = restart(root, false);
    const before = readFileSync(join(later, "vault.json"), "utf8");
    store.state = "locked";
    const vault = worldVault(later, { keyStore: store, legacy: {} });

    expect(vault.get("jira.token")).toBeUndefined();
    expect(vault.state()).toBe("locked");
    expect(() => vault.set("jira.token", "other")).toThrow(
      VaultUnavailableError,
    );
    expect(readFileSync(join(later, "vault.json"), "utf8")).toBe(before);
    const status = vault.status();
    expect(status).toMatchObject({
      backend: "keychain",
      label: "System keychain",
      state: "locked",
    });
    expect(status.detail).toContain("locked or out of reach");

    store.state = "unlocked";
    expect(vault.get("jira.token")).toBe(JIRA_VALUE);
  });

  test("uses the encrypted file when no keychain is reachable", () => {
    for (const state of ["locked", "absent"] as const) {
      const root = folder();
      const store = fakeKeyStore(state);
      const vault = worldVault(root, { keyStore: store, legacy: {} });
      expect(vault.status().label).toBe("Encrypted file on this computer");
      vault.set("jira.token", JIRA_VALUE);
      expect(store.items.size).toBe(0);
      expect(existsSync(join(root, "vault.key"))).toBe(true);
      // The place is kept: an unlocked keychain later changes nothing.
      store.state = "unlocked";
      expect(vault.get("jira.token")).toBe(JIRA_VALUE);
      expect(vault.status().backend).toBe("file");
    }
  });

  test("falls back to the file when the keychain won't keep the key", () => {
    const root = folder();
    const store = fakeKeyStore();
    store.failWrites = true;
    const vault = worldVault(root, { keyStore: store, legacy: {} });
    vault.set("jira.token", JIRA_VALUE);
    expect(store.items.size).toBe(0);
    expect(vault.status().backend).toBe("file");
    expect(vault.get("jira.token")).toBe(JIRA_VALUE);
  });

  test("keeps the vault when its key left the keychain", () => {
    const root = folder();
    const store = fakeKeyStore();
    worldVault(root, { keyStore: store, legacy: {} }).set(
      "jira.token",
      JIRA_VALUE,
    );
    store.items.clear();
    const vault = worldVault(restart(root, false), {
      keyStore: store,
      legacy: {},
    });
    expect(vault.state()).toBe("unreadable");
    expect(vault.status().detail).toContain("missing from the system keychain");
    expect(() => vault.set("jira.token", "next-token")).toThrow(
      VaultUnreadableError,
    );
  });
});

/** One of each secret World keeps, as a filled vault holds them. */
const EVERY_SECRET = {
  "jira.token": JIRA_VALUE,
  "login.token": TOKEN,
  "session.secret": JSON.stringify({
    version: 1,
    secret: "c".repeat(64),
    credentialFingerprint: "d".repeat(64),
  }),
  "push.vapid": "synthetic-push-private-key",
} as const;
type SecretName = keyof typeof EVERY_SECRET;
const SECRET_NAMES = Object.keys(EVERY_SECRET) as SecretName[];

function fill(vault: Vault) {
  for (const name of SECRET_NAMES) vault.set(name, EVERY_SECRET[name]);
}

function expectEverySecret(vault: Vault) {
  expect(vault.state()).toBe("open");
  for (const name of SECRET_NAMES)
    expect(vault.get(name)).toBe(EVERY_SECRET[name]);
}

/**
 * A start against a vault World can't open: it needs a recovery key and a
 * session key, and every save is refused, yet the vault stays byte for byte.
 */
function expectKeptAsItIs(root: string, vault: Vault, reason: string) {
  const before = readFileSync(join(root, "vault.json"));
  expect(vault.state()).toBe("unreadable");
  for (const name of SECRET_NAMES) {
    expect(vault.get(name)).toBeUndefined();
    expect(() => vault.set(name, "a-new-value")).toThrow(VaultUnreadableError);
  }
  expect(vault.migrate()).toEqual([]);
  const status = vault.status();
  expect(status.state).toBe("unreadable");
  expect(status.detail).toContain(reason);
  expect(status.detail).toContain("herdr-world vault reset");
  expect(readFileSync(join(root, "vault.json"))).toEqual(before);
}

describe("a vault World can't open", () => {
  /** A filled file-key vault, seen by a later start in a new folder. */
  function filledFileVault() {
    const root = folder();
    fill(worldVault(root, { keyStore: null, legacy: {} }));
    return { first: root, later: restart(root, true) };
  }

  /** World's own startup: the recovery key and the session key. */
  function startWorld(root: string) {
    expect(() => loadOrCreateAuthToken(join(root, "auth-token"))).toThrow(
      VaultUnavailableError,
    );
    expect(
      loadOrCreateSessionSecret(
        ["synthetic-password"],
        join(root, "session-secret.json"),
      ),
    ).toMatch(/^[a-f0-9]{64}$/);
  }

  test("is kept when its key file is gone, and opens once it is back", () => {
    const { first, later } = filledFileVault();
    rmSync(join(later, "vault.key"));
    startWorld(later);
    expectKeptAsItIs(
      later,
      worldVault(later, { keyStore: null, legacy: {} }),
      "key file (vault.key) is missing",
    );
    expect(existsSync(join(later, "vault.key"))).toBe(false);

    copyFileSync(join(first, "vault.key"), join(later, "vault.key"));
    const back = restart(later, true);
    expectEverySecret(worldVault(back, { keyStore: null, legacy: {} }));
    expect(findAuthToken(join(back, "auth-token"))).toBe(TOKEN);
  });

  test("is kept with a different key, and opens with its own again", () => {
    const { first, later } = filledFileVault();
    writeFileSync(join(later, "vault.key"), `${"e".repeat(64)}\n`, {
      mode: 0o600,
    });
    startWorld(later);
    expectKeptAsItIs(
      later,
      worldVault(later, { keyStore: null, legacy: {} }),
      "holds a different key",
    );
    expect(readFileSync(join(later, "vault.key"), "utf8")).toBe(
      `${"e".repeat(64)}\n`,
    );

    copyFileSync(join(first, "vault.key"), join(later, "vault.key"));
    expectEverySecret(
      worldVault(restart(later, true), { keyStore: null, legacy: {} }),
    );
  });

  test("is kept when one byte is damaged, and opens once repaired", () => {
    const { later } = filledFileVault();
    const path = join(later, "vault.json");
    const sound = readFileSync(path, "utf8");
    const sealed = JSON.parse(sound) as { data: string };
    const at = sound.indexOf(sealed.data) + 4;
    const damaged = `${sound.slice(0, at)}${sound[at] === "A" ? "B" : "A"}${sound.slice(at + 1)}`;
    writeFileSync(path, damaged, { mode: 0o600 });
    startWorld(later);
    expectKeptAsItIs(
      later,
      worldVault(later, { keyStore: null, legacy: {} }),
      "its key does not open it",
    );

    writeFileSync(path, sound, { mode: 0o600 });
    expectEverySecret(
      worldVault(restart(later, true), { keyStore: null, legacy: {} }),
    );
  });

  test("is kept when its keychain item is gone, and opens once it is back", () => {
    const root = folder();
    const store = fakeKeyStore();
    fill(worldVault(root, { keyStore: store, legacy: {} }));
    const items = new Map(store.items);
    store.items.clear();
    // The sign-in keys' key file is there; only the keychain's key is gone.
    const later = restart(root, true);
    expectKeptAsItIs(
      later,
      worldVault(later, { keyStore: store, legacy: {} }),
      "missing from the system keychain",
    );
    expect(store.items.size).toBe(0);

    for (const [account, value] of items) store.items.set(account, value);
    expectEverySecret(
      worldVault(restart(later, true), { keyStore: store, legacy: {} }),
    );
  });

  test("is set aside only when asked, and World then starts a new one", () => {
    const { first, later } = filledFileVault();
    writeFileSync(join(later, "vault.key"), `${"e".repeat(64)}\n`, {
      mode: 0o600,
    });
    const sealed = readFileSync(join(later, "vault.json"));
    const vault = worldVault(later, { keyStore: null, legacy: {} });
    expect(vault.reset()).toEqual([
      "vault.unreadable-1.json",
      "vault.unreadable-1.key",
    ]);
    expect(existsSync(join(later, "vault.json"))).toBe(false);
    expect(readFileSync(join(later, "vault.unreadable-1.json"))).toEqual(
      sealed,
    );
    vault.set("jira.token", "a-new-token");
    expect(vault.get("jira.token")).toBe("a-new-token");
    expect(vault.status().state).toBe("open");
    // An open vault is never set aside.
    expect(vault.reset()).toBeNull();
    expect(vault.get("jira.token")).toBe("a-new-token");

    // The old vault opens again with its own key, under its own name.
    const kept = folder();
    copyFileSync(
      join(later, "vault.unreadable-1.json"),
      join(kept, "vault.json"),
    );
    copyFileSync(join(first, "vault.key"), join(kept, "vault.key"));
    expectEverySecret(worldVault(kept, { keyStore: null, legacy: {} }));
  });
});

/** A vault as version 3 wrote it: every secret sealed with a keychain key. */
function writeVersion3(root: string, store: ReturnType<typeof fakeKeyStore>) {
  const raw = randomBytes(32);
  const id = createHash("sha256")
    .update("herdr-world:vault-key-id\0")
    .update(raw)
    .digest("hex")
    .slice(0, 16);
  store.items.set(`vault-${id}`, raw.toString("hex"));
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", raw, nonce);
  cipher.setAAD(Buffer.from(`herdr-world:vault:v3\0keychain\0${id}`));
  const data = Buffer.concat([
    cipher.update(JSON.stringify({ secrets: EVERY_SECRET }), "utf8"),
    cipher.final(),
    cipher.getAuthTag(),
  ]);
  writeFileSync(
    join(root, "vault.json"),
    JSON.stringify({
      version: 3,
      key: { place: "keychain", id },
      nonce: nonce.toString("base64"),
      data: data.toString("base64"),
    }),
    { mode: 0o600 },
  );
}

describe("a keychain locked when World starts", () => {
  test("keeps sign-in, its CLI key and rotation working; the rest waits", () => {
    const root = folder();
    const store = fakeKeyStore();
    fill(worldVault(root, { keyStore: store, legacy: {} }));
    expect(existsSync(join(root, "vault.key"))).toBe(true);
    const later = restart(root, true);
    const keychainPart = () =>
      (({ nonce, data }) => ({ nonce, data }))(
        JSON.parse(readFileSync(join(later, "vault.json"), "utf8")),
      );
    const sealed = keychainPart();
    store.state = "locked";
    const vault = worldVault(later, { keyStore: store, legacy: {} });

    expect(vault.state()).toBe("locked");
    expect(vault.get("login.token")).toBe(TOKEN);
    expect(vault.get("session.secret")).toBe(EVERY_SECRET["session.secret"]);
    expect(findAuthToken(join(later, "auth-token"))).toBe(TOKEN);
    // The session key is the same one: browsers stay signed in, and the
    // CLI's token matches the service's.
    expect(
      loadOrCreateSessionSecret([TOKEN], join(later, "session-secret.json")),
    ).toMatch(/^[a-f0-9]{64}$/);
    expect(vault.get("jira.token")).toBeUndefined();
    expect(vault.get("push.vapid")).toBeUndefined();
    expect(() => vault.set("jira.token", "other")).toThrow(
      VaultUnavailableError,
    );
    const status = vault.status();
    expect(status.state).toBe("locked");
    expect(status.detail).toContain("Sign-in and the CLI keep working");
    expect(status.secrets.map((secret) => secret.name)).toEqual([
      "login.token",
      "session.secret",
    ]);

    // `herdr-world auth rotate` while locked: the keychain's part stays.
    const rotated = "b".repeat(64);
    vault.set("login.token", rotated);
    expect(vault.get("login.token")).toBe(rotated);
    expect(keychainPart()).toEqual(sealed);
    // `herdr-world auth revoke-sessions` while locked: its key is in the key
    // file's part, so it goes for good.
    expect(revokeSessionSecret(join(later, "session-secret.json"))).toBe(true);
    expect(vault.get("session.secret")).toBeUndefined();
    expect(keychainPart()).toEqual(sealed);

    store.state = "unlocked";
    const unlocked = worldVault(restart(later, true), {
      keyStore: store,
      legacy: {},
    });
    expect(unlocked.state()).toBe("open");
    expect(unlocked.get("login.token")).toBe(rotated);
    expect(unlocked.get("jira.token")).toBe(JIRA_VALUE);
    expect(unlocked.get("push.vapid")).toBe(EVERY_SECRET["push.vapid"]);
  });

  test("a version 3 keychain vault moves its sign-in keys out once open", () => {
    const root = folder();
    const store = fakeKeyStore();
    writeVersion3(root, store);

    expectEverySecret(worldVault(root, { keyStore: store, legacy: {} }));
    expect(worldVault(root, { keyStore: store, legacy: {} }).migrate()).toEqual(
      [],
    );
    expect(
      JSON.parse(readFileSync(join(root, "vault.json"), "utf8")),
    ).toMatchObject({
      version: 4,
      service: { id: expect.stringMatching(/^[a-f0-9]{16}$/) },
    });

    store.state = "locked";
    const locked = worldVault(restart(root, true), {
      keyStore: store,
      legacy: {},
    });
    expect(locked.get("login.token")).toBe(TOKEN);
    expect(locked.get("jira.token")).toBeUndefined();
    store.state = "unlocked";
    expectEverySecret(
      worldVault(restart(root, true), { keyStore: store, legacy: {} }),
    );
  });

  test("a version 3 keychain vault opened while locked keeps its session key", () => {
    const root = folder();
    const store = fakeKeyStore();
    writeVersion3(root, store);
    const before = readFileSync(join(root, "vault.json"), "utf8");
    store.state = "locked";
    const locked = worldVault(root, { keyStore: store, legacy: {} });
    expect(locked.state()).toBe("locked");
    expect(locked.get("session.secret")).toBeUndefined();
    // Its sign-in keys are in the keychain's part: a stand-in stays in
    // memory and is never written where it would shadow them.
    expect(() => locked.set("session.secret", "x".repeat(64))).toThrow(
      VaultUnavailableError,
    );
    const standIn = loadOrCreateSessionSecret(
      ["stand-in"],
      join(root, "session-secret.json"),
    );
    expect(standIn).toMatch(/^[a-f0-9]{64}$/);
    expect(readFileSync(join(root, "vault.json"), "utf8")).toBe(before);
    // This computer's CLI signs with the running World's stand-in.
    expect(readWorldCliToken(join(root, "session-secret.json"))).toBe(
      worldCliToken(standIn),
    );
    expect(locked.status().detail).toContain(
      "the CLI work meanwhile; devices signed in earlier come back once it is unlocked and World restarts",
    );
    expect(locked.status().detail).toContain("Web Push once World restarts");
    // Signing every browser out can't reach the keychain's session key, which
    // would bring them back once it is unlocked: refused, nothing changed.
    expect(() =>
      revokeSessionSecret(join(root, "session-secret.json")),
    ).toThrow(VaultUnavailableError);
    expect(existsSync(join(root, "session-standin.json"))).toBe(true);
    expect(readFileSync(join(root, "vault.json"), "utf8")).toBe(before);

    store.state = "unlocked";
    const open = worldVault(restart(root, false), {
      keyStore: store,
      legacy: {},
    });
    open.migrate();
    expectEverySecret(open);
  });
});

describe("the vault's lock", () => {
  test("is taken over at once when the process that held it died", async () => {
    const root = folder();
    const child = Bun.spawn([process.execPath, "-e", ""]);
    await child.exited;
    mkdirSync(join(root, "vault.json.lock"));
    writeFileSync(
      join(root, "vault.json.lock", "owner"),
      `${hostname()} ${child.pid}\n`,
    );
    const vault = worldVault(root, { keyStore: null, legacy: {} });
    vault.set("jira.token", JIRA_VALUE);
    expect(vault.get("jira.token")).toBe(JIRA_VALUE);
    expect(existsSync(join(root, "vault.json.lock"))).toBe(false);
  });

  test("is taken over once stale, though it holds its owner's record", () => {
    const root = folder();
    const lock = join(root, "vault.json.lock");
    mkdirSync(lock);
    // Another computer's process, so only its age frees it.
    writeFileSync(join(lock, "owner"), "elsewhere.invalid 1\n");
    utimesSync(lock, 1_000, 1_000);
    const vault = worldVault(root, { keyStore: null, legacy: {} });
    vault.set("jira.token", JIRA_VALUE);
    vault.set("login.token", TOKEN);
    expect(vault.get("jira.token")).toBe(JIRA_VALUE);
    expect(vault.get("login.token")).toBe(TOKEN);
    expect(existsSync(lock)).toBe(false);
  });

  test("is taken over at once when it holds no owner record", () => {
    const root = folder();
    const lock = join(root, "vault.json.lock");
    // A process that died before an older build wrote its record, or a
    // lock made by hand: World always renames a lock in with its record.
    // Seconds old, so it is not one being released as World looks.
    mkdirSync(lock);
    utimesSync(lock, 1_000, 1_000);
    const vault = worldVault(root, { keyStore: null, legacy: {} });
    vault.set("jira.token", JIRA_VALUE);
    expect(vault.get("jira.token")).toBe(JIRA_VALUE);
    expect(existsSync(lock)).toBe(false);
  });

  test("keeps every save when many processes take a dead process's lock over at once", async () => {
    const root = folder();
    const path = join(root, "vault.json");
    const lock = `${path}.lock`;
    const writers = 8;
    const rounds = 5;
    const dead = Bun.spawn([process.execPath, "-e", ""]);
    await dead.exited;
    // Each writer keeps its own instance's Jira token, one save per round.
    const script = `
      import { openVault } from ${JSON.stringify(join(import.meta.dir, "vault.ts"))};
      const [path, instance] = process.argv.slice(1);
      const vault = openVault({ path, keyStore: null, instance });
      console.log("ready");
      let round = 0;
      for await (const line of console) {
        if (line.trim() !== "go") break;
        round++;
        vault.set("jira.token", instance + "-" + round);
        console.log("saved " + round);
      }
    `;
    const children = Array.from({ length: writers }, (_, index) =>
      Bun.spawn([process.execPath, "-e", script, path, `writer${index}`], {
        stdin: "pipe",
        stdout: "pipe",
        stderr: "pipe",
      }),
    );
    const readers = children.map((child) => {
      const reader = child.stdout
        .pipeThrough(new TextDecoderStream())
        .getReader();
      let buffered = "";
      return async () => {
        while (!buffered.includes("\n")) {
          const { value, done } = await reader.read();
          if (done) return buffered;
          buffered += value;
        }
        const end = buffered.indexOf("\n");
        const line = buffered.slice(0, end);
        buffered = buffered.slice(end + 1);
        return line.trim();
      };
    });
    openVault({ path, keyStore: null }).set("login.token", TOKEN);
    for (const next of readers) expect(await next()).toBe("ready");
    for (let round = 1; round <= rounds; round++) {
      // A lock left by a process that died, which every writer finds.
      mkdirSync(lock);
      writeFileSync(join(lock, "owner"), `${hostname()} ${dead.pid}\n`);
      for (const child of children) child.stdin.write("go\n");
      await Promise.all(children.map((child) => child.stdin.flush()));
      for (const next of readers) expect(await next()).toBe(`saved ${round}`);
      for (let index = 0; index < writers; index++)
        expect(
          openVault({ path, keyStore: null, instance: `writer${index}` }).get(
            "jira.token",
          ),
        ).toBe(`writer${index}-${round}`);
      expect(existsSync(lock)).toBeFalse();
    }
    for (const child of children) await child.stdin.end();
    for (const child of children) {
      expect(await new Response(child.stderr).text()).toBe("");
      expect(await child.exited).toBe(0);
    }
    expect(openVault({ path, keyStore: null }).get("login.token")).toBe(TOKEN);
  });
});

function writeLegacy(root: string) {
  writeFileSync(
    join(root, "source-secrets.json"),
    JSON.stringify({ version: 2, secrets: { "jira.token": JIRA_VALUE } }),
    { mode: 0o600 },
  );
  writeFileSync(join(root, "auth-token"), `${TOKEN}\n`, { mode: 0o600 });
}

describe("moving older files in", () => {
  test("moves every older secret once, without loss", () => {
    const root = folder();
    writeLegacy(root);
    const vault = worldVault(root, { keyStore: fakeKeyStore() });
    expect(vault.get("jira.token")).toBe(JIRA_VALUE);

    expect(vault.migrate()).toEqual(["jira.token", "login.token"]);
    expect(existsSync(join(root, "source-secrets.json"))).toBe(false);
    expect(existsSync(join(root, "auth-token"))).toBe(false);
    expect(vault.get("jira.token")).toBe(JIRA_VALUE);
    expect(vault.get("login.token")).toBe(TOKEN);
    expect(vault.migrate()).toEqual([]);
    const status = vault.status();
    expect(status.moved).toEqual(["Jira API token", "Sign-in recovery key"]);
    expect(status.secrets.map((secret) => secret.name)).toEqual([
      "jira.token",
      "login.token",
    ]);
    expect(JSON.stringify(status)).not.toContain(JIRA_VALUE);
    expect(JSON.stringify(status)).not.toContain(TOKEN);
  });

  test("says which older file it couldn't read, and leaves it in place", () => {
    for (const damage of ["damaged", "symlinked"] as const) {
      const root = folder();
      const path = join(root, "source-secrets.json");
      if (damage === "damaged")
        writeFileSync(path, "{not json", { mode: 0o600 });
      else {
        writeFileSync(join(root, "elsewhere.json"), "{}", { mode: 0o600 });
        symlinkSync(join(root, "elsewhere.json"), path);
      }
      const vault = worldVault(root, { keyStore: null });
      expect(vault.migrate()).toEqual([]);
      expect(existsSync(path)).toBe(true);
      expect(vault.status().notMoved).toEqual(["Jira API token"]);
      expect(vault.get("jira.token")).toBeUndefined();
      // A token entered again is used; a damaged plain file is replaced,
      // a symlink World never follows or removes stays named.
      vault.set("jira.token", JIRA_VALUE);
      expect(vault.get("jira.token")).toBe(JIRA_VALUE);
      expect(existsSync(path)).toBe(damage === "symlinked");
      vault.migrate();
      expect(vault.status().notMoved).toEqual(
        damage === "symlinked" ? ["Jira API token"] : undefined,
      );
    }
  });

  test("reads the first source-secrets format too", () => {
    const root = folder();
    writeFileSync(
      join(root, "source-secrets.json"),
      JSON.stringify({ version: 1, jira_token: "legacy-token" }),
      { mode: 0o600 },
    );
    const path = join(root, "source-secrets.json");
    expect(readSourceSecrets(path)).toEqual({ jiraToken: "legacy-token" });
    writeSourceSecrets({ jiraToken: "next-token" }, path);
    expect(existsSync(path)).toBe(false);
    expect(readSourceSecrets(path)).toEqual({ jiraToken: "next-token" });
  });

  test("keeps the older files while the keychain is locked", () => {
    const root = folder();
    const store = fakeKeyStore();
    worldVault(root, { keyStore: store, legacy: {} }).set("jira.token", "x");
    const later = restart(root, false);
    writeLegacy(later);
    store.state = "locked";
    const vault = worldVault(later, { keyStore: store });

    // The recovery key is sealed with the key file, so it moves at once.
    expect(vault.migrate()).toEqual(["login.token"]);
    expect(existsSync(join(later, "source-secrets.json"))).toBe(true);
    expect(existsSync(join(later, "auth-token"))).toBe(false);
    expect(vault.get("jira.token")).toBe(JIRA_VALUE);
    expect(vault.get("login.token")).toBe(TOKEN);
    expect(vault.status().secrets.map((secret) => secret.name)).toEqual([
      "jira.token",
      "login.token",
    ]);

    store.state = "unlocked";
    expect(vault.migrate()).toEqual(["jira.token"]);
    expect(vault.get("jira.token")).toBe(JIRA_VALUE);
    expect(vault.get("login.token")).toBe(TOKEN);
  });

  test("an older file written later by an older release wins", () => {
    const root = folder();
    const vault = worldVault(root, { keyStore: null });
    vault.set("jira.token", "vault-token");
    writeFileSync(
      join(root, "source-secrets.json"),
      JSON.stringify({ version: 2, secrets: { "jira.token": JIRA_VALUE } }),
      { mode: 0o600 },
    );
    expect(vault.get("jira.token")).toBe(JIRA_VALUE);
    vault.migrate();
    expect(vault.get("jira.token")).toBe(JIRA_VALUE);
  });

  test("keeps every update when World processes write at once", async () => {
    const root = folder();
    const path = join(root, "vault.json");
    // Four processes (the service saving Jira, the CLI rotating sign-in, …)
    // each rewrite their own secret many times, all starting together.
    const names = [
      "jira.token",
      "login.token",
      "session.secret",
      "push.vapid",
    ] as const;
    const rounds = 25;
    const script = `
      import { openVault } from ${JSON.stringify(join(import.meta.dir, "vault.ts"))};
      const [path, name, rounds] = process.argv.slice(1);
      const vault = openVault({ path, keyStore: null });
      console.log("ready");
      for await (const _ of console) break;
      for (let round = 1; round <= Number(rounds); round++)
        vault.set(name, name + "-" + round);
      console.log("done");
    `;
    const children = names.map((name) =>
      Bun.spawn([process.execPath, "-e", script, path, name, String(rounds)], {
        stdin: "pipe",
        stdout: "pipe",
        stderr: "pipe",
      }),
    );
    const lines = children.map((child) =>
      child.stdout.pipeThrough(new TextDecoderStream()).getReader(),
    );
    // One vault file and key exist before the race, as on a running World.
    openVault({ path, keyStore: null }).set("login.token", TOKEN);
    for (const reader of lines)
      expect((await reader.read()).value?.trim()).toBe("ready");
    for (const child of children) {
      child.stdin.write("go\n");
      await child.stdin.end();
    }
    for (const [index, child] of children.entries()) {
      expect(await new Response(child.stderr).text()).toBe("");
      expect(await child.exited).toBe(0);
      let rest = "";
      for (;;) {
        const { value, done } = await lines[index].read();
        if (done) break;
        rest += value;
      }
      expect(rest.trim()).toBe("done");
    }
    const vault = openVault({ path, keyStore: null });
    for (const name of names) expect(vault.get(name)).toBe(`${name}-${rounds}`);
    expect(existsSync(`${path}.lock`)).toBeFalse();
  });

  test("keeps each instance's Jira token apart", () => {
    const root = folder();
    const first = join(root, `source-secrets-${"1".repeat(64)}.json`);
    const second = join(root, `source-secrets-${"2".repeat(64)}.json`);
    writeFileSync(first, JSON.stringify({ jira_token: "first-token" }), {
      mode: 0o600,
    });
    const own = worldVault(root, { sourceSecrets: first, keyStore: null });
    const other = worldVault(root, { sourceSecrets: second, keyStore: null });
    expect(own.migrate()).toEqual(["jira.token"]);
    other.set("jira.token", "second-token");
    own.set("login.token", TOKEN);

    expect(own.get("jira.token")).toBe("first-token");
    expect(other.get("jira.token")).toBe("second-token");
    expect(other.get("login.token")).toBe(TOKEN);
    expect(worldVault(root, { keyStore: null }).get("jira.token")).toBe(
      undefined,
    );
    expect(other.status().secrets.map((secret) => secret.name)).toEqual([
      "jira.token",
      "login.token",
    ]);
  });
});

test("while World can't open its vault, the start log names only what signs in", () => {
  // The stand-in session key keeps the CLI, `open`, `pair` and codes
  // working; earlier devices and the recovery key wait for the vault's key.
  for (const hasPassword of [true, false]) {
    const said = unreadableVaultSignIn(hasPassword);
    expect(said).toContain("`herdr-world open`, `herdr-world pair`");
    expect(said).toContain("sign-in codes");
    expect(said).toContain("this computer's CLI keeps working");
    expect(said).toContain(
      "devices signed in earlier and the recovery key work again once it opens",
    );
  }
  expect(unreadableVaultSignIn(true)).toContain("your own password");
  expect(unreadableVaultSignIn(false)).not.toContain("password");
});
