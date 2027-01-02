import { afterEach, describe, expect, test } from "bun:test";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { worldVault } from "../vault/vault";
import {
  assertValidAuthPassword,
  AUTH_TOKEN_PRINT_COMMAND,
  authTokenVaultPath,
  findAuthToken,
  isShortAuthPassword,
  defaultAuthTokenPath,
  loadOrCreateAuthToken,
  rotateAuthToken,
} from "./auth-token";

const tempDirs: string[] = [];

function tempHome(): string {
  const path = mkdtempSync(join(tmpdir(), "herdr-gui-auth-token-"));
  tempDirs.push(path);
  return path;
}

function tempAuthTokenPath(homeDir = tempHome()): string {
  return defaultAuthTokenPath(
    homeDir,
    process.platform,
    join(homeDir, "AppData", "Roaming"),
    {},
  );
}

afterEach(() => {
  for (const path of tempDirs.splice(0)) {
    rmSync(path, { recursive: true, force: true });
  }
});

describe("generated authentication token", () => {
  test("requires 8 to 1024 Unicode characters for login secrets", () => {
    for (const password of [
      "",
      "a".repeat(7),
      "\u{1f600}".repeat(7),
      "a".repeat(1025),
      "\u{1f600}".repeat(1025),
    ]) {
      expect(() => assertValidAuthPassword(password)).toThrow(
        "at least 8 characters and at most 1024 characters",
      );
    }
    for (const password of [
      "a".repeat(8),
      "\u{1f600}".repeat(8),
      "a".repeat(1024),
      "\u{1f600}".repeat(1024),
    ]) {
      expect(() => assertValidAuthPassword(password)).not.toThrow();
    }
  });

  test("flags passwords shorter than the recommended length", () => {
    expect(isShortAuthPassword("a".repeat(14))).toBe(true);
    expect(isShortAuthPassword("\u{1f600}".repeat(14))).toBe(true);
    expect(isShortAuthPassword("a".repeat(15))).toBe(false);
    expect(isShortAuthPassword("\u{1f600}".repeat(15))).toBe(false);
  });

  test("uses APPDATA for the Windows token", () => {
    const home = join("C:", "Users", "tester");
    const appData = join(home, "AppData", "Roaming");
    expect(defaultAuthTokenPath(home, "win32", appData, {})).toBe(
      join(appData, "herdr-world", "auth-token"),
    );
  });

  test("points the login page at the CLI, never at a file", () => {
    expect(AUTH_TOKEN_PRINT_COMMAND).toBe("herdr-world auth show --reveal");
  });

  test("keeps a persistent random token encrypted in World's vault", () => {
    // Unit runs set HERDR_WORLD_VAULT_KEYCHAIN=off: never the real keychain.
    expect(process.env.HERDR_WORLD_VAULT_KEYCHAIN).toBe("off");
    const path = tempAuthTokenPath();
    const first = loadOrCreateAuthToken(path);
    const second = loadOrCreateAuthToken(path);

    expect(first).toMatch(/^[a-f0-9]{64}$/);
    expect(second).toBe(first);
    expect(findAuthToken(path)).toBe(first);
    expect(existsSync(path)).toBe(false);
    const vault = authTokenVaultPath(path);
    expect(readFileSync(vault, "utf8")).not.toContain(first);
    if (process.platform !== "win32") {
      expect(statSync(vault).mode & 0o777).toBe(0o600);
      expect(statSync(join(dirname(path), "vault.key")).mode & 0o777).toBe(
        0o600,
      );
    }
    expect(
      worldVault(dirname(path))
        .status()
        .secrets.map((secret) => secret.name),
    ).toEqual(["login.token"]);
  });

  test("finds no token before one is made", () => {
    expect(findAuthToken(tempAuthTokenPath())).toBeUndefined();
  });

  test("reads an older token file as it is; only World's start moves it in", () => {
    if (process.platform === "win32") return;
    const path = tempAuthTokenPath();
    const token = "a".repeat(64);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, `${token}\n`);
    chmodSync(path, 0o644);
    const before = statSync(path);

    // The CLI and the service's setup read it where it is: a World of an
    // older release may still run on this folder.
    expect(findAuthToken(path)).toBe(token);
    expect(loadOrCreateAuthToken(path)).toBe(token);
    expect(readFileSync(path, "utf8")).toBe(`${token}\n`);
    expect(statSync(path).mode).toBe(before.mode);
    expect(statSync(path).ctimeMs).toBe(before.ctimeMs);
    expect(existsSync(authTokenVaultPath(path))).toBe(false);

    // World's start, once it holds the folder (moveIntoVault).
    expect(worldVault(dirname(path)).migrate()).toEqual(["login.token"]);
    expect(existsSync(path)).toBe(false);
    expect(findAuthToken(path)).toBe(token);
    expect(loadOrCreateAuthToken(path)).toBe(token);
  });

  test("an older token file written later wins over the vault", () => {
    const path = tempAuthTokenPath();
    loadOrCreateAuthToken(path);
    const token = "c".repeat(64);
    writeFileSync(path, `${token}\n`, { mode: 0o600 });

    expect(findAuthToken(path)).toBe(token);
    expect(loadOrCreateAuthToken(path)).toBe(token);
    expect(existsSync(path)).toBe(true);
    worldVault(dirname(path)).migrate();
    expect(existsSync(path)).toBe(false);
    expect(findAuthToken(path)).toBe(token);
  });

  test("rejects a malformed older token file", () => {
    const path = tempAuthTokenPath();
    loadOrCreateAuthToken(path);
    writeFileSync(path, "not-a-token\n");

    expect(() => findAuthToken(path)).toThrow("invalid generated auth token");
    expect(() => loadOrCreateAuthToken(path)).toThrow(
      "invalid generated auth token",
    );
  });

  test("does not follow a generated-token symlink", () => {
    const home = tempHome();
    const path = tempAuthTokenPath(home);
    const target = join(home, "shared-secret");
    loadOrCreateAuthToken(path);
    writeFileSync(target, `${"b".repeat(64)}\n`);
    rmSync(path, { force: true });
    symlinkSync(target, path);

    expect(() => loadOrCreateAuthToken(path)).toThrow(
      "data path contains a symlink",
    );
  });
});

describe("rotateAuthToken", () => {
  test("replaces the token in the vault", () => {
    const path = tempAuthTokenPath();
    const original = loadOrCreateAuthToken(path);
    const rotated = rotateAuthToken(path);
    expect(rotated).toMatch(/^[a-f0-9]{64}$/);
    expect(rotated).not.toBe(original);
    expect(loadOrCreateAuthToken(path)).toBe(rotated);
    expect(readFileSync(authTokenVaultPath(path), "utf8")).not.toContain(
      rotated,
    );
  });

  test("replaces an older token file in place, never moving it", () => {
    const path = tempAuthTokenPath();
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, `${"d".repeat(64)}\n`, { mode: 0o600 });
    const rotated = rotateAuthToken(path);
    expect(rotated).not.toBe("d".repeat(64));
    // Where a World of an older release reads it; no vault is made.
    expect(readFileSync(path, "utf8")).toBe(`${rotated}\n`);
    expect(existsSync(authTokenVaultPath(path))).toBe(false);
    expect(findAuthToken(path)).toBe(rotated);
  });

  test("refuses symlinked token paths", () => {
    const home = tempHome();
    const path = tempAuthTokenPath(home);
    loadOrCreateAuthToken(path);
    const link = join(home, "link-token");
    symlinkSync(path, link);
    expect(() => rotateAuthToken(link)).toThrow("symlink");
  });
});
