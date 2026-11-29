import { expect, test } from "bun:test";
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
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
} from "./ci-unit-comparison";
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
    expect(run("pull_request").exitCode).toBe(0);
    expect(readFileSync(output, "utf8")).toBe("required=false\n");
    writeFileSync(workflowPath, workflow("[1, 2]", "changed static command"));
    commit();
    expect(run("pull_request").exitCode).toBe(0);
    expect(readFileSync(output, "utf8")).toBe("required=false\n");
    writeFileSync(
      workflowPath,
      workflow("[1, 2, 3, 4]", "changed static command"),
    );
    commit();
    for (const event of ["pull_request", "merge_group", "workflow_dispatch"]) {
      expect(run(event).exitCode).toBe(0);
      expect(readFileSync(output, "utf8")).toBe("required=true\n");
    }
    expect(run("pull_request", "a".repeat(40)).exitCode).not.toBe(0);
    expect(readFileSync(output, "utf8")).toBe("");

    // A stacked base can predate these tools. Adding a scheduler input must
    // require comparison rather than failing to read its absent base source.
    writeFileSync(workflowPath, workflow("[1, 2]", "original"));
    commit();
    let schedulerBase = git("rev-parse", "HEAD");
    for (const name of ["ci-unit-comparison.ts", "run-tests.ts"]) {
      git("update-ref", "refs/remotes/origin/main", schedulerBase);
      mkdirSync(join(root, "scripts"), { recursive: true });
      writeFileSync(
        join(root, "scripts", name),
        readFileSync(join(import.meta.dir, name)),
      );
      commit();
      for (const event of [
        "pull_request",
        "merge_group",
        "workflow_dispatch",
      ]) {
        const result = run(event, schedulerBase);
        expect(result.exitCode, result.stderr.toString()).toBe(0);
        expect(readFileSync(output, "utf8")).toBe("required=true\n");
      }
      schedulerBase = git("rev-parse", "HEAD");
      git("update-ref", "refs/remotes/origin/main", schedulerBase);
      if (name === "ci-unit-comparison.ts") {
        const path = join(root, "scripts", name);
        const source = readFileSync(path, "utf8");
        writeFileSync(path, `${source}\n// Scope policy adjustment.\n`);
        commit();
        expect(run("pull_request", schedulerBase).exitCode).toBe(0);
        expect(readFileSync(output, "utf8")).toBe("required=false\n");
        writeFileSync(
          path,
          source.replace(
            "UNIT_COMPARISON_RUNS = 20",
            "UNIT_COMPARISON_RUNS = 21",
          ),
        );
        commit();
        expect(run("pull_request", schedulerBase).exitCode).toBe(0);
        expect(readFileSync(output, "utf8")).toBe("required=true\n");
      }
      git("rm", `scripts/${name}`);
      commit();
      for (const event of [
        "pull_request",
        "merge_group",
        "workflow_dispatch",
      ]) {
        const result = run(event, schedulerBase);
        expect(result.exitCode, result.stderr.toString()).toBe(0);
        expect(readFileSync(output, "utf8")).toBe("required=true\n");
      }
      schedulerBase = git("rev-parse", "HEAD");
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test.each(["boundaries", "exhaustive"])(
  "the real %s comparison completes all twenty pairs and retains separate first-pass and retry evidence",
  async (scope) => {
    const root = mkdtempSync(join(tmpdir(), "unit-comparison-"));
    try {
      mkdirSync(join(root, "scripts"));
      for (const name of [
        "ci-tests.ts",
        "run-tests.ts",
        "ci-unit-comparison.ts",
        "ci-unit-timings.json",
      ])
        symlinkSync(join(import.meta.dir, name), join(root, "scripts", name));
      writeFileSync(
        join(root, "scripts/pages-film.test.ts"),
        readFileSync(join(import.meta.dir, "pages-film.test.ts")),
      );
      for (const name of ["web", "server"])
        symlinkSync(join(import.meta.dir, "..", name), join(root, name));
      writeFileSync(
        join(root, "scripts/verification-process.test.ts"),
        'import {expect,test} from "bun:test"; test("kept", () => expect(1).toBe(1));',
      );
      const unit = ["scripts/verification-process.test.ts"];
      if (scope === "boundaries")
        writeFileSync(
          join(root, "scripts/unrelated.test.ts"),
          'throw new Error("Unrelated unit escaped bounded selection");',
        );
      if (scope === "boundaries") unit.push("scripts/unrelated.test.ts");
      else
        for (const name of ["a", "b", "c", "d"]) {
          const file = `scripts/ordinary-${name}.test.ts`;
          unit.push(file);
          writeFileSync(
            join(root, file),
            'import {expect,test} from "bun:test"; test("ordinary retained", () => expect(1).toBe(1));',
          );
        }
      // Shard 1 owns two files. Re-sharding its already narrowed selection would
      // silently discard one, even though serial and parallel inventories agree.
      const expectedFiles =
        scope === "boundaries"
          ? ["scripts/verification-process.test.ts"]
          : [
              "scripts/ordinary-a.test.ts",
              "scripts/verification-process.test.ts",
            ];
      const shard = scope === "boundaries" ? "all" : "1-of-4";
      const child = Bun.spawn(
        [
          process.execPath,
          "scripts/ci-unit-comparison.ts",
          "run",
          ...(scope === "boundaries"
            ? ["boundaries"]
            : ["1/4", "--exhaustive"]),
        ],
        {
          cwd: root,
          env: {
            ...process.env,
            HERDR_CI_SELECTION: JSON.stringify({
              unit,
            }),
            HERDR_TEST_EXCLUDE_WORLD_BROWSER: "1",
            GITHUB_STEP_SUMMARY: join(root, "summary.md"),
          },
          stdout: "pipe",
          stderr: "pipe",
        },
      );
      const [code, stdout, stderr] = await Promise.all([
        child.exited,
        new Response(child.stdout).text(),
        new Response(child.stderr).text(),
      ]);
      expect(code, stderr + stdout).toBe(0);
      const directory = join(root, ".agents/delivery");
      const result = JSON.parse(
        readFileSync(
          join(directory, `unit-comparison/unit-${shard}.json`),
          "utf8",
        ),
      );
      expect(result.files).toEqual(expectedFiles);
      expect(result.wallSeconds).toBeGreaterThan(0);
      expect(result.runnerSeconds).toBeGreaterThan(0);
      expect(result.results).toHaveLength(20);
      expect(
        result.results.every(
          (item: { cases: number }) => item.cases === expectedFiles.length,
        ),
      ).toBe(true);
      for (const mode of ["serial", "parallel"]) {
        expect(
          readFileSync(
            join(
              directory,
              `unit-comparison/unit-${shard}-comparison-20-${mode}.log`,
            ),
            "utf8",
          ),
        ).toContain(`--parallel=${mode === "serial" ? 1 : 4}`);
        expect(
          readFileSync(
            join(directory, `unit-${shard}-comparison-20-${mode}.xml`),
            "utf8",
          ),
        ).toContain('name="kept"');
        expect(
          JSON.parse(
            readFileSync(
              join(
                directory,
                `flakes-unit-${shard}-1-${mode === "serial" ? 1 : 4}-${process.env.GITHUB_RUN_ATTEMPT || "local"}-comparison-20-${mode}.json`,
              ),
              "utf8",
            ),
          ),
        ).toEqual({ files: expectedFiles, flaky: [], retried: [] });
      }
      expect(readFileSync(join(root, "summary.md"), "utf8")).toContain(
        "20 paired passes",
      );
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  },
  30000,
);
