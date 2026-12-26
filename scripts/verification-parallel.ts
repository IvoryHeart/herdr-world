import assert from "node:assert/strict";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { availableParallelism, totalmem } from "node:os";
import { pooledTlcWorkers } from "../quint/verification-sizing";
import { dirname, relative, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { verificationModels } from "../quint/models";
import { runVerificationPool } from "./verification-pool";
import {
  runVerificationProcess,
  runVerificationMetadata,
} from "./verification-process";
import {
  fingerprintInputs,
  validateEvidence,
  type VerificationManifest,
} from "./verification-evidence";
import {
  retainVerificationDiagnostics,
  sanitizeDiagnostic,
} from "./verification-diagnostics";
import execution from "../tools/quint/execution.json";
import { publishVerificationEvidence } from "./verification-publication";
import {
  localModelKeys,
  reuseModel,
  saveModel,
  type LocalModelKey,
} from "./verification-model-reuse";
import { modelToolIdentity } from "./verification-model-key";

type CaseEvidence = {
  model: string;
  path: string;
  manifest: VerificationManifest;
  elapsedMs: number;
  maxRSSBytes?: number;
  reused?: {
    hash: string;
    elapsedMs: number;
    savedAt: string;
    sourceRevision: string;
  };
};

/** Earlier runs kept beside a new one; each holds hundreds of megabytes. */
export const VERIFICATION_RUNS_KEPT = 4;

/**
 * Keep only the newest runs. Run directories are named by start time and
 * nothing reads an earlier run back, so older ones are only disk use; CI
 * uploads the current run before its runner disappears.
 */
export async function pruneVerificationRuns(
  runs: string,
  keep = VERIFICATION_RUNS_KEPT,
) {
  let names: string[];
  try {
    names = await readdir(runs);
  } catch {
    return [];
  }
  const dated = names.filter((name) => /^\d{4}-\d\d-\d\dT/.test(name)).sort();
  const old = dated.slice(0, Math.max(0, dated.length - keep));
  await Promise.all(
    old.map((name) =>
      rm(resolve(runs, name), { recursive: true, force: true }),
    ),
  );
  return old;
}

export async function aggregateVerificationEvidence(
  root: string,
  records: CaseEvidence[],
  expectedModels: readonly string[],
  workers: number,
) {
  assert(
    expectedModels.length > 0 &&
      new Set(expectedModels).size === expectedModels.length,
    "Invalid canonical model inventory",
  );
  assert.equal(
    records.length,
    expectedModels.length,
    "Missing canonical model evidence",
  );
  assert.deepEqual(
    records.map((record) => record.model).sort(),
    [...expectedModels].sort(),
    "Duplicate or omitted canonical models",
  );
  const first = records[0]!.manifest;
  for (const record of records) {
    await validateEvidence(root, record.manifest, 1);
    assert.deepEqual(
      record.manifest.results.map(
        (result) => (result as { name: string }).name,
      ),
      [record.model],
      "Mislabeled worker evidence",
    );
    assert.deepEqual(
      record.manifest.scope,
      { kind: "focused", models: [record.model] },
      "Worker evidence scope differs",
    );
    assert.deepEqual(
      record.manifest.sourceInputs,
      first.sourceInputs,
      "Workers used different source inputs",
    );
    assert.equal(
      record.manifest.sourceRevision,
      first.sourceRevision,
      "Workers used different source revisions",
    );
    assert.deepEqual(
      record.manifest.tools,
      first.tools,
      "Workers used different tool identities",
    );
  }
  const manifest: VerificationManifest = {
    ...first,
    scope: { kind: "full-parallel", models: [...expectedModels], workers },
    settings: {
      ...first.settings,
      replayTraces: Math.max(
        ...records.map((record) => record.manifest.settings.replayTraces),
      ),
    },
    commands: records.flatMap((record) =>
      record.manifest.commands.map((command) => ({
        ...command,
        label: `${record.model}:${command.label}`,
        log: `${dirname(record.path)}/${command.log}`,
      })),
    ),
    results: records.flatMap((record) => record.manifest.results),
    complete: true,
  };
  await validateEvidence(root, manifest, expectedModels.length);
  return manifest;
}

export async function runParallelVerification(
  root: string,
  signal: AbortSignal,
  options: {
    executeCase?: (model: string, signal: AbortSignal) => Promise<CaseEvidence>;
    readPeak?: () => Promise<string>;
    publish?: (path: string, data: string) => Promise<void>;
    /**
     * The local gate's per-model reuse. Every fresh pass is saved; with
     * `reuse`, a model whose CI content key is unchanged is not run again and
     * its last passing evidence is accounted instead. Omitted: no cache use.
     */
    modelCache?: {
      reuse: boolean;
      /** @internal Test seam: synthetic keys instead of CI's content keys. */
      keys?: (files: string[]) => Promise<Map<string, LocalModelKey>>;
    };
  } = {},
) {
  const began = performance.now();
  assert(
    Number.isSafeInteger(execution.workers) &&
      execution.workers > 0 &&
      execution.workers <= 4,
    "Invalid verification worker count",
  );
  assert(
    Number.isSafeInteger(execution.workerTimeoutMs) &&
      execution.workerTimeoutMs > 0 &&
      execution.workerTimeoutMs <= execution.runTimeoutMs &&
      Number.isSafeInteger(execution.runTimeoutMs) &&
      execution.runTimeoutMs <= 15 * 60_000 &&
      execution.runTimeoutMs <= execution.localRunTimeoutMs &&
      Number.isSafeInteger(execution.localRunTimeoutMs) &&
      execution.localRunTimeoutMs <= 60 * 60_000 &&
      execution.workerGraceMs >= 10_000,
    "Invalid verification execution deadlines",
  );
  const workers = Math.min(execution.workers, availableParallelism());
  const runs = resolve(root, ".agents/verification/runs");
  await pruneVerificationRuns(runs);
  const startedAt = new Date().toISOString();
  const output = resolve(
    runs,
    `${startedAt.replaceAll(":", "-")}-parallel-${randomUUID()}`,
  );
  await mkdir(output, { recursive: true });
  const revision = await runVerificationMetadata(["git", "rev-parse", "HEAD"], {
    cwd: root,
    signal,
  });
  const tracked = await runVerificationMetadata(["git", "ls-files", "-z"], {
    cwd: root,
    signal,
  });
  const trackedFiles = tracked.stdout.split("\0").filter(Boolean);
  const inputs = await fingerprintInputs(root, trackedFiles);
  const keys = !options.modelCache
    ? new Map<string, LocalModelKey>()
    : options.modelCache.keys
      ? await options.modelCache.keys(trackedFiles)
      : await localModelKeys(
          root,
          trackedFiles,
          verificationModels,
          modelToolIdentity(),
        );
  const remember = async (record: CaseEvidence) => {
    const key = keys.get(record.model);
    // A failed save only costs reuse next time, never this pass.
    if (options.modelCache && key)
      await saveModel(root, record, key, startedAt).catch((error) =>
        console.info(
          `${record.model}: not cached (${error instanceof Error ? error.message : "save failed"})`,
        ),
      );
    return record;
  };
  const reusedRecords: CaseEvidence[] = [];
  for (const model of verificationModels) {
    const key = keys.get(model);
    if (!options.modelCache?.reuse || !key) continue;
    try {
      reusedRecords.push(
        await reuseModel(root, model, key, {
          sourceRevision: revision.stdout.trim(),
          sourceInputs: inputs,
        }),
      );
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT")
        console.info(
          `${model}: runs in full (${error instanceof Error ? error.message.split("\n")[0] : "cached result refused"})`,
        );
    }
  }
  const reusedModels = new Set(reusedRecords.map((record) => record.model));
  const freshModels = verificationModels.filter(
    (model) => !reusedModels.has(model),
  );
  const progress: {
    model: string;
    complete: boolean;
    code?: number;
    elapsedMs?: number;
    manifest?: string;
  }[] = [];
  const initial = {
    schemaVersion: 1,
    scope: { kind: "full-parallel", models: [...verificationModels], workers },
    sourceRevision: revision.stdout.trim(),
    sourceInputs: inputs,
    complete: false,
    results: [],
    progress,
  };
  await writeFile(
    resolve(output, "manifest.json"),
    JSON.stringify(initial, null, 2),
  );
  for (const record of reusedRecords)
    progress.push({
      model: record.model,
      complete: true,
      manifest: record.path,
    });
  console.info(
    `Quint: ${verificationModels.length} cases, ${workers} isolated workers` +
      (options.modelCache
        ? `; ${reusedRecords.length} reused (inputs unchanged), ${freshModels.length} run`
        : ""),
  );
  for (const record of reusedRecords)
    console.info(
      `${record.model}: reused passing result of ${record.reused!.sourceRevision.slice(0, 12)} (${(record.reused!.elapsedMs / 1000).toFixed(1)}s then; model, adapter and covered code unchanged)`,
    );
  try {
    const fresh = await runVerificationPool(
      freshModels,
      workers,
      signal,
      async (model, workerSignal) => {
        const status = { model, complete: false } as (typeof progress)[number];
        progress.push(status);
        let log = "";
        try {
          if (options.executeCase) {
            const record = await options.executeCase(model, workerSignal);
            status.complete = true;
            return await remember(record);
          }
          const result = await runVerificationProcess(
            [process.execPath, resolve(root, "quint/run.ts"), "--case", model],
            {
              cwd: root,
              // Models run side by side: each takes one check at a time and
              // its share of the CPUs among the models that need a run,
              // unless the caller set counts.
              env: {
                ...process.env,
                HERDR_VERIFICATION_CONTROL_WORKERS:
                  process.env.HERDR_VERIFICATION_CONTROL_WORKERS || "1",
                HERDR_VERIFICATION_TLC_WORKERS:
                  process.env.HERDR_VERIFICATION_TLC_WORKERS ||
                  String(
                    pooledTlcWorkers(Math.min(workers, freshModels.length)),
                  ),
              },
              timeoutMs: execution.workerTimeoutMs,
              graceMs: execution.workerGraceMs,
              signal: workerSignal,
              onOutput: (text) => {
                log = (log + text.replaceAll(root, "<checkout>")).slice(-65536);
              },
            },
          );
          status.code = result.code;
          status.elapsedMs = result.elapsedMs;
          assert.equal(
            result.code,
            0,
            `${model} worker failed; see ${model}-worker.log`,
          );
          const match = result.stdout.match(
            /Evidence: (\.agents\/verification\/runs\/[a-zA-Z0-9_.-]+)/,
          );
          assert(match, `${model} worker omitted its evidence manifest`);
          assert(
            ![".", ".."].includes(match[1]!.split("/").slice(-1)[0]!),
            "Worker evidence directory escapes its run",
          );
          const path = `${match[1]!}/manifest.json`;
          const manifest = JSON.parse(
            await readFile(resolve(root, path), "utf8"),
          ) as VerificationManifest;
          await validateEvidence(root, manifest, 1);
          assert.equal(
            manifest.sourceRevision,
            initial.sourceRevision,
            "Source revision changed during parallel verification",
          );
          assert.deepEqual(
            manifest.sourceInputs,
            inputs,
            "Source inputs changed during parallel verification",
          );
          status.complete = true;
          status.manifest = path;
          console.info(
            `${model}: passed in ${(result.elapsedMs / 1000).toFixed(1)}s`,
          );
          return await remember({
            model,
            path,
            manifest,
            elapsedMs: result.elapsedMs,
            maxRSSBytes: result.maxRSSBytes,
          });
        } catch (error) {
          throw Object.assign(
            new Error(
              `${model}: ${error instanceof Error ? error.message : "Unknown worker failure"}`,
            ),
            { model },
          );
        } finally {
          await writeFile(resolve(output, `${model}-worker.log`), log);
        }
      },
    );
    const records = verificationModels.map(
      (model) =>
        fresh.find((record) => record.model === model) ??
        reusedRecords.find((record) => record.model === model)!,
    );
    const manifest = await aggregateVerificationEvidence(
      root,
      records,
      verificationModels,
      workers,
    );
    let cgroupPeakMemoryBytes: number | undefined;
    try {
      const value = Number(
        (
          await (options.readPeak?.() ??
            readFile("/sys/fs/cgroup/memory.peak", "utf8"))
        ).trim(),
      );
      if (Number.isSafeInteger(value) && value > 0)
        cgroupPeakMemoryBytes = value;
    } catch (error) {
      if (
        !["ENOENT", "EACCES"].includes(
          (error as NodeJS.ErrnoException).code ?? "",
        )
      )
        throw error;
    }
    manifest.execution = {
      workers,
      elapsedMs: Math.round(performance.now() - began),
      cases: records.map(({ model, elapsedMs, maxRSSBytes, reused }) => ({
        model,
        elapsedMs,
        maxRSSBytes,
        ...(reused ? { reused } : {}),
      })),
      resources: {
        availableCPUs: availableParallelism(),
        totalMemoryBytes: totalmem(),
        cgroupPeakMemoryBytes,
      },
    };
    await publishVerificationEvidence(
      resolve(output, "manifest.json"),
      manifest,
      signal,
      options.publish,
    );
    signal.throwIfAborted();
    console.info(
      `All ${verificationModels.length} canonical cases passed${reusedRecords.length ? ` (${reusedRecords.length} reused)` : ""} in ${(manifest.execution.elapsedMs / 1000).toFixed(1)}s; evidence: ${relative(root, output)}`,
    );
  } catch (error) {
    const model =
      error instanceof Error && "model" in error
        ? String(error.model)
        : "parallel-gate";
    const label = `${model}-worker`;
    const failure = {
      model,
      label,
      reason: sanitizeDiagnostic(
        error instanceof Error
          ? error.message
          : "Unknown parallel verification failure",
        root,
      ),
    };
    await writeFile(
      resolve(output, "run.failure.json"),
      JSON.stringify(failure, null, 2),
    );
    await writeFile(
      resolve(output, "manifest.json"),
      JSON.stringify({ ...initial, failure, progress }, null, 2),
    );
    const diagnostics = await retainVerificationDiagnostics(
      output,
      root,
      label,
    );
    console.error(`Diagnostics: ${relative(root, diagnostics)}`);
    throw error;
  }
}
