import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { ImplementationFault } from "./implementationMutation";
import type { verificationModels } from "./models";

/** What the gate gives a composed model (`quint/run.ts`). */
export type ShareVerificationHarness = {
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

/** One of the share's models: its scenarios, bounds and controls. */
export type ShareModel<Scenario extends string> = {
  name: (typeof verificationModels)[number];
  scenarios: readonly Scenario[];
  maxSteps: number;
  /** Each model control: the line replaced, which must break safety. */
  modelControls: { name: string; guard: string; broken: string }[];
  /** Each production fault and the scenario that must reject it. */
  productionControls: [ImplementationFault, Scenario][];
  /** The error a failing replay of a scenario names. */
  mismatch(scenario: Scenario): string;
  replay(scenario: Scenario): Promise<unknown>;
  /** The same replay from a bundle holding a production fault. */
  replayFrom(bundle: unknown): (scenario: Scenario) => Promise<unknown>;
  /** What the sampling covers, in plain words. */
  sampling: string;
};

const SEEDS = [42, 73, 103];
const SAMPLES = 2000;

/**
 * Verify one of the share's models: its named runs, bounded random
 * simulation of its safety invariant, the model controls, and replay of
 * every named run through two Worlds' real commands and compare-and-swap
 * writes, with each production mutant rejected.
 */
export async function runShareVerification<Scenario extends string>(
  h: ShareVerificationHarness,
  model: ShareModel<Scenario>,
) {
  const started = performance.now();
  const { name } = model;
  const path = `quint/${name}.qnt`;
  await h.command(`${name}-types`, ["typecheck", path]);
  const passed = await h.command(`${name}-scenarios`, [
    "test",
    path,
    "--backend",
    "typescript",
  ]);
  assert.match(
    passed,
    new RegExp(`${model.scenarios.length} passing`),
    `${name} scenarios did not all pass`,
  );
  const simulate = (
    label: string,
    file: string,
    seed: number,
    broken = false,
  ) =>
    h.command(
      label,
      [
        "run",
        file,
        "--main",
        name.replaceAll("-", "_"),
        "--backend",
        "typescript",
        "--seed",
        String(seed),
        "--max-samples",
        String(SAMPLES),
        "--max-steps",
        String(model.maxSteps),
        "--invariant",
        "safety",
        "--verbosity",
        "1",
      ],
      broken,
    );
  for (const seed of SEEDS) {
    const log = await simulate(`${name}-seed${seed}`, path, seed);
    assert.match(log, /No violation found/, `seed ${seed} found a violation`);
  }
  const controls: string[] = [];
  const source = await readFile(resolve(h.root, path), "utf8");
  for (const control of model.modelControls) {
    assert.equal(
      source.split(control.guard).length,
      2,
      `${control.name} control changed`,
    );
    const file = `${name}-${control.name}.qnt`;
    await writeFile(
      resolve(h.output, file),
      source.replace(control.guard, control.broken),
    );
    await simulate(
      `${name}-${control.name}-control`,
      `${h.artifacts}/${file}`,
      42,
      true,
    );
    controls.push(`model-${control.name}`);
  }
  for (const scenario of model.scenarios) await model.replay(scenario);
  for (const [fault, scenario] of model.productionControls) {
    const mutant = model.replayFrom(await import(await h.mutate(fault)));
    await assert.rejects(
      () => mutant(scenario),
      new RegExp(model.mismatch(scenario).replace(".", "\\.")),
      `production control ${fault} survived`,
    );
    controls.push(`implementation-${fault}`);
  }
  return {
    name,
    safety: "pass",
    scenarios: model.scenarios.length,
    replayedScenarios: model.scenarios.length,
    traces: SEEDS.length * SAMPLES,
    seeds: SEEDS,
    controls,
    sampling: `bounded random simulation (${model.sampling}); not exhaustive`,
    elapsedSeconds: (performance.now() - started) / 1000,
  };
}
