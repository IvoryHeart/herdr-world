import { execFileSync } from "node:child_process";
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { expect, test } from "bun:test";
import { verificationModels } from "../quint/models";
import {
  fingerprintInputs,
  type VerificationManifest,
} from "./verification-evidence";
import {
  currentModelTools,
  LOCAL_MODEL_CACHE,
  localModelKeys,
  type LocalModelKey,
} from "./verification-model-reuse";
import { modelContentKey } from "./verification-model-key";
import { prepareModelInputs } from "./ci-model-inputs";
import { verificationJobs } from "./ci-model-plan";
import { runParallelVerification } from "./verification-parallel";

const toolIdentity = {
  runtime: { node: "synthetic", java: "synthetic", bun: "synthetic" },
  java: "synthetic",
  platform: process.platform,
  arch: process.arch,
};

async function syntheticCheckout() {
  const root = await mkdtemp(resolve(tmpdir(), "synthetic-model-reuse-"));
  await writeFile(resolve(root, "input.ts"), "synthetic\n");
  const git = (...args: string[]) =>
    execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
  git("init", "-q");
  git("add", "input.ts");
  git(
    "-c",
    "user.name=Example",
    "-c",
    "user.email=example@example.invalid",
    "commit",
    "-qm",
    "synthetic",
  );
  return { root, revision: git("rev-parse", "HEAD") };
}

test("the local gate reuses each model's last pass only while its key is unchanged", async () => {
  const { root, revision } = await syntheticCheckout();
  try {
    let run = 0;
    let executed: string[] = [];
    // Dated case directories, so the runner's pruning removes old ones: reuse
    // must come from the cache's own copy, not from a pruned run.
    const executeCase = async (model: string) => {
      executed.push(model);
      const dir = `.agents/verification/runs/2026-01-01T00-00-00.000Z-case-${run}-${model}`;
      await mkdir(resolve(root, dir), { recursive: true });
      await writeFile(resolve(root, dir, "check.log"), "synthetic\n");
      const manifest: VerificationManifest = {
        schemaVersion: 1,
        scope: { kind: "focused", models: [model] },
        sourceRevision: revision,
        sourceInputs: await fingerprintInputs(root, ["input.ts"]),
        tools: currentModelTools(toolIdentity),
        settings: {
          backend: "tlc",
          seeds: [42, 73, 103],
          maxSteps: 25,
          samples: 500,
          replayTraces: 100,
        },
        commands: [
          { label: "check", args: [], code: 0, elapsedMs: 1, log: "check.log" },
        ],
        results: [{ name: model }],
        complete: true,
      };
      await writeFile(
        resolve(root, dir, "manifest.json"),
        JSON.stringify(manifest),
      );
      return { model, manifest, path: `${dir}/manifest.json`, elapsedMs: 5 };
    };
    let changed = "";
    const keys = async () => {
      const inputs = await fingerprintInputs(root, ["input.ts"]);
      return new Map<string, LocalModelKey>(
        verificationModels.map((model) => [
          model,
          {
            hash: `${model}${model === changed ? "-changed" : ""}`,
            inputs,
            toolIdentity,
          },
        ]),
      );
    };
    const gate = async (reuse = true) => {
      run++;
      executed = [];
      await runParallelVerification(root, new AbortController().signal, {
        executeCase,
        readPeak: async () => "1\n",
        modelCache: { reuse, keys },
      });
      const runs = resolve(root, ".agents/verification/runs");
      const name = (await readdir(runs))
        .filter((item) => item.includes("-parallel-"))
        .sort()
        .at(-1)!;
      return JSON.parse(
        await readFile(resolve(runs, name, "manifest.json"), "utf8"),
      ) as VerificationManifest;
    };

    // Nothing cached: every model runs and its pass is saved.
    await gate();
    expect(executed.sort()).toEqual([...verificationModels].sort());

    // Unchanged keys: no model runs; the aggregate is complete and says so.
    const reused = await gate();
    expect(executed).toEqual([]);
    expect(reused.complete).toBe(true);
    expect(reused.scope?.kind).toBe("full-parallel");
    expect(reused.results).toHaveLength(verificationModels.length);
    expect(
      reused.execution?.cases.every((item) => item.reused?.elapsedMs === 5),
    ).toBe(true);
    expect(
      reused.commands.every((command) =>
        command.log.startsWith(LOCAL_MODEL_CACHE),
      ),
    ).toBe(true);

    // One model's inputs change: only that model runs again, in full.
    changed = "browser-refresh";
    const one = await gate();
    expect(executed).toEqual(["browser-refresh"]);
    expect(
      one.execution?.cases.find((item) => item.model === "browser-refresh")
        ?.reused,
    ).toBeUndefined();

    // A covered file changes: its fingerprint differs from the cached closure.
    await writeFile(resolve(root, "input.ts"), "synthetic change\n");
    await gate();
    expect(executed.sort()).toEqual([...verificationModels].sort());

    // Damaged cached evidence is a miss, never a pass.
    const cached = resolve(
      root,
      LOCAL_MODEL_CACHE,
      "agent-move/evidence/manifest.json",
    );
    const manifest = JSON.parse(
      await readFile(cached, "utf8"),
    ) as VerificationManifest;
    manifest.commands[0]!.code = 2;
    await writeFile(cached, JSON.stringify(manifest));
    await gate();
    expect(executed).toEqual(["agent-move"]);

    // A fresh run ignores the cache and runs every model.
    await gate(false);
    expect(executed.sort()).toEqual([...verificationModels].sort());
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("a local model key is CI's content key for that model's job", async () => {
  // Exercise both real key builders over a closed synthetic checkout. Walking
  // and hashing the entire growing repository twice is not part of this
  // equality contract (closure selection has its own ci-model-inputs tests).
  const { root } = await syntheticCheckout();
  const sources = {
    "quint/run.ts": 'import "./browser-refresh"; import "./agent-move";',
    "quint/browser-refresh.qnt": 'import common.* from "./common"',
    "quint/common.qnt": "shared model",
    "quint/browser-refresh.ts": 'import "../server/refresh";',
    "server/refresh.ts": "export const refresh = 1;",
    "quint/agent-move.qnt": "unselected model",
    "quint/agent-move.ts": "export {};",
    "tools/quint/tlc-ci.json": '{"workers":4}',
  };
  const files = Object.keys(sources);
  try {
    for (const [path, source] of Object.entries(sources)) {
      await mkdir(resolve(root, path, ".."), { recursive: true });
      await writeFile(resolve(root, path), source);
    }
    const job = verificationJobs.find(
      (item) => item.model === "browser-refresh",
    )!;
    expect(job.part).toBe("full");
    const local = await localModelKeys(root, files, [job.model], toolIdentity);
    const ci = await modelContentKey(
      root,
      prepareModelInputs(root, files),
      job.model,
      job.part,
      toolIdentity,
    );
    expect(local.get(job.model)?.hash).toBe(ci.hash);
    expect(local.get(job.model)?.inputs).toEqual(ci.inputs);
    expect(
      ci.inputs.some((input) => input.path === "quint/browser-refresh.qnt"),
    ).toBe(true);
    expect(ci.inputs.map((input) => input.path)).toEqual(
      files.filter((path) => !path.includes("agent-move")).sort(),
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
