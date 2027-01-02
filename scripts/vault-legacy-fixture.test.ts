import { afterEach, expect, test } from "bun:test";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadOrCreateSessionSecret } from "../server/src/config/session-secret";
import { pushVault } from "../server/src/notifications/web-push";
import { worldVault } from "../server/src/vault/vault";
import {
  FIXTURE_JIRA_TOKEN,
  folderSnapshot,
  writeLegacyVaultFixture,
  writeUnreadableVaultFixture,
} from "./vault-legacy.fixture";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0))
    rmSync(dir, { recursive: true, force: true });
});

test("writes an older data folder that World moves into its vault", () => {
  const root = mkdtempSync(join(tmpdir(), "world-vault-fixture-"));
  dirs.push(root);
  const dir = join(root, "world");
  const { authToken, sessionSecret, pushPrivateKey } =
    writeLegacyVaultFixture(dir);
  expect(authToken).toMatch(/^[a-f0-9]{64}$/);
  expect(Object.keys(folderSnapshot(dir))).toEqual([
    "auth-token",
    "session-secret.json",
    "source-secrets.json",
    "web-push.json",
  ]);

  // World's start: its session key is kept (signed for the recovery key).
  expect(
    loadOrCreateSessionSecret([authToken], join(dir, "session-secret.json")),
  ).toBe(sessionSecret);
  const push = pushVault(join(dir, "web-push.json"), dir);
  expect(push.migrate()).toEqual(["push.vapid"]);
  const vault = worldVault(dir, { keyStore: null });
  expect(vault.migrate().sort()).toEqual(["jira.token", "login.token"]);
  expect(vault.get("jira.token")).toBe(FIXTURE_JIRA_TOKEN);
  expect(vault.get("login.token")).toBe(authToken);
  expect(push.get("push.vapid")).toBe(pushPrivateKey);
  expect(existsSync(join(dir, "source-secrets.json"))).toBe(false);
  expect(existsSync(join(dir, "auth-token"))).toBe(false);
  expect(existsSync(join(dir, "session-secret.json"))).toBe(false);
  expect(readFileSync(join(dir, "web-push.json"), "utf8")).not.toContain(
    pushPrivateKey,
  );
  expect(vault.status().secrets.map((secret) => secret.name)).toEqual([
    "jira.token",
    "login.token",
    "session.secret",
    "push.vapid",
  ]);
});

test("refuses a folder that already holds data", () => {
  const root = mkdtempSync(join(tmpdir(), "world-vault-fixture-"));
  dirs.push(root);
  writeFileSync(join(root, "vault.json"), "{}");
  expect(() => writeLegacyVaultFixture(root)).toThrow("is not empty");
});

test("writes a vault World can't open until its key is back", () => {
  const root = mkdtempSync(join(tmpdir(), "world-vault-fixture-"));
  dirs.push(root);
  const dir = join(root, "world");
  const { authToken } = writeUnreadableVaultFixture(dir);
  // A later World start: a new folder, so no key this process read is used.
  const later = join(root, "later");
  mkdirSync(later, { mode: 0o700 });
  for (const file of ["vault.json", "vault.key.right"])
    copyFileSync(join(dir, file), join(later, file));
  const vault = worldVault(later, { keyStore: null, legacy: {} });
  expect(vault.state()).toBe("unreadable");
  expect(vault.status().detail).toContain("vault.key");

  renameSync(join(later, "vault.key.right"), join(later, "vault.key"));
  expect(vault.get("login.token")).toBe(authToken);
  expect(vault.get("jira.token")).toBe(FIXTURE_JIRA_TOKEN);
});
