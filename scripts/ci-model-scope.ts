import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { appendFileSync, existsSync } from "node:fs";
import { copyFile, mkdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { modelCache, prepareModelCacheKeys } from "./ci-model-cache";
import { verificationGroup, verificationJob } from "./ci-model-plan";
import { prepareModelInputs } from "./ci-model-inputs";

// Groups 1 and 2 retain their current-tree tooling and diagnostic controls.
const cacheOnlyGroups = [3, 4];

/** The scope's keys must remain compatible with the original group producer.
 * @internal `key` lets compatibility checks share one immutable input graph.
 */
export async function scopeModelKeys(
  root: string,
  key = prepareModelCacheKeys(root),
) {
  const hashes: Record<string, string> = {};
  for (const group of cacheOnlyGroups) {
    const keys = await Promise.all(verificationGroup(group).map(key));
    hashes[`hash${group}`] = createHash("sha256")
      .update(JSON.stringify(keys.map((key) => key.hash)))
      .digest("hex");
  }
  return hashes;
}

/** Avoid serial setup on model-changing PRs. This is only a scheduling hint:
 * unchanged inputs still require the real tool/content/origin validator.
 * Unreadable ancestry or deleted inputs conservatively keep all runners.
 * @internal
 */
export function cacheOnlyGroupsUnchanged(root: string, base: string) {
  try {
    const git = (...args: string[]) =>
      execFileSync("git", args, {
        cwd: root,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      });
    const changed = git("diff", "--name-only", "-z", base, "--")
      .split("\0")
      .filter(Boolean);
    if (git("diff", "--diff-filter=D", "--name-only", base, "--").trim())
      return false;
    const files = git("ls-files", "-z").split("\0").filter(Boolean);
    const selectInputs = prepareModelInputs(root, files);
    const inputs = new Set(
      cacheOnlyGroups
        .flatMap(verificationGroup)
        .flatMap((index) => selectInputs(verificationJob(index).model)),
    );
    return changed.every((path) => !inputs.has(path));
  } catch {
    return false;
  }
}

/** Fold complete cache hits into scope; a single missing part keeps its runner.
 * Restore is the existing content/tool/resource/origin validator, never a cache
 * service's hit flag. Only complete groups publish here; partial groups publish
 * on their original runner, avoiding duplicate inventories in Delivery.
 * @internal
 */
export async function scopeModelGroups(
  root: string,
  restore: (index: number) => Promise<unknown>,
) {
  assert(
    !existsSync(resolve(root, ".agents/verification/runs")),
    "Model scope requires fresh evidence",
  );
  const shards = [1, 2];
  const evidence = resolve(root, ".agents/model-scope/verification");
  await mkdir(evidence, { recursive: true });
  const copy = async (path: string) => {
    assert(
      /^\.agents\/verification\/(?:runs|resources)\/[\w.-]+\/(?:manifest|origin|resources)\.json$/.test(
        path,
      ),
      "Invalid scoped evidence path",
    );
    const target = resolve(
      evidence,
      path.slice(".agents/verification/".length),
    );
    await mkdir(resolve(target, ".."), { recursive: true });
    await copyFile(resolve(root, path), target);
  };
  for (const group of cacheOnlyGroups) {
    const indices = verificationGroup(group);
    for (const index of indices) await restore(index);
    if (
      indices.some(
        (index) =>
          !existsSync(
            resolve(
              root,
              `.agents/verification/runs/ci-shard-${index}-reused/manifest.json`,
            ),
          ),
      )
    ) {
      shards.push(group);
      continue;
    }
    for (const index of indices) {
      const directory = `.agents/verification/runs/ci-shard-${index}-reused`;
      const shard = JSON.parse(
        await readFile(resolve(root, directory, "manifest.json"), "utf8"),
      ) as { records: { path: string }[] };
      await copy(`${directory}/manifest.json`);
      await copy(`${directory}/origin.json`);
      for (const record of shard.records) await copy(record.path);
      await copy(
        `.agents/verification/resources/reused-${index}/resources.json`,
      );
    }
  }
  return { shards, evidence };
}

if (import.meta.main) {
  const [action] = process.argv.slice(2);
  assert(
    action === "candidate" || action === "key" || action === "restore",
    "Unknown model scope action",
  );
  assert(process.env.GITHUB_OUTPUT, "Missing GITHUB_OUTPUT");
  const root = resolve(import.meta.dir, "..");
  if (action === "candidate") {
    appendFileSync(
      process.env.GITHUB_OUTPUT,
      `candidate=${cacheOnlyGroupsUnchanged(root, process.env.HERDR_MODEL_SCOPE_BASE || "origin/main")}\n`,
    );
    process.exit(0);
  }
  const key = prepareModelCacheKeys(root);
  if (action === "key") {
    for (const [name, hash] of Object.entries(await scopeModelKeys(root, key)))
      appendFileSync(process.env.GITHUB_OUTPUT, `${name}=${hash}\n`);
  } else {
    const result = await scopeModelGroups(root, async (index) =>
      modelCache(root, "restore", index, await key(index)),
    );
    appendFileSync(
      process.env.GITHUB_OUTPUT,
      `shards=${JSON.stringify(result.shards)}\n`,
    );
  }
}
