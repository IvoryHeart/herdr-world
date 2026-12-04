import { expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { coreLiveRequired } from "./ci-core-live";

test("only PRs changing core adapters or their live suites select real-core acceptance", () => {
  for (const path of [
    "server/src/herdr-core/runtime.ts",
    "server/src/herdr-core/harnesses.live.test.ts",
    "server/src/herdr-core/testing/scratch-core.ts",
  ]) {
    expect(coreLiveRequired("pull_request", [path])).toBe(true);
    for (const event of [
      "push",
      "schedule",
      "workflow_dispatch",
      "merge_group",
    ])
      expect(coreLiveRequired(event, [path])).toBe(false);
  }
  for (const paths of [
    [],
    ["docs/development.md"],
    ["server/src/world/snapshot.ts"],
    ["server/src/herdr-core-other/runtime.ts"],
  ])
    expect(coreLiveRequired("pull_request", paths)).toBe(false);
});

test("selection includes a core deletion even after a later unrelated commit", () => {
  const root = mkdtempSync(join(tmpdir(), "core-live-selection-"));
  const script = resolve(import.meta.dir, "ci-core-live.ts");
  const git = (...args: string[]) =>
    execFileSync(
      "git",
      ["-c", "user.name=Example", "-c", "user.email=dev@example.com", ...args],
      { cwd: root, encoding: "utf8" },
    ).trim();
  try {
    git("init", "-q");
    mkdirSync(join(root, "server/src/herdr-core"), { recursive: true });
    writeFileSync(join(root, "server/src/herdr-core/adapter.ts"), "example\n");
    git("add", ".");
    git("commit", "-qm", "baseline");
    const base = git("rev-parse", "HEAD");
    git("mv", "server/src/herdr-core/adapter.ts", "adapter.ts");
    git("commit", "-qm", "move adapter");
    writeFileSync(join(root, "README.md"), "example\n");
    git("add", ".");
    git("commit", "-qm", "docs");
    const output = join(root, "outputs");
    const child = Bun.spawnSync([process.execPath, script], {
      cwd: root,
      env: {
        ...process.env,
        GITHUB_EVENT_NAME: "pull_request",
        CORE_LIVE_BASE: base,
        CORE_LIVE_HEAD: git("rev-parse", "HEAD"),
        GITHUB_OUTPUT: output,
      },
    });
    expect(child.exitCode).toBe(0);
    expect(readFileSync(output, "utf8")).toBe("required=true\n");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("pinned live acceptance is required inside an existing runner, with retained evidence", () => {
  const ci = Bun.YAML.parse(
    readFileSync(
      new URL("../.github/workflows/ci.yml", import.meta.url),
      "utf8",
    ),
  ) as {
    jobs: Record<
      string,
      {
        outputs?: Record<string, string>;
        steps: Array<{
          id?: string;
          if?: string;
          run?: string;
          uses?: string;
          env?: Record<string, string>;
          with?: Record<string, string>;
          "continue-on-error"?: boolean;
        }>;
      }
    >;
  };
  expect(ci.jobs["validation-scope"]!.outputs?.core_live).toBe(
    "${{ steps.core-live.outputs.required || 'false' }}",
  );
  expect(
    ci.jobs["validation-scope"]!.steps.find((step) => step.id === "core-live"),
  ).toMatchObject({
    run: "bun scripts/ci-core-live.ts",
    env: {
      CORE_LIVE_BASE: "${{ github.event.pull_request.base.sha }}",
      CORE_LIVE_HEAD: "${{ github.event.pull_request.head.sha }}",
    },
  });
  const steps = ci.jobs["unit-tests"]!.steps;
  const live = steps.find((step) => step.id === "core-live")!;
  expect(live).toBeDefined();
  expect(live.if).toBe(
    "${{ !cancelled() && matrix.shard == 3 && needs.validation-scope.outputs.core_live == 'true' }}",
  );
  expect(live.run).toContain("set -o pipefail");
  expect(live.run).toContain(
    "bun scripts/herdr-core-smoke.ts --version=0.1.22",
  );
  expect(live.run).toContain("HERDR_WORLD_PWSH");
  expect(live["continue-on-error"]).toBeUndefined();
  expect(
    steps.find((step) =>
      step.run?.startsWith("bun scripts/ci-runner-results.ts record"),
    )?.env?.UNIT_RESULT,
  ).toContain("steps.core-live.outcome == 'failure'");
  expect(
    steps.some(
      (step) =>
        step.if ===
          "always() && matrix.shard == 3 && needs.validation-scope.outputs.core_live == 'true'" &&
        step.uses?.startsWith("actions/upload-artifact@") &&
        step.with?.path?.includes("herdr-core-release.json"),
    ),
  ).toBe(true);
});
