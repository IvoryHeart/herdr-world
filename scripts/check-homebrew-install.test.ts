import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

test("published Homebrew acceptance executes README and the running upgrade contract", () => {
  const result = Bun.spawnSync(
    [
      "python3",
      "-B",
      "-m",
      "unittest",
      "discover",
      "-s",
      "scripts/homebrew-install",
      "-p",
      "*_test.py",
    ],
    { stdout: "pipe", stderr: "pipe" },
  );
  expect(result.stderr.toString()).toContain("Ran 3 tests");
  expect(result.exitCode, result.stderr.toString()).toBe(0);
});

test("native published checks cover both Macs and both Linux architectures", () => {
  const workflow: any = Bun.YAML.parse(
    readFileSync(".github/workflows/homebrew-install.yml", "utf8"),
  );
  expect(workflow.on).toHaveProperty("pull_request");
  expect(workflow.on).toHaveProperty("workflow_dispatch");
  const job = workflow.jobs.install;
  expect(job.strategy.matrix.runner).toEqual([
    "macos-15",
    "macos-15-intel",
    "ubuntu-24.04",
    "ubuntu-24.04-arm",
  ]);
  expect(
    job.steps.some((step: any) =>
      step.run?.includes("scripts/check-homebrew-install.py --disposable-host"),
    ),
  ).toBe(true);
  expect(job["continue-on-error"]).toBeUndefined();
});

test("candidate and tap acceptance retain both conflicting formulas and explicit trust", () => {
  const candidate: any = Bun.YAML.parse(
    readFileSync(".github/workflows/release-candidate.yml", "utf8"),
  );
  const smoke = candidate.jobs["homebrew-smoke"].steps.find(
    (step: any) =>
      step.name ===
      "Install the candidate archive through Homebrew before publication",
  );
  expect(smoke.env.GH_TOKEN).toBe("${{ github.token }}");
  for (const source of [
    smoke.run,
    readFileSync("scripts/homebrew-tap-workflow.yml", "utf8"),
  ]) {
    for (const formula of [
      "Formula/herdr-world.rb",
      "Formula/herdr-world-rc.rb",
    ])
      expect(source).toContain(formula);
    expect(source).toContain(
      'brew trust --formula "$tap/herdr-world" "$tap/herdr-world-rc"',
    );
    expect(
      source.indexOf(
        'brew trust --formula "$tap/herdr-world" "$tap/herdr-world-rc"',
      ),
    ).toBeLessThan(source.indexOf("brew install --formula"));
    expect(source).not.toContain("HOMEBREW_NO_REQUIRE_TAP_TRUST");
  }
});
