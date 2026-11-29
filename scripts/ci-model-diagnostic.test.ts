import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

type Step = {
  name?: string;
  run?: string;
  uses?: string;
  if?: string;
  "continue-on-error"?: boolean;
};
const workflow = Bun.YAML.parse(
  readFileSync(
    new URL(
      "../.github/workflows/behavioral-verification.yml",
      import.meta.url,
    ),
    "utf8",
  ),
) as { jobs: { shards: { env?: Record<string, string>; steps: Step[] } } };

test("the diagnostic runs once on group two after its models, including complete cache hits", () => {
  const job = workflow.jobs.shards;
  const diagnostic = job.steps.findIndex(
    (step) => step.run === "bun run verification:diagnostic-control",
  );
  const setup = job.steps.findIndex(
    (step) => step.run === "bun run verification:setup",
  );
  expect(diagnostic).toBeGreaterThan(setup);
  expect(diagnostic).toBeGreaterThan(
    job.steps.findIndex((step) => step.name?.startsWith("Run all accepted")),
  );
  expect(job.steps[diagnostic]!["continue-on-error"]).toBeUndefined();
  // Evaluate the workflow's small Boolean expressions, not a second copy of
  // the owner/setup decision. Every cache-hit and optional-control state runs.
  for (const dispatch of [false, true])
    for (const requested of [false, true])
      for (const reused of [false, true]) {
        const owners: number[] = [];
        for (const shard of [1, 2, 3, 4]) {
          const evaluate = (condition = "true", diagnostic = "false") =>
            Boolean(
              new Function(
                "shard",
                "event",
                "requested",
                "reused",
                "diagnostic",
                `return (${condition
                  .replace(/^\$\{\{\s*|\s*\}\}$/g, "")
                  .replaceAll("matrix.shard", "shard")
                  .replaceAll("github.event_name", "event")
                  .replaceAll("inputs.diagnostic-control", "requested")
                  .replaceAll("steps.reuse.outputs.reused", "reused")
                  .replaceAll("env.HERDR_CI_MODEL_DIAGNOSTIC", "diagnostic")})`,
              )(
                shard,
                dispatch ? "workflow_dispatch" : "pull_request",
                requested,
                String(reused),
                diagnostic,
              ),
            );
          const enabled = String(evaluate(job.env?.HERDR_CI_MODEL_DIAGNOSTIC));
          const selected = (step: Step) => evaluate(step.if, enabled);
          if (selected(job.steps[diagnostic]!)) {
            owners.push(shard);
            expect(selected(job.steps[setup]!)).toBe(true);
            expect(
              selected(
                job.steps.find(
                  (step) => step.run === "bun install --frozen-lockfile",
                )!,
              ),
            ).toBe(true);
            expect(
              selected(
                job.steps.find((step) =>
                  step.uses?.startsWith("actions/cache@"),
                )!,
              ),
            ).toBe(true);
          }
          // A missing part always sets up and runs, even with diagnostics off.
          if (!reused) expect(selected(job.steps[setup]!)).toBe(true);
        }
        expect(owners).toEqual(dispatch || requested ? [2] : []);
      }
});
