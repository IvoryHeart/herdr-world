import { expect, test } from "bun:test";
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  assertUnitComparison,
  unitComparisonRequired,
  UNIT_COMPARISON_RUNS,
  unitBoundarySuites,
  unitComparisonFiles,
  unitComparisonPasses,
} from "./ci-unit-comparison";
import {
  REAL_COMPARISON_TIMEOUT,
  REAL_COMPARISON_TITLE,
  realComparison,
} from "./ci-unit-comparison.fixture";
import type { ValidationSelection } from "./validation-scope";

function junit(cases: Array<{ name: string; status?: "fail" | "skip" }>) {
  return `<testsuites tests="${cases.length}" failures="${cases.filter((item) => item.status === "fail").length}">${cases.map(({ name, status }) => `<testsuite file="scripts/example.test.ts" time="1"><testcase name="${name}" file="scripts/example.test.ts">${status === "fail" ? "<failure/>" : status === "skip" ? "<skipped/>" : ""}</testcase></testsuite>`).join("")}</testsuites>`;
}

test("comparison preserves the multiset of cases and skips, and rejects any new first-pass failure", () => {
  const baseline = junit([
    { name: "a" },
    { name: "b", status: "fail" },
    { name: "c", status: "skip" },
  ]);
  expect(assertUnitComparison(baseline, baseline)).toBe(3);
  expect(
    assertUnitComparison(
      baseline,
      junit([{ name: "c", status: "skip" }, { name: "a" }, { name: "b" }]),
    ),
  ).toBe(3);
  expect(() =>
    assertUnitComparison(
      baseline,
      junit([
        { name: "a", status: "fail" },
        { name: "b" },
        { name: "c", status: "skip" },
      ]),
    ),
  ).toThrow("New parallel unit failure");
  for (const changed of [
    [{ name: "a" }, { name: "b" }],
    [
      { name: "a" },
      { name: "b" },
      { name: "renamed", status: "skip" as const },
    ],
    [
      { name: "a" },
      { name: "b" },
      { name: "c", status: "skip" as const },
      { name: "extra" },
    ],
  ])
    expect(() => assertUnitComparison(baseline, junit(changed))).toThrow(
      "inventory",
    );
  expect(() =>
    assertUnitComparison(
      baseline,
      junit([
        { name: "a", status: "skip" },
        { name: "b" },
        { name: "c", status: "skip" },
      ]),
    ),
  ).toThrow("skips");
  expect(() =>
    assertUnitComparison(
      junit([{ name: "same" }, { name: "same", status: "fail" }]),
      junit([
        { name: "same", status: "fail" },
        { name: "same", status: "fail" },
      ]),
    ),
  ).toThrow("New parallel unit failure");
});

test("a truncated report, loader error, mismatched totals or empty inventory cannot prove comparison", () => {
  const good = junit([{ name: "case" }]);
  for (const bad of [
    good.replace("</testsuites>", ""),
    good.replace('tests="1"', 'tests="2"'),
    good.replace('failures="0"', 'failures="1"'),
    good.replace("<testsuites ", '<testsuites errors="1" '),
    junit([]),
  ])
    expect(() => assertUnitComparison(good, bad)).toThrow();
});

test("four pair partitions retain all twenty complete comparisons exactly once", () => {
  const partitions = [1, 2, 3, 4].map((shard) =>
    unitComparisonPasses(`${shard}/4`),
  );
  expect(partitions.map((passes) => passes.length)).toEqual([5, 5, 5, 5]);
  expect(partitions.flat()).toEqual(unitComparisonPasses());
  expect(partitions.flat()).toEqual(
    Array.from({ length: 20 }, (_, index) => index + 1),
  );
  for (const invalid of ["", "0/4", "5/4", "1/3", "1/2", "1/4extra"])
    expect(() => unitComparisonPasses(invalid)).toThrow(
      "Invalid comparison partition",
    );
});

