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
 */
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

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

if (import.meta.main) {
  const target = process.argv[2];
  if (!target) {
    console.error("Usage: bun scripts/vault-legacy.fixture.ts <data folder>");
    process.exit(2);
  }
  try {
    const dir = resolve(target);
    const { authToken } = writeLegacyVaultFixture(dir);
    console.log(`Wrote an older data folder in ${dir}`);
    console.log(`Recovery key (sign in with it): ${authToken}`);
  } catch (error) {
    console.error((error as Error).message);
    process.exit(1);
  }
}
