/**
 * An older World data folder for trying the vault migration: the plain
 * `source-secrets.json` (a synthetic Jira token) and `auth-token` (a fresh
 * recovery key) that World kept before its vault.
 *
 *   bun scripts/vault-legacy.fixture.ts <empty data folder>
 *
 * Start a preview with `HERDR_WORLD_DATA_DIR` set to that folder: on first
 * start World moves both into its vault and removes the files. Sign in with
 * the printed recovery key; Settings → Integrations → Vault lists both.
 *
 *   bun scripts/vault-legacy.fixture.ts --unreadable <empty data folder>
 *
 * A vault World can't open: a filled vault whose key file was moved aside to
 * `vault.key.right` (a restored folder without its key). World starts, keeps
 * the vault as it is and says so on the Vault page; moving
 * `vault.key.right` back to `vault.key` and restarting brings every secret
 * back.
 */
import { randomBytes } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { worldVault } from "../server/src/vault/vault";

/** A synthetic value, never a real Jira token. */
export const FIXTURE_JIRA_TOKEN = "synthetic-jira-token-for-vault-migration";

export function writeLegacyVaultFixture(dir: string): { authToken: string } {
  if (existsSync(dir) && readdirSync(dir).length)
    throw new Error(`${dir} is not empty; use a new folder`);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const authToken = randomBytes(32).toString("hex");
  writeFileSync(
    join(dir, "source-secrets.json"),
    `${JSON.stringify({ version: 2, secrets: { "jira.token": FIXTURE_JIRA_TOKEN } }, null, 2)}\n`,
    { mode: 0o600 },
  );
  writeFileSync(join(dir, "auth-token"), `${authToken}\n`, { mode: 0o600 });
  return { authToken };
}

/** A filled vault (file key) whose key was moved aside to `vault.key.right`. */
export function writeUnreadableVaultFixture(dir: string): {
  authToken: string;
} {
  if (existsSync(dir) && readdirSync(dir).length)
    throw new Error(`${dir} is not empty; use a new folder`);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const authToken = randomBytes(32).toString("hex");
  const vault = worldVault(dir, { keyStore: null, legacy: {} });
  vault.set("jira.token", FIXTURE_JIRA_TOKEN);
  vault.set("login.token", authToken);
  renameSync(join(dir, "vault.key"), join(dir, "vault.key.right"));
  return { authToken };
}

if (import.meta.main) {
  const unreadable = process.argv[2] === "--unreadable";
  const target = process.argv[unreadable ? 3 : 2];
  if (!target) {
    console.error(
      "Usage: bun scripts/vault-legacy.fixture.ts [--unreadable] <data folder>",
    );
    process.exit(2);
  }
  try {
    const dir = resolve(target);
    if (unreadable) {
      const { authToken } = writeUnreadableVaultFixture(dir);
      console.log(`Wrote a vault World can't open in ${dir}`);
      console.log(
        `Its key is in vault.key.right; with it back as vault.key, the recovery key is: ${authToken}`,
      );
      process.exit(0);
    }
    const { authToken } = writeLegacyVaultFixture(dir);
    console.log(`Wrote an older data folder in ${dir}`);
    console.log(`Recovery key (sign in with it): ${authToken}`);
  } catch (error) {
    console.error((error as Error).message);
    process.exit(1);
  }
}
