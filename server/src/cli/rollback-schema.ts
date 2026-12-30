import { Database } from "bun:sqlite";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { dataRoot } from "../config/data-paths";
import { worldEnv } from "../config/environment";
import { rollbackSnapshot, worldMigrations } from "../storage/world-schema";
import { VAULT_FORMAT } from "../vault/vault";
import type { CliRuntime } from "./command";
import { readServiceSetup, runtimeDataRoot } from "./service-context";

/** Top-level flag: print the newest world.sqlite schema this executable reads. */
export const WORLD_SCHEMA_FLAG = "--world-schema";

export function supportedWorldSchema(): number {
  return worldMigrations.length;
}

/**
 * Top-level flag: print the newest vault.json format this executable reads.
 * Releases before World's vault refuse it.
 */
export const WORLD_VAULT_FLAG = "--world-vault";

export function supportedVaultFormat(): number {
  return VAULT_FORMAT;
}

/**
 * Releases that predate WORLD_SCHEMA_FLAG, with the newest schema each reads.
 * Frozen: every later release answers the flag itself.
 */
const RELEASED_WORLD_SCHEMAS: Readonly<Record<string, number>> = {
  "0.3.5": 12,
  "0.3.6": 16,
  "0.3.7": 16,
  "0.3.8-rc.1": 16,
  "0.4.0": 19,
  "0.4.1": 20,
};
const OLDEST_RELEASED_SCHEMA = 12;
const PROBE_TIMEOUT_MS = 10_000;

/** The newest schema `executable` (reporting `version`) can read. */
export function executableWorldSchema(
  executable: string,
  version: string,
): number {
  const probe = Bun.spawnSync([executable, WORLD_SCHEMA_FLAG], {
    stdout: "pipe",
    stderr: "ignore",
    timeout: PROBE_TIMEOUT_MS,
  });
  const answer = probe.stdout.toString().trim();
  if (probe.exitCode === 0 && /^\d+$/.test(answer)) return Number(answer);
  // Older releases refuse the unknown flag; build metadata is not a release.
  const release = /^\d+\.\d+\.\d+(?:-rc\.\d+)?/.exec(version)?.[0];
  return (
    (release ? RELEASED_WORLD_SCHEMAS[release] : undefined) ??
    OLDEST_RELEASED_SCHEMA
  );
}

export interface WorldDataSchema {
  database: string;
  version: number;
}

function readWorldDataSchema(folder: string): WorldDataSchema | undefined {
  const database = join(folder, "world.sqlite");
  if (!existsSync(database)) return undefined;
  try {
    // Read-only, so a running service's WAL is read, never checkpointed.
    const db = new Database(database, { readonly: true });
    try {
      const row = db.query("PRAGMA user_version").get() as {
        user_version: number;
      };
      return { database, version: row.user_version };
    } finally {
      db.close();
    }
  } catch {
    return undefined;
  }
}

/**
 * The newest world.sqlite the rolled-back executable would open; undefined
 * when none is present or readable. Rollback restarts the managed service,
 * which reads its own data folder whatever this shell sets, so that folder is
 * always checked; a shell's own HERDR_WORLD_DATA_DIR is checked too.
 */
export function currentWorldDataSchema(
  runtime: CliRuntime,
): WorldDataSchema | undefined {
  let newest: WorldDataSchema | undefined;
  for (const folder of rollbackDataFolders(runtime)) {
    const data = readWorldDataSchema(folder);
    if (data && (!newest || data.version > newest.version)) newest = data;
  }
  return newest;
}

/** The service's data folder, and the shell's own when it differs. */
function rollbackDataFolders(runtime: CliRuntime): Set<string> {
  let serviceEnv: Record<string, string> = {};
  try {
    serviceEnv = readServiceSetup(runtime).env;
  } catch {
    /* An unreadable service file leaves the default data folder. */
  }
  const serviceFolder = dataRoot(
    runtime.homeDir,
    runtime.platform,
    runtime.appDataDir,
    { HERDR_WORLD_DATA_DIR: worldEnv("DATA_DIR", serviceEnv) },
  );
  return new Set([serviceFolder, runtimeDataRoot(runtime, serviceEnv)]);
}

/** Whether `executable` reads World's vault (it answers WORLD_VAULT_FLAG). */
export function executableReadsVault(executable: string): boolean {
  const probe = Bun.spawnSync([executable, WORLD_VAULT_FLAG], {
    stdout: "pipe",
    stderr: "ignore",
    timeout: PROBE_TIMEOUT_MS,
  });
  return probe.exitCode === 0 && /^\d+$/.test(probe.stdout.toString().trim());
}

/**
 * Why going back to an executable that predates World's vault needs a yes:
 * it can't read the secrets the vault took over. Undefined when no vault is
 * there or the target reads it.
 */
export function rollbackVaultWarning(
  runtime: CliRuntime,
  target: string,
  readsVault: () => boolean,
): string | undefined {
  const vault = [...rollbackDataFolders(runtime)]
    .map((folder) => join(folder, "vault.json"))
    .find((path) => existsSync(path));
  if (!vault || readsVault()) return undefined;
  return [
    `herdr-world rollback: herdr-world ${target} predates World's vault (${vault}) and can't read it. Nothing changed.`,
    `Going back signs every browser out (sign in again with the new link or recovery key ${target} prints), and Jira and Web Push stay off until you update again. Nothing is deleted: the vault stays as it is.`,
    "To go back anyway, run `herdr-world rollback --yes`.",
    "See https://github.com/IvoryHeart/herdr-world/blob/main/docs/DEPLOYMENT.md#roll-back-an-update",
  ].join("\n");
}

/** Why the target executable cannot start on this data, or undefined. */
export function rollbackSchemaRefusal(
  data: WorldDataSchema | undefined,
  targetSchema: number,
  targetVersion: string,
): string | undefined {
  if (!data || data.version <= targetSchema) return undefined;
  const snapshot = rollbackSnapshot(data.database, targetSchema);
  return [
    `herdr-world rollback: World's data (${data.database}, schema ${data.version}) is newer than herdr-world ${targetVersion} can read (schema ${targetSchema}); it would not start. Nothing changed.`,
    snapshot
      ? `To roll back anyway, stop World with \`herdr-world service stop\`, move world.sqlite and any world.sqlite-wal and world.sqlite-shm aside, copy ${snapshot} to world.sqlite in the same folder, then run \`herdr-world rollback\` again. Changes since the upgrade are lost.`
      : `No schema ${targetSchema} snapshot was found beside it, so this data cannot go back to herdr-world ${targetVersion}.`,
    "See https://github.com/IvoryHeart/herdr-world/blob/main/docs/DEPLOYMENT.md#roll-back-an-update",
  ].join("\n");
}
