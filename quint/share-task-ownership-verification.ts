import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { ImplementationFault } from "./implementationMutation";
import {
  replayShareTask,
  replayShareTaskScenarios,
  type ShareTaskScenario,
  shareTaskScenarios,
} from "./share-task-ownership";

type Harness = {
  root: string;
  output: string;
  artifacts: string;
  command(
    label: string,
    args: string[],
    expectedViolation?: boolean,
  ): Promise<string>;
  mutate(fault?: ImplementationFault): Promise<string>;
};

const SEEDS = [42, 73, 103];
const SAMPLES = 2000;
const MODEL = "quint/share-task-ownership.qnt";

/** Each production fault and the scenario that must reject it. */
const productionControls: [ImplementationFault, ShareTaskScenario][] = [
  ["primary", "acceptRefusedWhileRunning"],
  ["share-one-run", "secondClaimRefused"],
];

/**
 * Share task ownership: the model's named runs, bounded random simulation
 * of its safety invariant, the compare-and-swap model control, and replay of
 * every named run through two Worlds' real commands, runs and writes, with
 * two production mutants (accept while a run is going, a second run) rejected.
 */
export async function runShareTaskVerification(h: Harness) {
  const started = performance.now();
  await h.command("share-task-ownership-types", ["typecheck", MODEL]);
  const scenarios = await h.command("share-task-ownership-scenarios", [
    "test",
    MODEL,
    "--backend",
    "typescript",
  ]);
  assert.match(
    scenarios,
    new RegExp(`${shareTaskScenarios.length} passing`),
    "share task scenarios did not all pass",
  );
  const simulate = (
    label: string,
    path: string,
    seed: number,
    broken = false,
  ) =>
    h.command(
      label,
      [
        "run",
        path,
        "--main",
        "share_task_ownership",
        "--backend",
        "typescript",
        "--seed",
        String(seed),
        "--max-samples",
        String(SAMPLES),
        "--max-steps",
        "20",
        "--invariant",
        "safety",
        "--verbosity",
        "1",
      ],
      broken,
    );
  for (const seed of SEEDS) {
    const log = await simulate(`share-task-ownership-seed${seed}`, MODEL, seed);
    assert.match(log, /No violation found/, `seed ${seed} found a violation`);
  }
  // Model control: a World that writes over a newer file.
  const source = await readFile(resolve(h.root, MODEL), "utf8");
  const guard = "pure val CAS = true";
  assert.equal(source.split(guard).length, 2, "CAS control changed");
  const file = "share-task-ownership-cas.qnt";
  await writeFile(
    resolve(h.output, file),
    source.replace(guard, "pure val CAS = false"),
  );
  await simulate(
    "share-task-ownership-cas-control",
    `${h.artifacts}/${file}`,
    42,
    true,
  );
  const controls = ["model-cas"];
  const replays = await replayShareTaskScenarios();
  assert.equal(replays.length, shareTaskScenarios.length);
  for (const [fault, scenario] of productionControls) {
    const mutant = (await import(await h.mutate(fault))) as {
      replayShareTask: typeof replayShareTask;
    };
    await assert.rejects(
      () => mutant.replayShareTask(scenario),
      new RegExp(`share-task\\.${scenario}`),
      `production control ${fault} survived`,
    );
    controls.push(`implementation-${fault}`);
  }
  return {
    name: "share-task-ownership",
    safety: "pass",
    scenarios: shareTaskScenarios.length,
    replayedScenarios: replays.length,
    traces: SEEDS.length * SAMPLES,
    seeds: SEEDS,
    controls,
    sampling:
      "bounded random simulation (2 people, 1 task, 8 file revisions, live run processes); not exhaustive",
    elapsedSeconds: (performance.now() - started) / 1000,
  };
}