test("scheduler inputs require twenty comparisons; ordinary test and product changes do not", () => {
  expect(UNIT_COMPARISON_RUNS).toBe(20);
  for (const path of [
    ".github/workflows/ci.yml",
    "scripts/ci-tests.ts",
    "scripts/run-tests.ts",
    "scripts/ci-unit-shards.ts",
    "scripts/ci-unit-timings.json",
    "scripts/ci-unit-timings.ts",
    "scripts/ci-unit-comparison.ts",
  ])
    expect(unitComparisonRequired(["README.md", path])).toBe(true);
  expect(
    unitComparisonRequired([
      "scripts/ci-unit-comparison.test.ts",
      "server/src/example.ts",
      "README.md",
    ]),
  ).toBe(false);
  expect(unitComparisonRequired([".github/workflows/ci.yml"], false)).toBe(
    false,
  );
  expect(
    unitComparisonRequired(
      [".github/workflows/ci.yml", "scripts/ci-unit-shards.ts"],
      false,
    ),
  ).toBe(true);
});

test("blocking comparison selects only affected repaired boundaries, without changing the ordinary unit selection", () => {
  const unit = ["scripts/unrelated.test.ts", ...unitBoundarySuites].reverse();
  const selection = { unit } as ValidationSelection;
  const before = [...unit];
  expect(new Set(unitBoundarySuites).size).toBe(unitBoundarySuites.length);
  expect(unitComparisonFiles(selection)).toEqual(
    [...unitBoundarySuites].reverse(),
  );
  expect(selection.unit).toEqual(before);
  expect(
    unitComparisonFiles({
      unit: [unitBoundarySuites[0]!, "scripts/unrelated.test.ts"],
    } as ValidationSelection),
  ).toEqual([unitBoundarySuites[0]!]);
  expect(
    unitComparisonFiles({
      unit: ["scripts/unrelated.test.ts"],
    } as ValidationSelection),
  ).toEqual([]);
});

