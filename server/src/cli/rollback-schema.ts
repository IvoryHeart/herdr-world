import { Database } from "bun:sqlite";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { rollbackSnapshot, worldMigrations } from "../storage/world-schema";
import type { CliRuntime } from "./command";
import { readServiceSetup, runtimeDataRoot } from "./service-context";

/** Top-level flag: print the newest world.sqlite schema this executable reads. */
export const WORLD_SCHEMA_FLAG = "--world-schema";

export function supportedWorldSchema(): number {
  return worldMigrations.length;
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

/** The service's world.sqlite and its schema; undefined when absent or unreadable. */
export function currentWorldDataSchema(
  runtime: CliRuntime,
): WorldDataSchema | undefined {
  let env: Record<string, string> = {};
  try {
    env = readServiceSetup(runtime).env;
  } catch {
    /* An unreadable service file leaves the CLI's own data folder. */
  }
  const database = join(runtimeDataRoot(runtime, env), "world.sqlite");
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
