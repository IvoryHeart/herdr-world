import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

type Job = {
  needs?: string | string[];
  if?: string;
  uses?: string;
  strategy?: { "fail-fast"?: boolean };
  steps?: {
    name?: string;
    run?: string;
    uses?: string;
    if?: string;
    "continue-on-error"?: boolean;
    env?: Record<string, string>;
    with?: Record<string, unknown>;
  }[];
};
const workflow = (path: string): { jobs: Record<string, Job> } =>
  Bun.YAML.parse(readFileSync(join(import.meta.dir, "..", path), "utf8")) as {
    jobs: Record<string, Job>;
  };
const ci = workflow(".github/workflows/ci.yml");

test("Delivery waits on every required current-run job, including all reusable matrix leaves", () => {
  // GitHub starts an always() job only AFTER all needs are terminal. The parent
  // CI run cannot complete until Delivery exits; waiting on it would deadlock.
  expect(ci.jobs.delivery.needs).toEqual([
    "validation-scope",
    "static",
    "unit-tests",
    "world-browser",
    "behavioral",
  ]);
  expect(ci.jobs.delivery.if).toBe(
    "always() && needs.validation-scope.result != 'skipped'",
  );
  expect(ci.jobs["unit-tests"].strategy?.["fail-fast"]).toBe(false);
  for (const id of ["world-browser", "behavioral"]) {
    const child = workflow(ci.jobs[id].uses!);
    const matrices = Object.values(child.jobs).filter((job) => job.strategy);
    expect(matrices.length).toBeGreaterThan(0);
    for (const matrix of matrices)
      expect(matrix.strategy?.["fail-fast"]).toBe(false);
  }
  // Checkout and artifact downloads default to this immutable event/run. No
  // branch checkout, another run's artifacts, or API timing snapshot owns a verdict.
  for (const step of ci.jobs.delivery.steps!) {
    if (step.uses?.startsWith("actions/checkout@"))
      expect(step.with?.ref).toBeUndefined();
    if (step.uses?.startsWith("actions/download-artifact@")) {
      expect(step.with?.["run-id"]).toBeUndefined();
      expect(step.with?.["github-token"]).toBeUndefined();
    }
  }
});

test("only completed dependency and lane receipts own the verdict; timing cannot turn a pending snapshot red", () => {
  const steps = ci.jobs.delivery.steps!;
  const verdicts = steps.filter(
    (step) => step.run === "bun scripts/ci-delivery-result.ts",
  );
  expect(verdicts).toHaveLength(2);
  for (const step of verdicts) {
    expect(step["continue-on-error"]).toBeUndefined();
    for (const [name, result] of Object.entries({
      SCOPE_RESULT: "${{ needs.validation-scope.result }}",
      COMBINED_RESULT: "${{ needs.unit-tests.result }}",
      WORLD_RESULT: "${{ needs.world-browser.result }}",
      BEHAVIORAL_RESULT: "${{ needs.behavioral.result }}",
      DESCRIPTION_RESULT: "${{ steps.description.outcome || 'skipped' }}",
      UNIT_RESULT: "${{ steps.runner-results.outputs.unit || 'skipped' }}",
      WEB_RESULT: "${{ steps.runner-results.outputs.web || 'skipped' }}",
      SECURITY_RESULT:
        "${{ needs.validation-scope.outputs.mode == 'docs' && needs.static.result || steps.runner-results.outputs.security || 'skipped' }}",
      STATIC_RESULT:
        "${{ needs.validation-scope.outputs.mode == 'docs' && needs.static.result || steps.runner-results.outputs.static || 'skipped' }}",
    }))
      expect(step.env?.[name]).toBe(result);
  }
  const reporter = steps.find(
    (step) => step.run === "bun scripts/ci-run-timing.ts",
  )!;
  expect(reporter.if).toBe("always()");
  expect(reporter["continue-on-error"]).toBe(true);
  expect(steps.indexOf(reporter)).toBeGreaterThan(steps.indexOf(verdicts[1]));
});