test("comparison selection uses the immutable event diff and fails closed when that diff is unavailable", () => {
  const root = mkdtempSync(join(tmpdir(), "unit-comparison-scope-"));
  const git = (...args: string[]) => {
    const result = Bun.spawnSync(["git", ...args], {
      cwd: root,
      stdout: "pipe",
      stderr: "pipe",
    });
    expect(result.exitCode, result.stderr.toString()).toBe(0);
    return result.stdout.toString().trim();
  };
  const commit = () => {
    git("add", ".");
    git(
      "-c",
      "user.name=Fixture",
      "-c",
      "user.email=fixture@example.test",
      "commit",
      "-qm",
      "fixture",
    );
  };
  try {
    git("init", "-q", "-b", "fixture");
    mkdirSync(join(root, "scripts"));
    mkdirSync(join(root, ".github/workflows"), { recursive: true });
    const workflow = (shards: string, staticCommand: string) =>
      `jobs:\n  unit-tests:\n    strategy:\n      matrix:\n        shard: ${shards}\n  static:\n    steps:\n      - run: ${staticCommand}\n`;
    const workflowPath = join(root, ".github/workflows/ci.yml");
    writeFileSync(workflowPath, workflow("[1, 2]", "original"));
    writeFileSync(join(root, "README.md"), "initial");
    commit();
    const base = git("rev-parse", "HEAD");
    git("update-ref", "refs/remotes/origin/main", base);
    const output = join(root, "outputs");
    const run = (event: string, revision = base) => {
      writeFileSync(output, "");
      return Bun.spawnSync(
        [
          process.execPath,
          join(import.meta.dir, "ci-unit-comparison.ts"),
          "required",
        ],
        {
          cwd: root,
          env: {
            ...process.env,
            GITHUB_EVENT_NAME: event,
            UNIT_COMPARISON_BASE: revision,
            GITHUB_OUTPUT: output,
          },
          stdout: "pipe",
          stderr: "pipe",
        },
      );
    };
    writeFileSync(join(root, "README.md"), "ordinary docs");
    commit();
    expect(run("merge_group").exitCode).toBe(0);
    expect(readFileSync(output, "utf8")).toBe("required=false\n");
    writeFileSync(workflowPath, workflow("[1, 2]", "changed static command"));
    commit();
    expect(run("merge_group").exitCode).toBe(0);
    expect(readFileSync(output, "utf8")).toBe("required=false\n");
    writeFileSync(
      workflowPath,
      workflow("[1, 2, 3, 4]", "changed static command"),
    );
    commit();
    for (const event of ["merge_group", "workflow_dispatch"]) {
      expect(run(event).exitCode).toBe(0);
      expect(readFileSync(output, "utf8")).toBe("required=true\n");
    }
    expect(run("merge_group", "a".repeat(40)).exitCode).not.toBe(0);
    expect(readFileSync(output, "utf8")).toBe("");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a pull request's requirement counts only its own changes, not base commits after its recorded base", () => {
  const root = mkdtempSync(join(tmpdir(), "unit-comparison-pr-"));
  const git = (...args: string[]) => {
    const result = Bun.spawnSync(
      [
        "git",
        "-c",
        "user.name=Fixture",
        "-c",
        "user.email=fixture@example.test",
        ...args,
      ],
      { cwd: root, stdout: "pipe", stderr: "pipe" },
    );
    expect(result.exitCode, result.stderr.toString()).toBe(0);
    return result.stdout.toString().trim();
  };
  const commit = (path: string, text: string) => {
    mkdirSync(join(root, path, ".."), { recursive: true });
    writeFileSync(join(root, path), text);
    git("add", ".");
    git("commit", "-qm", path);
    return git("rev-parse", "HEAD");
  };
  const output = join(root, "..", `${root.split("/").at(-1)}-outputs`);
  const run = (event: string, recordedBase?: string) => {
    writeFileSync(output, "");
    const env: Record<string, string | undefined> = {
      ...process.env,
      GITHUB_EVENT_NAME: event,
      GITHUB_OUTPUT: output,
    };
    delete env.UNIT_COMPARISON_BASE;
    if (recordedBase) env.UNIT_COMPARISON_BASE = recordedBase;
    const result = Bun.spawnSync(
      [
        process.execPath,
        join(import.meta.dir, "ci-unit-comparison.ts"),
        "required",
      ],
      { cwd: root, env, stdout: "pipe", stderr: "pipe" },
    );
    return { code: result.exitCode, output: readFileSync(output, "utf8") };
  };
  // GitHub's pull_request checkout: a merge of the PR head into the base tip.
  const mergeRef = (baseTip: string, head: string) => {
    git("checkout", "-q", "--detach", baseTip);
    git("merge", "-q", "--no-ff", "--no-edit", head);
    return git("rev-parse", "HEAD");
  };
  try {
    git("init", "-q", "-b", "fixture");
    commit(
      ".github/workflows/ci.yml",
      "jobs:\n  unit-tests:\n    strategy:\n      matrix:\n        shard: [1, 2]\n",
    );
    commit("scripts/ci-unit-timings.json", '{"version":1}\n');
    const recordedBase = commit("README.md", "initial\n");
    const docsHead = commit("docs/guide.md", "docs only\n");
    git("checkout", "-q", "--detach", recordedBase);
    const scheduleHead = commit("scripts/ci-unit-shards.ts", "// packing\n");
    git("checkout", "-q", "--detach", recordedBase);
    // The base branch moves on and changes a scheduler input after the PR's
    // recorded base, as the timing refresh did on main.
    const baseTip = commit(
      "scripts/ci-unit-timings.json",
      '{"version":1,"files":{}}\n',
    );

    mergeRef(baseTip, docsHead);
    // Control: diffing from the stale recorded base sees the base's timing change.
    expect(run("merge_group", recordedBase)).toEqual({
      code: 0,
      output: "required=true\n",
    });
    // The pull request run ignores that stale base and diffs from the merge
    // ref's first parent, so the docs-only PR requires no comparison.
    expect(run("pull_request", recordedBase)).toEqual({
      code: 0,
      output: "required=false\n",
    });
    expect(run("pull_request")).toEqual({
      code: 0,
      output: "required=false\n",
    });

    mergeRef(baseTip, scheduleHead);
    expect(run("pull_request", recordedBase)).toEqual({
      code: 0,
      output: "required=true\n",
    });

    // Without the two-parent merge ref the base is unknown: fail closed.
    git("checkout", "-q", "--detach", docsHead);
    const linear = run("pull_request", recordedBase);
    expect(linear.code).not.toBe(0);
    expect(linear.output).toBe("");
  } finally {
    rmSync(root, { recursive: true, force: true });
    rmSync(output, { force: true });
  }
});

// The boundaries and exhaustive scopes run in ci-unit-comparison-run.test.ts,
// which keeps each file inside the unit lane's file budget.
test.each([
  "partition-1",
  "partition-2",
  "partition-3",
  "partition-4",
] as const)(REAL_COMPARISON_TITLE, realComparison, REAL_COMPARISON_TIMEOUT);
