import { expect, test } from "bun:test";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { scopeModelGroups, scopeModelKeys } from "./ci-model-scope";
import { modelGroupKey } from "./ci-model-groups";
import { prepareModelCacheKeys } from "./ci-model-cache";
import { verificationGroup } from "./ci-model-plan";

test.each([[], [3], [4], [3, 4]].map((hits) => ({ hits })))(
  "only complete validated groups leave the runner matrix: %j",
  async ({ hits }) => {
    const root = await mkdtemp(resolve(tmpdir(), "model-scope-"));
    const restored: number[] = [];
    const write = async (path: string, data: unknown) => {
      await mkdir(resolve(root, path, ".."), { recursive: true });
      await writeFile(resolve(root, path), JSON.stringify(data));
    };
    try {
      const result = await scopeModelGroups(root, async (index) => {
        restored.push(index);
        // A partial group must stay on a runner, including its valid parts.
        const group = [3, 4].find((group) =>
          verificationGroup(group).includes(index),
        )!;
        if (!hits.includes(group) && index === verificationGroup(group)[0])
          return;
        const directory = `.agents/verification/runs/ci-shard-${index}-reused`;
        await write(`${directory}/manifest.json`, {
          records: [
            { path: `.agents/verification/runs/case-${index}/manifest.json` },
          ],
        });
        await write(`${directory}/origin.json`, { index });
        await write(`.agents/verification/runs/case-${index}/manifest.json`, {
          index,
        });
        await write(
          `.agents/verification/resources/reused-${index}/resources.json`,
          { index },
        );
      });
      expect(restored).toEqual([3, 4].flatMap(verificationGroup));
      expect(result.shards).toEqual([
        1,
        2,
        ...[3, 4].filter((group) => !hits.includes(group)),
      ]);
      const files = [
        ...new Bun.Glob("**/*.json").scanSync({ cwd: result.evidence }),
      ];
      expect(files).toHaveLength(hits.flatMap(verificationGroup).length * 4);
      for (const index of hits.flatMap(verificationGroup)) {
        expect(
          JSON.parse(
            await readFile(
              resolve(
                result.evidence,
                `runs/ci-shard-${index}-reused/origin.json`,
              ),
              "utf8",
            ),
          ),
        ).toEqual({ index });
      }
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
);

test("publication errors fail scope instead of silently omitting a runner", async () => {
  const root = await mkdtemp(resolve(tmpdir(), "model-scope-failure-"));
  try {
    await expect(
      scopeModelGroups(root, async () => {
        throw new Error("write failed");
      }),
    ).rejects.toThrow("write failed");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("old restore files cannot stand in for current cache validation", async () => {
  const root = await mkdtemp(resolve(tmpdir(), "model-scope-stale-"));
  try {
    await mkdir(resolve(root, ".agents/verification/runs"), {
      recursive: true,
    });
    let calls = 0;
    await expect(
      scopeModelGroups(root, async () => {
        calls++;
      }),
    ).rejects.toThrow("fresh evidence");
    expect(calls).toBe(0);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("scope keys remain compatible with the original model-group cache producer", async () => {
  const root = resolve(import.meta.dir, "..");
  // Both production entry points still compute their own group hashes from
  // real model inputs/tools. Prepare the same immutable graph once, rather
  // than starting three processes and scanning the entire checkout three times.
  const key = prepareModelCacheKeys(root);
  const scoped = await scopeModelKeys(root, key);
  expect(Object.keys(scoped)).toEqual(["hash3", "hash4"]);
  for (const group of [3, 4]) {
    const original = await modelGroupKey(root, group, key);
    expect(scoped[`hash${group}`]).toBe(original);
  }
});
