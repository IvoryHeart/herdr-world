import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

type Step = {
  id?: string;
  name?: string;
  run?: string;
  if?: string;
  env?: Record<string, string>;
};
const workflow = Bun.YAML.parse(
  readFileSync(".github/workflows/ci.yml", "utf8"),
) as {
  on: { workflow_dispatch: { inputs: Record<string, unknown> } };
  jobs: Record<
    string,
    { needs?: string; steps: Step[]; "timeout-minutes"?: string }
  >;
};

test("merge history and size fail before heavy fan-out; bounded comparisons supplement ordinary units once", () => {
  const scope = workflow.jobs["validation-scope"]!;
  const preflight = scope.steps.findIndex(
    (step) =>
      step.name === "Check merge history and source size before fan-out",
  );
  expect(preflight).toBeGreaterThan(
    scope.steps.findIndex((step) => step.id === "scope"),
  );
  expect(scope.steps[preflight]?.run).toContain("git merge-base");
  expect(scope.steps[preflight]?.run).toContain("bun run check:size");
  expect(scope.steps[preflight]?.env?.HERDR_WORLD_RATCHET_TARGET).toContain(
    "format('{0}^1', github.sha)",
  );
  const job = workflow.jobs["unit-tests"]!;
  expect(job.needs).toBe("validation-scope");
  const ordinary = job.steps.findIndex((step) => step.id === "units");
  const comparison = job.steps.findIndex((step) => step.id === "comparison");
  expect(job.steps[ordinary]?.if).toBeUndefined();
  expect(job.steps[ordinary]?.run).toBe(
    "bun scripts/ci-tests.ts unit ${{ matrix.shard }}/4",
  );
  expect(comparison).toBeGreaterThan(ordinary);
  expect(job.steps[comparison]?.run).toBe(
    "bun scripts/ci-unit-comparison.ts run boundaries --partition=${{ matrix.shard }}/4",
  );
  const selected = new Function(
    "matrix",
    "needs",
    "inputs",
    "github",
    `return (${job.steps[comparison]!.if!.replace(/needs\.([\w-]+)/g, 'needs["$1"]')});`,
  );
  for (const event_name of ["pull_request", "merge_group", "workflow_dispatch"])
    for (const required of ["true", "false"])
      for (const stress of [false, true])
        expect(
          [1, 2, 3, 4].filter((shard) =>
            selected(
              { shard },
              {
                "validation-scope": { outputs: { unit_comparison: required } },
              },
              { unit_stress: stress },
              { event_name },
            ),
          ),
        ).toEqual(
          required === "true" && !(event_name === "workflow_dispatch" && stress)
            ? [1, 2, 3, 4]
            : [],
        );
});

test("exhaustive unit stress is explicit manual-only work and cannot mask ordinary, boundary or core live failures", () => {
  expect(workflow.on.workflow_dispatch.inputs.unit_stress).toEqual({
    description:
      "Run twenty full-pool serial/parallel comparisons (expensive, manual only)",
    type: "boolean",
    default: false,
  });
  const job = workflow.jobs["unit-tests"]!;
  const stress = job.steps.find((step) => step.id === "stress")!;
  expect(stress.run).toBe(
    "bun scripts/ci-unit-comparison.ts run ${{ matrix.shard }}/4 --exhaustive",
  );
  const selected = new Function("github", "inputs", `return (${stress.if});`);
  for (const event_name of [
    "pull_request",
    "merge_group",
    "push",
    "workflow_dispatch",
  ])
    for (const unit_stress of [false, true])
      expect(selected({ event_name }, { unit_stress })).toBe(
        event_name === "workflow_dispatch" && unit_stress,
      );
  expect(job["timeout-minutes"]).toContain(
    "github.event_name == 'workflow_dispatch' && inputs.unit_stress",
  );
  const receipt = job.steps.find(
    (step) => step.name === "Record independent lane results",
  )!;
  const verdict = new Function(
    "steps",
    `return (${receipt.env!.UNIT_RESULT!.slice(3, -2).replace(/steps\.([\w-]+)/g, 'steps["$1"]')});`,
  );
  for (const units of ["success", "failure", "cancelled", "skipped"])
    for (const comparison of ["success", "failure", "cancelled", "skipped"])
      for (const stress of ["success", "failure", "cancelled", "skipped"])
        for (const coreLive of ["success", "failure", "cancelled", "skipped"])
          expect(
            verdict({
              units: { outcome: units },
              comparison: { outcome: comparison },
              stress: { outcome: stress },
              "core-live": { outcome: coreLive },
            }),
          ).toBe(
            [units, comparison, stress, coreLive].includes("failure")
              ? "failure"
              : [units, comparison, stress, coreLive].includes("cancelled")
                ? "cancelled"
                : units,
          );
});
