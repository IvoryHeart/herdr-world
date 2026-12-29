import { createHash } from "node:crypto";
import { dirname, join, resolve } from "node:path";
import { dataRoot } from "../config/data-paths";
import { worldEnv } from "../config/environment";
import { serverLogger } from "../utils/logger";
import { type Vault, worldVault } from "../vault/vault";

/**
 * Source credentials (a Jira API token) live in World's vault, apart from
 * settings.json, which the settings UI reads back. They never leave the
 * service: the browser only learns whether a token is set.
 */

export type SourceSecrets = { jiraToken?: string };

export function sourceSecretsPath(
  settingsPath = worldEnv("SETTINGS_PATH"),
  root = dataRoot(),
): string {
  // Each settings file names an instance; its secrets stay with it.
  const filename = settingsPath
    ? `source-secrets-${createHash("sha256").update(resolve(settingsPath)).digest("hex")}.json`
    : "source-secrets.json";
  return resolve(join(root, filename));
}

/**
 * World's vault for an instance. `path` is its older Jira token file
 * (`source-secrets*.json`), read until moved in, which names the instance.
 */
export function sourceVault(path = sourceSecretsPath()): Vault {
  return worldVault(dirname(path), { sourceSecrets: path });
}

/**
 * Secrets an older release kept in their own files move into the vault once;
 * an old file stays and is read until the vault gives its value back.
 */
export function moveIntoVault(path = sourceSecretsPath()): void {
  try {
    const moved = sourceVault(path).migrate();
    if (moved.length)
      serverLogger.info("moved secrets into World's vault", { names: moved });
  } catch {
    // No message: a parse error could quote part of the old file.
    serverLogger.warn(
      "couldn't move older secrets into World's vault; they stay in their files",
    );
  }
}

export function readSourceSecrets(path = sourceSecretsPath()): SourceSecrets {
  const jiraToken = sourceVault(path).get("jira.token");
  return jiraToken ? { jiraToken } : {};
}

export function writeSourceSecrets(
  secrets: SourceSecrets,
  path = sourceSecretsPath(),
): void {
  sourceVault(path).set("jira.token", secrets.jiraToken);
}
