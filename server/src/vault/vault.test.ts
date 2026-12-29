import { afterEach, describe, expect, test } from "bun:test";
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readSourceSecrets, writeSourceSecrets } from "../sources/secrets";
import type { KeyStore, KeyStoreProbe } from "./keychain";
import { openVault, VaultUnavailableError, worldVault } from "./vault";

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
      version: 3,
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

  test("starts anew over a damaged vault and refuses a symlinked one", () => {
    const root = folder();
    writeFileSync(join(root, "vault.json"), "{not json", { mode: 0o600 });
    const vault = worldVault(root, { keyStore: null, legacy: {} });
    expect(vault.state()).toBe("unreadable");
    vault.set("jira.token", JIRA_VALUE);
    expect(vault.get("jira.token")).toBe(JIRA_VALUE);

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

  test("starts anew when its key left the keychain", () => {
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
    vault.set("jira.token", "next-token");
    expect(vault.get("jira.token")).toBe("next-token");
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

    expect(vault.migrate()).toEqual([]);
    expect(existsSync(join(later, "source-secrets.json"))).toBe(true);
    expect(existsSync(join(later, "auth-token"))).toBe(true);
    expect(vault.get("jira.token")).toBe(JIRA_VALUE);
    expect(vault.status().secrets.map((secret) => secret.name)).toEqual([
      "jira.token",
      "login.token",
    ]);

    store.state = "unlocked";
    expect(vault.migrate()).toEqual(["jira.token", "login.token"]);
    expect(vault.get("jira.token")).toBe(JIRA_VALUE);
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
