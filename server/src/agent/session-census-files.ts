import { readdir, stat } from "node:fs/promises";
import { sessionRoots } from "./harness-folders";
import { join } from "node:path";

/**
 * Every transcript a host's harnesses keep, for Apartments' census of past
 * agents (world/apartment-census.ts): Claude Code's projects, Codex's
 * sessions and archived sessions, Pi's and Oh My Pi's sessions. Other
 * harnesses keep sessions only Chat on this machine can read, or in a store
 * of their own, and are not listed.
 */
export type CensusHarness = "claude" | "codex" | "pi" | "omp";

export type CensusFile = {
  harness: CensusHarness;
  path: string;
  mtimeMs: number;
  size: number;
};

/** A name each harness gives its own transcripts; nothing else is listed. */
export function censusName(harness: CensusHarness, name: string): boolean {
  if (harness === "codex") return /^rollout-.+\.jsonl(\.zst)?$/.test(name);
  return name.endsWith(".jsonl");
}

async function entries(directory: string) {
  try {
    return await readdir(directory, { withFileTypes: true });
  } catch {
    return [];
  }
}

async function file(
  harness: CensusHarness,
  path: string,
): Promise<CensusFile | null> {
  try {
    const info = await stat(path);
    return info.isFile()
      ? { harness, path, mtimeMs: info.mtimeMs, size: info.size }
      : null;
  } catch {
    return null;
  }
}

/** Files directly inside each folder of `root` (projects or cwd folders). */
async function twoDeep(harness: CensusHarness, root: string) {
  const found: CensusFile[] = [];
  for (const folder of await entries(root)) {
    if (!folder.isDirectory() && !folder.isSymbolicLink()) continue;
    for (const entry of await entries(join(root, folder.name))) {
      if (!censusName(harness, entry.name)) continue;
      const listed = await file(harness, join(root, folder.name, entry.name));
      if (listed) found.push(listed);
    }
  }
  return found;
}

/** Codex keeps sessions by day: sessions/YYYY/MM/DD/rollout-….jsonl. */
async function codexFiles(root: string, depth = 0): Promise<CensusFile[]> {
  const found: CensusFile[] = [];
  for (const entry of await entries(root)) {
    const path = join(root, entry.name);
    if (entry.isDirectory() && depth < 4)
      found.push(...(await codexFiles(path, depth + 1)));
    else if (entry.isFile() && censusName("codex", entry.name)) {
      const listed = await file("codex", path);
      if (listed) found.push(listed);
    }
  }
  return found;
}

/** This machine's transcripts. */
export async function listLocalCensusFiles(): Promise<CensusFile[]> {
  const found: CensusFile[] = [];
  for (const harness of ["claude", "codex", "pi", "omp"] as const) {
    for (const root of sessionRoots(harness))
      found.push(
        ...(await (harness === "codex"
          ? codexFiles(root)
          : twoDeep(harness, root))),
      );
  }
  return found;
}
