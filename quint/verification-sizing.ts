import { readFile, writeFile } from "node:fs/promises";
import { availableParallelism, totalmem } from "node:os";
import { resolve } from "node:path";

const GIB = 1024 ** 3;
/** Left for the machine itself before any check is counted. */
const RESERVED_BYTES = 4 * GIB;
/** One check: TLC's 1 GiB heap, its Apalache server and Node, with headroom. */
const CHECK_BYTES = 2 * GIB;
const MAX_CHECKS = 4;

/** @internal exported for its tests */
export type LocalSizing = { checks: number; tlcWorkers: number };

/**
 * How a focused local model run uses this machine: how many of a model's
 * exhaustive checks run at once, and how many TLC workers each gets.
 * Checks are bounded by memory as well as CPUs, so a smaller machine runs
 * fewer at once instead of running out of memory; workers share the CPUs
 * among the checks. At least one of each, never more than four checks.
 * @internal exported for its tests
 */
export function localSizing(
  cpus = availableParallelism(),
  memoryBytes = totalmem(),
): LocalSizing {
  const byMemory = Math.floor((memoryBytes - RESERVED_BYTES) / CHECK_BYTES);
  const checks = Math.max(
    1,
    Math.min(MAX_CHECKS, Math.floor(cpus / 2), byMemory),
  );
  return { checks, tlcWorkers: Math.max(1, Math.floor(cpus / checks)) };
}

/**
 * TLC workers for each model when the canonical gate already runs `models`
 * at once: the CPUs are shared among those models, one check at a time each,
 * so memory grows only with the models running.
 */
export function pooledTlcWorkers(
  models: number,
  cpus = availableParallelism(),
) {
  return Math.max(1, Math.floor(cpus / Math.max(1, models)));
}

/** @internal A positive whole-number override from the environment, if set. */
export function workerOverride(value: string | undefined): number | undefined {
  if (value === undefined || value === "") return undefined;
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1)
    throw new Error(`Invalid verification worker count: ${value}`);
  return parsed;
}

/**
 * One model run's checks at once and TLC configuration. CI uses its fixed
 * `tlc-ci.json` and one check at a time unless told otherwise. Locally the
 * counts come from the environment (the canonical gate and the resource
 * command set them) or from this machine, and `write` puts `tlc.json` with
 * this run's worker count into the run folder.
 */
export function tlcRunSettings(
  root: string,
  output: string,
  env: Record<string, string | undefined> = process.env,
) {
  const ci = env.HERDR_VERIFICATION_MODEL_CI === "1";
  const sizing = ci ? { checks: 1, tlcWorkers: 1 } : localSizing();
  const checks =
    workerOverride(env.HERDR_VERIFICATION_CONTROL_WORKERS) ?? sizing.checks;
  const tlcWorkers =
    workerOverride(env.HERDR_VERIFICATION_TLC_WORKERS) ?? sizing.tlcWorkers;
  const config = ci
    ? resolve(root, "tools/quint/tlc-ci.json")
    : resolve(output, "tlc-local.json");
  return {
    checks,
    config,
    async write() {
      if (ci) return;
      const base = JSON.parse(
        await readFile(resolve(root, "tools/quint/tlc.json"), "utf8"),
      );
      await writeFile(config, JSON.stringify({ ...base, workers: tlcWorkers }));
      console.log(
        `Local sizing: ${checks} check(s) at once, ${tlcWorkers} TLC worker(s) each`,
      );
    },
  };
}
