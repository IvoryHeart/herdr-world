import { afterEach, describe, expect, test } from "bun:test";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { findAuthToken } from "../config/auth-token";
import {
  loadOrCreateSessionSecret,
  readWorldCliToken,
  worldCliToken,
} from "../config/session-secret";
import {
  folderSnapshot,
  writeLegacyVaultFixture,
} from "../../../scripts/vault-legacy.fixture";
import { EXIT_FAILURE, EXIT_OK } from "./command";
import { runCli } from "./index";
import { createTestCli, type TestCli } from "./test-context";

const TOKEN = "b".repeat(64);
let cli: TestCli;
afterEach(() => cli?.cleanup());

function tokenPath(testCli: TestCli) {
  return join(testCli.home, ".config", "herdr-world", "auth-token");
}

describe("herdr-world auth", () => {
  test("show masks the token unless revealed", async () => {
    cli = createTestCli();
    cli.writeConfig("HERDR_WORLD_PIN=123456\n");
    writeFileSync(tokenPath(cli), `${TOKEN}\n`);
    await runCli(["auth", "show", "--json"], cli.context);
    expect(JSON.parse(cli.output.join("\n"))).toMatchObject({
      method: "token",
      token: "bbbb...bbbb",
      pin_enabled: true,
    });
    cli.output.length = 0;
    await runCli(["auth", "show", "--json", "--reveal"], cli.context);
    expect(JSON.parse(cli.output.join("\n")).token).toBe(TOKEN);
  });

  test("show finds the signing secret in World's vault, not the old file", async () => {
    cli = createTestCli();
    cli.writeConfig("");
    const data = join(cli.home, ".config", "herdr-world");
    await runCli(["auth", "show", "--json"], cli.context);
    expect(JSON.parse(cli.output.join("\n"))).toMatchObject({
      session_secret_path: join(data, "vault.json"),
      session_secret_exists: false,
    });
    loadOrCreateSessionSecret(
      ["credential"],
      join(data, "session-secret.json"),
    );
    // The secret went into the vault; the older file is never written.
    expect(existsSync(join(data, "session-secret.json"))).toBe(false);
    cli.output.length = 0;
    await runCli(["auth", "show", "--json"], cli.context);
    const shown = JSON.parse(cli.output.join("\n"));
    expect(shown).toMatchObject({
      session_secret_path: join(data, "vault.json"),
      session_secret_exists: true,
    });
    expect(shown.session_secret_error).toBeUndefined();
  });

  test("rotate writes a fresh valid token and prints new URLs", async () => {
    cli = createTestCli();
    cli.writeConfig("HOST=127.0.0.1\n");
    writeFileSync(tokenPath(cli), `${TOKEN}\n`);
    expect(await runCli(["auth", "rotate"], cli.context)).toBe(EXIT_OK);
    // An older token file is replaced where World reads it, never moved:
    // only World's own start moves it into the vault.
    const rotated = findAuthToken(tokenPath(cli))!;
    expect(readFileSync(tokenPath(cli), "utf8")).toBe(`${rotated}\n`);
    expect(
      existsSync(join(cli.home, ".config", "herdr-world", "vault.json")),
    ).toBe(false);
    expect(rotated).toMatch(/^[a-f0-9]{64}$/);
    expect(rotated).not.toBe(TOKEN);
    expect(cli.output.join("\n")).not.toContain(TOKEN);
    expect(cli.output).toContain(
      `Open: http://localhost:8787/?token=${rotated}`,
    );
  });

  test("show, rotate and url use the service's own data folder", async () => {
    cli = createTestCli();
    const own = join(cli.home, "own-data");
    mkdirSync(own, { recursive: true });
    cli.writeConfig(`HOST=127.0.0.1\nHERDR_WORLD_DATA_DIR=${own}\n`);
    writeFileSync(join(own, "auth-token"), `${TOKEN}\n`);
    await runCli(["auth", "show", "--json", "--reveal"], cli.context);
    expect(JSON.parse(cli.output.join("\n"))).toMatchObject({
      token: TOKEN,
      vault_path: join(own, "vault.json"),
    });
    cli.output.length = 0;
    expect(await runCli(["url"], cli.context)).toBe(EXIT_OK);
    expect(cli.output.join("\n")).toContain(`?token=${TOKEN}`);
    expect(await runCli(["auth", "rotate", "--no-restart"], cli.context)).toBe(
      EXIT_OK,
    );
    const rotated = findAuthToken(join(own, "auth-token"))!;
    expect(rotated).toMatch(/^[a-f0-9]{64}$/);
    expect(rotated).not.toBe(TOKEN);
    // The default folder's credential is never created or changed.
    expect(existsSync(tokenPath(cli))).toBe(false);
    expect(
      existsSync(join(cli.home, ".config", "herdr-world", "vault.json")),
    ).toBe(false);
  });

  test("commands only read an older release's data folder", async () => {
    // A World of an older release may still run on it, reading these files.
    cli = createTestCli();
    const own = join(cli.home, "older-data");
    const { authToken, sessionSecret } = writeLegacyVaultFixture(own);
    cli.writeConfig(`HOST=127.0.0.1\nHERDR_WORLD_DATA_DIR=${own}\n`);
    const before = folderSnapshot(own);
    expect(
      await runCli(["auth", "show", "--json", "--reveal"], cli.context),
    ).toBe(EXIT_OK);
    expect(JSON.parse(cli.output.join("\n"))).toMatchObject({
      token: authToken,
      session_secret_exists: true,
    });
    cli.output.length = 0;
    expect(await runCli(["url"], cli.context)).toBe(EXIT_OK);
    expect(cli.output.join("\n")).toContain(`?token=${authToken}`);
    cli.output.length = 0;
    expect(await runCli(["vault", "show", "--json"], cli.context)).toBe(
      EXIT_OK,
    );
    expect(JSON.stringify(JSON.parse(cli.output.join("\n")))).not.toContain(
      authToken,
    );
    expect(readWorldCliToken(join(own, "session-secret.json"))).toBe(
      worldCliToken(sessionSecret),
    );
    // Nothing moved, removed or narrowed, and no vault made.
    expect(folderSnapshot(own)).toEqual(before);
  });

  test("rotate refuses services that use a fixed password", async () => {
    cli = createTestCli();
    cli.writeConfig("HERDR_WORLD_PASSWORD=correct-horse-battery\n");
    expect(await runCli(["auth", "rotate"], cli.context)).toBe(EXIT_FAILURE);
    expect(existsSync(tokenPath(cli))).toBe(false);
  });

  test("revoke-sessions discards the signing secret under the runtime home", async () => {
    cli = createTestCli();
    cli.writeConfig("");
    const secretPath = join(
      cli.home,
      ".config",
      "herdr-world",
      "session-secret.json",
    );
    loadOrCreateSessionSecret(["credential"], secretPath);
    expect(
      await runCli(["auth", "revoke-sessions", "--no-restart"], cli.context),
    ).toBe(EXIT_OK);
    expect(existsSync(secretPath)).toBe(false);
    expect(await runCli(["auth", "revoke-sessions"], cli.context)).toBe(
      EXIT_OK,
    );
    expect(cli.output.at(-1)).toContain("no sessions to revoke");
  });

  test("revoke-sessions refuses, changing nothing, while World can't open its vault", async () => {
    cli = createTestCli();
    cli.writeConfig("");
    const data = join(cli.home, ".config", "herdr-world");
    // A vault made elsewhere, so this folder's vault was never opened with
    // its right key; then a wrong key beside it.
    const other = mkdtempSync(join(tmpdir(), "herdr-world-auth-vault-"));
    try {
      loadOrCreateSessionSecret(["credential"], join(other, "s.json"));
      writeFileSync(
        join(data, "vault.json"),
        readFileSync(join(other, "vault.json")),
        { mode: 0o600 },
      );
    } finally {
      rmSync(other, { recursive: true, force: true });
    }
    writeFileSync(join(data, "vault.key"), `${"c".repeat(64)}\n`, {
      mode: 0o600,
    });
    const secretPath = join(data, "session-secret.json");
    const standIn = loadOrCreateSessionSecret(["credential"], secretPath);
    const vault = readFileSync(join(data, "vault.json"), "utf8");
    expect(
      await runCli(["auth", "revoke-sessions", "--no-restart"], cli.context),
    ).toBe(EXIT_FAILURE);
    expect(cli.errors.join("\n")).toContain("no browser was signed out");
    expect(cli.errors.join("\n")).toContain("herdr-world vault show");
    expect(cli.output.join("\n")).not.toContain("must sign in again");
    expect(readFileSync(join(data, "vault.json"), "utf8")).toBe(vault);
    expect(existsSync(join(data, "session-standin.json"))).toBe(true);
    expect(readWorldCliToken(secretPath)).toBe(worldCliToken(standIn));
  });

  test("restarts a running managed service after rotation", async () => {
    // No legacy herdr-gui unit exists (systemctl status exits 4 for it).
    cli = createTestCli({
      runCommand: (argv) => (argv.includes("herdr-gui.service") ? 4 : 0),
    });
    cli.writeConfig("");
    const unit = join(
      cli.home,
      ".config",
      "systemd",
      "user",
      "herdr-world.service",
    );
    mkdirSync(join(cli.home, ".config", "systemd", "user"), {
      recursive: true,
    });
    writeFileSync(unit, "# Generated by herdr-world service install.\n");
    expect(await runCli(["auth", "rotate"], cli.context)).toBe(EXIT_OK);
    expect(cli.commands).toContainEqual([
      "systemctl",
      "--user",
      "restart",
      "herdr-world.service",
    ]);
  });

  test("rotate repairs a corrupt token and revoke-sessions ignores it", async () => {
    cli = createTestCli();
    cli.writeConfig("");
    writeFileSync(tokenPath(cli), "truncated\n");
    expect(await runCli(["auth", "show"], cli.context)).toBe(EXIT_OK);
    expect(cli.output.find((line) => line.startsWith("Token:"))).toContain(
      "invalid generated auth token",
    );
    expect(
      await runCli(["auth", "revoke-sessions", "--no-restart"], cli.context),
    ).toBe(EXIT_OK);
    expect(await runCli(["auth", "rotate"], cli.context)).toBe(EXIT_OK);
    // Repaired where it is; only World's start moves it into the vault.
    const rotated = findAuthToken(tokenPath(cli));
    expect(rotated).toMatch(/^[a-f0-9]{64}$/);
    expect(readFileSync(tokenPath(cli), "utf8")).toBe(`${rotated}\n`);
  });
});
