import { afterEach, describe, expect, test } from "bun:test";
import { createHmac, randomBytes } from "node:crypto";
import {
  chmodSync,
  existsSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  statSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { openVault, VaultUnavailableError } from "../vault/vault";
import { dataRoot } from "./data-paths";
import {
  loadOrCreateSessionSecret,
  readWorldCliToken,
  revokeSessionSecret,
  sessionSecretPath,
  worldCliToken,
} from "./session-secret";

const tempDirs: string[] = [];
const password = "correct horse battery staple";
const pin = "987654";

function tempHome(): string {
  const path = mkdtempSync(join(tmpdir(), "herdr-world-session-secret-"));
  tempDirs.push(path);
  return path;
}

function sessionPath(home = tempHome()): string {
  return join(home, "data", "session-secret.json");
}

/** The data folder's vault, as World opens it with the keychain off. */
const vaultOf = (path: string) =>
  openVault({ path: join(dirname(path), "vault.json"), keyStore: null });

function storedState(path: string): {
  version: number;
  secret: string;
  credentialFingerprint: string;
} {
  return JSON.parse(vaultOf(path).get("session.secret") ?? "null");
}

/** What the data folder holds once World keeps the key in its vault. */
const VAULT_FILES = ["vault.json", "vault.key"];
const files = (path: string) => readdirSync(dirname(path)).sort();

const fingerprint = (secret: string, credentials: string[]) =>
  createHmac("sha256", Buffer.from(secret, "hex"))
    .update("herdr-world:session-credentials:v1\0")
    .update(JSON.stringify([...new Set(credentials)].sort()))
    .digest("hex");

/** An older release's plain session-secret.json; returns its file text. */
function writeLegacy(path: string, credentials = [password]): string {
  const secret = randomBytes(32).toString("hex");
  const contents = `${JSON.stringify({
    version: 1,
    secret,
    credentialFingerprint: fingerprint(secret, credentials),
  })}\n`;
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  writeFileSync(path, contents, { mode: 0o600 });
  return contents;
}

/** The data folder's vault copied to a new folder beside another key file. */
function withWrongKey(path: string): string {
  const next = sessionPath();
  mkdirSync(dirname(next), { recursive: true, mode: 0o700 });
  writeFileSync(
    join(dirname(next), "vault.json"),
    readFileSync(join(dirname(path), "vault.json")),
    { mode: 0o600 },
  );
  writeFileSync(join(dirname(next), "vault.key"), `${"c".repeat(64)}\n`, {
    mode: 0o600,
  });
  return next;
}

const childScript = `
  import { loadOrCreateSessionSecret } from ${JSON.stringify(join(import.meta.dir, "session-secret.ts"))};
  console.log(loadOrCreateSessionSecret(JSON.parse(process.argv[2]), process.argv[1]));
`;

async function concurrentSecrets(
  path: string,
  credentials: readonly string[],
): Promise<string[]> {
  const gate = join(tempHome(), "start");
  const script = `
    import { existsSync, writeFileSync } from "node:fs";
    import { loadOrCreateSessionSecret } from ${JSON.stringify(join(import.meta.dir, "session-secret.ts"))};
    writeFileSync(process.argv[3] + "." + process.argv[4], "ready");
    while (!existsSync(process.argv[3])) Bun.sleepSync(5);
    console.log(loadOrCreateSessionSecret(JSON.parse(process.argv[2]), process.argv[1]));
  `;
  const children = Array.from({ length: 8 }, (_, index) =>
    Bun.spawn(
      [
        process.execPath,
        "-e",
        script,
        path,
        JSON.stringify(credentials),
        gate,
        String(index),
      ],
      { stdout: "pipe", stderr: "pipe" },
    ),
  );
  try {
    const deadline = performance.now() + 5_000;
    while (!children.every((_, index) => existsSync(`${gate}.${index}`))) {
      if (performance.now() >= deadline) {
        throw new Error("Session secret subprocesses did not become ready");
      }
      await new Promise<void>((resolve) => setImmediate(resolve));
    }
    writeFileSync(gate, "start");
    return await Promise.all(
      children.map(async (child) => {
        const [stdout, stderr, exitCode] = await Promise.all([
          new Response(child.stdout).text(),
          new Response(child.stderr).text(),
          child.exited,
        ]);
        expect(stderr).toBe("");
        expect(exitCode).toBe(0);
        const value = stdout.trim();
        expect(value).toMatch(/^[a-f0-9]{64}$/);
        return value;
      }),
    );
  } finally {
    for (const child of children) child.kill();
    await Promise.all(children.map((child) => child.exited));
  }
}

afterEach(() => {
  for (const path of tempDirs.splice(0)) {
    rmSync(path, { recursive: true, force: true });
  }
});

describe("session signing secret", () => {
  test("persists private independent random signing material", () => {
    const path = sessionPath();
    const secret = loadOrCreateSessionSecret([password, pin], path);
    const state = storedState(path);

    expect(secret).toMatch(/^[a-f0-9]{64}$/);
    expect(loadOrCreateSessionSecret([password, pin], path)).toBe(secret);
    expect(loadOrCreateSessionSecret([password, pin], sessionPath())).not.toBe(
      secret,
    );
    expect(secret).not.toBe(password);
    expect(secret).not.toBe(pin);
    expect(state).toEqual({
      version: 1,
      secret,
      credentialFingerprint: fingerprint(secret, [pin, password]),
    });
    // Sealed in the vault: neither the key nor a credential is in plain text.
    const sealed = readFileSync(join(dirname(path), "vault.json"), "utf8");
    expect(sealed).not.toContain(password);
    expect(sealed).not.toContain(secret);
    expect(files(path)).toEqual(VAULT_FILES);
    if (process.platform !== "win32") {
      expect(statSync(join(dirname(path), "vault.json")).mode & 0o777).toBe(
        0o600,
      );
      expect(statSync(dirname(path)).mode & 0o777).toBe(0o700);
    }
  });

  test("uses the default data root and survives a separate process restart", async () => {
    const home = tempHome();
    const appData = join(home, "AppData", "Roaming");
    const path = join(
      dataRoot(home, process.platform, appData, {}),
      "session-secret.json",
    );
    const script = `
      import { loadOrCreateSessionSecret } from ${JSON.stringify(join(import.meta.dir, "session-secret.ts"))};
      console.log(loadOrCreateSessionSecret([${JSON.stringify(password)}]));
    `;
    const values: string[] = [];
    for (let index = 0; index < 2; index++) {
      const child = Bun.spawn([process.execPath, "-e", script], {
        env: {
          ...process.env,
          HOME: home,
          USERPROFILE: home,
          APPDATA: appData,
          HERDR_WORLD_DATA_DIR: undefined,
          HERDR_WORLD_SETTINGS_PATH: undefined,
          HERDR_GUI_SETTINGS_PATH: undefined,
        },
        stdout: "pipe",
        stderr: "pipe",
      });
      values.push((await new Response(child.stdout).text()).trim());
      expect(await new Response(child.stderr).text()).toBe("");
      expect(await child.exited).toBe(0);
    }
    expect(values[0]).toMatch(/^[a-f0-9]{64}$/);
    expect(values[1]).toBe(values[0]);
    expect(storedState(path).secret).toBe(values[0]);
  });

  test("keeps one signing state per data folder, whatever the settings path", () => {
    const home = tempHome();
    const appData = join(home, "AppData", "Roaming");
    const root = dataRoot(home, process.platform, appData, {});
    const own = join(realpathSync(home), "own-data");
    const load = (settingsPath?: string, dataDir?: string) => {
      const child = Bun.spawnSync(
        [
          process.execPath,
          "-e",
          `import { loadOrCreateSessionSecret } from ${JSON.stringify(join(import.meta.dir, "session-secret.ts"))}; console.log(loadOrCreateSessionSecret([${JSON.stringify(password)}]));`,
        ],
        {
          cwd: home,
          env: {
            ...process.env,
            HOME: home,
            USERPROFILE: home,
            APPDATA: appData,
            HERDR_WORLD_SETTINGS_PATH: settingsPath,
            HERDR_WORLD_DATA_DIR: dataDir,
          },
        },
      );
      expect(child.stderr.toString()).toBe("");
      expect(child.exitCode).toBe(0);
      return child.stdout.toString().trim();
    };
    const shared = load();
    expect(load(join(home, "a.json"))).toBe(shared);
    expect(load(join(home, "b.json"))).toBe(shared);
    const separate = load(undefined, own);
    expect(separate).not.toBe(shared);
    expect(storedState(join(root, "session-secret.json")).secret).toBe(shared);
    expect(storedState(join(own, "session-secret.json")).secret).toBe(separate);
    expect(readdirSync(root).sort()).toEqual(VAULT_FILES);
  });

  test("fingerprints the credential set without mutating the caller", () => {
    const path = sessionPath();
    const credentials = Object.freeze([password, pin]);
    const secret = loadOrCreateSessionSecret(credentials, path);
    expect(loadOrCreateSessionSecret([pin, password, pin], path)).toBe(secret);
    expect(credentials).toEqual([password, pin]);
  });

  test("rotates on changes, additions, removal and reversion without reviving old keys", () => {
    const path = sessionPath();
    const sets = [
      [password],
      [password, pin],
      [password, "1234"],
      [password],
      [password + " changed"],
      [password],
      [],
      [password],
    ];
    const secrets = sets.map((credentials) => {
      const secret = loadOrCreateSessionSecret(credentials, path);
      expect(loadOrCreateSessionSecret(credentials, path)).toBe(secret);
      expect(storedState(path).secret).toBe(secret);
      return secret;
    });
    expect(new Set(secrets).size).toBe(sets.length);
    expect(files(path)).toEqual(VAULT_FILES);
  });

  test("does not confuse concatenated or escaped credentials", () => {
    const path = sessionPath();
    const sets = [["ab", "c"], ["a", "bc"], ["a\0b"], ["a", "b"], ["a ", "b"]];
    expect(
      new Set(sets.map((value) => loadOrCreateSessionSecret(value, path))).size,
    ).toBe(sets.length);
  });

  test("moves an older plain file into the vault and keeps its signing key", () => {
    const path = sessionPath();
    const legacy = JSON.parse(writeLegacy(path));
    if (process.platform !== "win32") chmodSync(path, 0o644);
    // Every browser stays signed in: the same key, now in the vault.
    expect(loadOrCreateSessionSecret([password], path)).toBe(legacy.secret);
    expect(existsSync(path)).toBeFalse();
    expect(storedState(path)).toEqual(legacy);
    expect(files(path)).toEqual(VAULT_FILES);
    expect(loadOrCreateSessionSecret([password], path)).toBe(legacy.secret);
    // A rotation afterwards replaces it in the vault, never in a file.
    expect(loadOrCreateSessionSecret([password, pin], path)).not.toBe(
      legacy.secret,
    );
    expect(files(path)).toEqual(VAULT_FILES);
  });

  test("an older file still there wins over the vault until it is moved", () => {
    const path = sessionPath();
    const kept = loadOrCreateSessionSecret([password], path);
    const legacy = JSON.parse(writeLegacy(path));
    expect(loadOrCreateSessionSecret([password], path)).toBe(legacy.secret);
    expect(legacy.secret).not.toBe(kept);
    expect(storedState(path).secret).toBe(legacy.secret);
    expect(existsSync(path)).toBeFalse();
  });

  test("the CLI reads an older plain file where it is; only a listener's start moves it", () => {
    // A World of an older release still runs on this folder and signs with
    // the file's key; its own CLI reads the file too.
    const path = sessionPath();
    const contents = writeLegacy(path);
    const legacy = JSON.parse(contents);
    if (process.platform !== "win32") chmodSync(path, 0o640);
    const before = statSync(path);
    expect(readWorldCliToken(path)).toBe(worldCliToken(legacy.secret));
    expect(readWorldCliToken(path)).toBe(worldCliToken(legacy.secret));
    expect(readFileSync(path, "utf8")).toBe(contents);
    expect(statSync(path).mode).toBe(before.mode);
    expect(statSync(path).ctimeMs).toBe(before.ctimeMs);
    expect(files(path)).toEqual(["session-secret.json"]);

    // This release's World starts on the folder: the same key, in the vault.
    expect(loadOrCreateSessionSecret([password], path)).toBe(legacy.secret);
    expect(files(path)).toEqual(VAULT_FILES);
    expect(readWorldCliToken(path)).toBe(worldCliToken(legacy.secret));
  });

  test("keeps a stand-in for the CLI while World can't open its vault; the vault's key wins again", () => {
    const first = sessionPath();
    const original = loadOrCreateSessionSecret([password], first);
    const key = readFileSync(join(dirname(first), "vault.key"), "utf8");
    const path = withWrongKey(first);
    const vault = readFileSync(join(dirname(path), "vault.json"), "utf8");
    // The running World and this computer's CLI sign with the same key, on
    // every start until the vault opens.
    const standIn = loadOrCreateSessionSecret([password], path);
    expect(standIn).not.toBe(original);
    expect(readWorldCliToken(path)).toBe(worldCliToken(standIn));
    expect(loadOrCreateSessionSecret([password], path)).toBe(standIn);
    const standInFile = join(dirname(path), "session-standin.json");
    if (process.platform !== "win32")
      expect(statSync(standInFile).mode & 0o777).toBe(0o600);
    expect(readFileSync(join(dirname(path), "vault.json"), "utf8")).toBe(vault);
    // Its key is back, but World still signs with the stand-in until it
    // restarts: so does the CLI.
    writeFileSync(join(dirname(path), "vault.key"), key);
    expect(readWorldCliToken(path)).toBe(worldCliToken(standIn));
    // On restart the vault's signing key wins, and the stand-in goes.
    expect(loadOrCreateSessionSecret([password], path)).toBe(original);
    expect(existsSync(standInFile)).toBeFalse();
    expect(readWorldCliToken(path)).toBe(worldCliToken(original));
  });

  test("a new vault after a reset takes the stand-in in; revoking refuses while the vault can't open", () => {
    const first = sessionPath();
    const original = loadOrCreateSessionSecret([password], first);
    const key = readFileSync(join(dirname(first), "vault.key"), "utf8");
    const path = withWrongKey(first);
    const standIn = loadOrCreateSessionSecret([password], path);
    const standInFile = join(dirname(path), "session-standin.json");
    expect(vaultOf(path).reset()).not.toBeNull();
    expect(loadOrCreateSessionSecret([password], path)).toBe(standIn);
    expect(storedState(path).secret).toBe(standIn);
    expect(existsSync(standInFile)).toBeFalse();

    const other = withWrongKey(first);
    loadOrCreateSessionSecret([password], other);
    const otherStandIn = loadOrCreateSessionSecret([password], other);
    const vault = readFileSync(join(dirname(other), "vault.json"), "utf8");
    // The vault's own key would come back with its key, and every browser
    // signed in before with it: refuse, and change nothing.
    expect(() => revokeSessionSecret(other)).toThrow(VaultUnavailableError);
    expect(existsSync(join(dirname(other), "session-standin.json"))).toBeTrue();
    expect(readFileSync(join(dirname(other), "vault.json"), "utf8")).toBe(
      vault,
    );
    expect(readWorldCliToken(other)).toBe(worldCliToken(otherStandIn));
    // With the key back, revoking removes the vault's key and the stand-in.
    writeFileSync(join(dirname(other), "vault.key"), key);
    expect(revokeSessionSecret(other)).toBe(true);
    expect(
      existsSync(join(dirname(other), "session-standin.json")),
    ).toBeFalse();
    expect(readWorldCliToken(other)).toBeNull();
    expect(loadOrCreateSessionSecret([password], other)).not.toBe(original);
  });

  test("rejects malformed state in the vault without replacing it", () => {
    const path = sessionPath();
    loadOrCreateSessionSecret([password], path);
    const state = storedState(path);
    for (const value of [
      "{broken",
      "null",
      JSON.stringify({ ...state, version: 2 }),
      JSON.stringify({ ...state, unexpected: true }),
    ]) {
      vaultOf(path).set("session.secret", value);
      expect(() => loadOrCreateSessionSecret(["changed"], path)).toThrow(
        "Invalid session signing state in World's vault",
      );
      expect(vaultOf(path).get("session.secret")).toBe(value);
    }
  });

  test("rejects malformed or unsupported older files without replacing them", () => {
    const path = sessionPath();
    const state = JSON.parse(writeLegacy(path));
    rmSync(path);
    const invalid = [
      "",
      "{broken",
      "null",
      "[]",
      JSON.stringify({ ...state, version: 2 }),
      JSON.stringify({ ...state, secret: password }),
      JSON.stringify({ ...state, secret: "a".repeat(63) }),
      JSON.stringify({ ...state, secret: "G".repeat(64) }),
      JSON.stringify({ ...state, credentialFingerprint: "not-a-fingerprint" }),
      JSON.stringify({ version: 1, secret: state.secret }),
      JSON.stringify({ ...state, unexpected: true }),
      " ".repeat(4097) + JSON.stringify(state),
    ];
    for (const contents of invalid) {
      writeFileSync(path, contents);
      expect(() => loadOrCreateSessionSecret([password], path)).toThrow(
        "Invalid session signing state",
      );
      expect(() => loadOrCreateSessionSecret(["changed"], path)).toThrow(
        "Invalid session signing state",
      );
      expect(readFileSync(path, "utf8")).toBe(contents);
      expect(files(path)).toEqual(["session-secret.json"]);
    }
  });

  test("fails closed on unreadable state", () => {
    if (process.platform === "win32" || process.getuid?.() === 0) return;
    const path = sessionPath();
    const contents = writeLegacy(path);
    chmodSync(path, 0);
    try {
      expect(() => loadOrCreateSessionSecret(["changed"], path)).toThrow();
    } finally {
      chmodSync(path, 0o600);
    }
    expect(readFileSync(path, "utf8")).toBe(contents);
  });

  test("rejects state-file symlinks, including dangling ones", () => {
    const home = tempHome();
    const path = sessionPath(home);
    const target = join(home, "target");
    const contents = writeLegacy(path);
    writeFileSync(target, contents);
    rmSync(path);
    symlinkSync(target, path);
    expect(() => loadOrCreateSessionSecret([password, pin], path)).toThrow(
      "symlink",
    );
    expect(readFileSync(target, "utf8")).toBe(contents);
    rmSync(target);
    expect(() => loadOrCreateSessionSecret([password], path)).toThrow(
      "symlink",
    );
    expect(existsSync(target)).toBeFalse();
  });

  test("rejects symlinked state directories and non-file state", () => {
    const home = tempHome();
    const target = join(home, "target");
    mkdirSync(target);
    const path = sessionPath(home);
    symlinkSync(target, dirname(path));
    expect(() => loadOrCreateSessionSecret([password], path)).toThrow(
      "symlink",
    );
    expect(readdirSync(target)).toEqual([]);
    rmSync(dirname(path));
    mkdirSync(path, { recursive: true });
    expect(() => loadOrCreateSessionSecret([password], path)).toThrow(
      "file type",
    );
  });

  test("rejects hard-linked signing state", () => {
    const home = tempHome();
    const path = sessionPath(home);
    const original = writeLegacy(path);
    linkSync(path, join(home, "hard-link"));
    expect(() => loadOrCreateSessionSecret([password, pin], path)).toThrow(
      "Invalid session signing state file",
    );
    expect(readFileSync(path, "utf8")).toBe(original);
  });

  test("rejects symlinked or malformed locks", () => {
    const home = tempHome();
    const path = sessionPath(home);
    const original = loadOrCreateSessionSecret([password], path);
    const target = join(home, "target");
    mkdirSync(target);
    symlinkSync(target, `${path}.lock`);
    expect(() => loadOrCreateSessionSecret([password], path)).toThrow(
      "Invalid session signing state lock",
    );
    rmSync(`${path}.lock`);
    writeFileSync(`${path}.lock`, "not a directory");
    expect(() => loadOrCreateSessionSecret([password], path)).toThrow(
      "Invalid session signing state lock",
    );
    rmSync(`${path}.lock`);
    expect(loadOrCreateSessionSecret([password], path)).toBe(original);
  });

  test("times out safely instead of stealing even an old orphan lock", () => {
    const path = sessionPath();
    loadOrCreateSessionSecret([password], path);
    const original = JSON.stringify(storedState(path));
    mkdirSync(`${path}.lock`);
    utimesSync(`${path}.lock`, new Date(0), new Date(0));
    const start = performance.now();
    expect(() => loadOrCreateSessionSecret([password, pin], path)).toThrow(
      "remove this lock only after stopping all processes sharing this state",
    );
    expect(performance.now() - start).toBeLessThan(8_000);
    expect(JSON.stringify(storedState(path))).toBe(original);
    expect(existsSync(`${path}.lock`)).toBeTrue();
    rmSync(`${path}.lock`, { recursive: true });
    expect(loadOrCreateSessionSecret([password, pin], path)).not.toBe(
      JSON.parse(original).secret,
    );
  }, 10_000);

  test("concurrent first starts converge on one complete random secret", async () => {
    const path = sessionPath();
    const secrets = await concurrentSecrets(path, [password, pin]);
    expect(new Set(secrets).size).toBe(1);
    expect(storedState(path).secret).toBe(secrets[0]);
    expect(loadOrCreateSessionSecret([password, pin], path)).toBe(secrets[0]);
    expect(files(path)).toEqual(VAULT_FILES);
  }, 15_000);

  test("concurrent rotations converge and do not revive a previous signing secret", async () => {
    const path = sessionPath();
    const original = loadOrCreateSessionSecret([password], path);
    const changed = await concurrentSecrets(path, [password, pin]);
    expect(new Set(changed).size).toBe(1);
    expect(changed[0]).not.toBe(original);
    const reverted = await concurrentSecrets(path, [password]);
    expect(new Set(reverted).size).toBe(1);
    expect(reverted[0]).not.toBe(original);
    expect(reverted[0]).not.toBe(changed[0]);
    expect(storedState(path).secret).toBe(reverted[0]);
    expect(files(path)).toEqual(VAULT_FILES);
  }, 15_000);

  test("waits for a live subprocess lock holder before reading or rotating", async () => {
    const path = sessionPath();
    const original = loadOrCreateSessionSecret([password], path);
    const ready = join(tempHome(), "ready");
    const lockModule = import.meta.resolve("proper-lockfile");
    const script = `
      import { lockSync } from ${JSON.stringify(lockModule)};
      import { writeFileSync } from "node:fs";
      const release = lockSync(process.argv[1], {realpath: false, stale: Infinity, update: 1000});
      writeFileSync(process.argv[2], "ready");
      Bun.sleepSync(250);
      release();
    `;
    const holder = Bun.spawn([process.execPath, "-e", script, path, ready], {
      stdout: "ignore",
      stderr: "pipe",
    });
    try {
      const deadline = performance.now() + 5_000;
      while (!existsSync(ready)) {
        if (performance.now() >= deadline)
          throw new Error("Lock holder did not start");
        await new Promise<void>((resolve) => setImmediate(resolve));
      }
      const child = Bun.spawn(
        [process.execPath, "-e", childScript, path, JSON.stringify([password])],
        { stdout: "pipe", stderr: "pipe" },
      );
      expect((await new Response(child.stdout).text()).trim()).toBe(original);
      expect(await new Response(child.stderr).text()).toBe("");
      expect(await child.exited).toBe(0);
      expect(await new Response(holder.stderr).text()).toBe("");
      expect(await holder.exited).toBe(0);
      expect(existsSync(`${path}.lock`)).toBeFalse();
    } finally {
      holder.kill();
      await holder.exited;
    }
  }, 10_000);
});

describe("revokeSessionSecret", () => {
  test("removes the secret so the next load signs with fresh material", () => {
    const root = join(tempHome(), ".config", "herdr-world");
    const path = sessionSecretPath(root);
    expect(path).toBe(join(root, "session-secret.json"));
    expect(revokeSessionSecret(path)).toBe(false);
    const original = loadOrCreateSessionSecret([password], path);
    expect(revokeSessionSecret(path)).toBe(true);
    expect(existsSync(path)).toBe(false);
    expect(vaultOf(path).get("session.secret")).toBeUndefined();
    expect(loadOrCreateSessionSecret([password], path)).not.toBe(original);
    // An older release's file is revoked as well.
    const legacy = JSON.parse(writeLegacy(path));
    expect(revokeSessionSecret(path)).toBe(true);
    expect(existsSync(path)).toBe(false);
    expect(vaultOf(path).get("session.secret")).toBeUndefined();
    expect(loadOrCreateSessionSecret([password], path)).not.toBe(legacy.secret);
  });

  test("keys the path by the data folder like startup does", () => {
    const root = join(tempHome(), "data");
    expect(sessionSecretPath(root)).toBe(join(root, "session-secret.json"));
  });
});
