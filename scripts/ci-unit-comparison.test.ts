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
  unitComparisonPasses,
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

/**
 * Stands in for scripts/ci-tests.ts while the real comparison runs its twenty
 * pairs: it shards the selection with the real selector, records the exact
 * invocation and writes the first-pass JUnit the real chain would. The real
 * chain then runs the recorded final pair natively.
 */
const ciTestsStandIn = `import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { selectedCITests } from "./real-ci-tests.ts";
const [lane, shard, unitRun] = process.argv.slice(2);
const selection = process.env.HERDR_CI_SELECTION;
appendFileSync("calls.jsonl", JSON.stringify({ args: process.argv.slice(2), selection }) + "\\n");
const files = selectedCITests(JSON.parse(selection), lane, shard || undefined);
mkdirSync(".agents/delivery", { recursive: true });
const run = unitRun.slice("--unit-run=".length);
writeFileSync(
  \`.agents/delivery/unit-\${shard?.replace("/", "-of-") || "all"}-\${run}.xml\`,
  \`<testsuites tests="\${files.length}" failures="0">\${files.map((file) => \`<testsuite file="\${file}"><testcase name="kept" file="\${file}"/></testsuite>\`).join("")}</testsuites>\`,
);
console.info(\`[stand-in] \${run}: \${files.join(" ")}\`);
`;

test.each([
  "boundaries",
  "exhaustive",
  "partition-1",
  "partition-2",
  "partition-3",
  "partition-4",
])(
  "the real %s comparison completes every assigned pair and retains separate first-pass and retry evidence",
  async (scope) => {
    const bounded = scope !== "exhaustive";
    const partition = scope.startsWith("partition-")
      ? `${scope.at(-1)}/4`
      : undefined;
    const passes = unitComparisonPasses(partition);
    const lastPass = passes.at(-1)!;
    const root = mkdtempSync(join(tmpdir(), "unit-comparison-"));
    try {
      mkdirSync(join(root, "scripts"));
      for (const name of [
        "run-tests.ts",
        "ci-unit-comparison.ts",
        "ci-unit-timings.json",
      ])
        symlinkSync(join(import.meta.dir, name), join(root, "scripts", name));
      symlinkSync(
        join(import.meta.dir, "ci-tests.ts"),
        join(root, "scripts/real-ci-tests.ts"),
      );
      writeFileSync(join(root, "scripts/ci-tests.ts"), ciTestsStandIn);
      writeFileSync(
        join(root, "scripts/pages-film.quick.browser.test.ts"),
        readFileSync(join(import.meta.dir, "pages-film.quick.browser.test.ts")),
      );
      for (const name of ["web", "server"])
        symlinkSync(join(import.meta.dir, "..", name), join(root, name));
      writeFileSync(
        join(root, "scripts/verification-process.test.ts"),
        'import {expect,test} from "bun:test"; test("kept", () => expect(1).toBe(1));',
      );
      const unit = ["scripts/verification-process.test.ts"];
      if (bounded)
        writeFileSync(
          join(root, "scripts/unrelated.test.ts"),
          'throw new Error("Unrelated unit escaped bounded selection");',
        );
      if (bounded) unit.push("scripts/unrelated.test.ts");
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
      const expectedFiles = bounded
        ? ["scripts/verification-process.test.ts"]
        : [
            "scripts/ordinary-a.test.ts",
            "scripts/verification-process.test.ts",
          ];
      const shard = bounded ? "all" : "1-of-4";
      const environment = {
        ...process.env,
        HERDR_CI_SELECTION: JSON.stringify({
          unit,
        }),
        HERDR_TEST_EXCLUDE_WORLD_BROWSER: "1",
        GITHUB_STEP_SUMMARY: join(root, "summary.md"),
      };
      const spawn = async (args: string[], env: Record<string, string>) => {
        const child = Bun.spawn([process.execPath, ...args], {
          cwd: root,
          env,
          stdout: "pipe",
          stderr: "pipe",
        });
        const [code, stdout, stderr] = await Promise.all([
          child.exited,
          new Response(child.stdout).text(),
          new Response(child.stderr).text(),
        ]);
        return { code, stdout, stderr };
      };
      const comparison = await spawn(
        [
          "scripts/ci-unit-comparison.ts",
          "run",
          ...(bounded
            ? ["boundaries", ...(partition ? [`--partition=${partition}`] : [])]
            : ["1/4", "--exhaustive"]),
        ],
        environment,
      );
      expect(comparison.code, comparison.stderr + comparison.stdout).toBe(0);
      const directory = join(root, ".agents/delivery");
      const result = JSON.parse(
        readFileSync(
          join(
            directory,
            `unit-comparison/unit-${shard}${partition ? `-part-${partition[0]}` : ""}.json`,
          ),
          "utf8",
        ),
      );
      expect(result.files).toEqual(expectedFiles);
      expect(result.partition).toBe(partition);
      expect(result.wallSeconds).toBeGreaterThan(0);
      expect(result.runnerSeconds).toBeGreaterThan(0);
      expect(result.results.map((item: { pass: number }) => item.pass)).toEqual(
        passes,
      );
      expect(
        result.results.every(
          (item: { cases: number }) => item.cases === expectedFiles.length,
        ),
      ).toBe(true);
      expect(readFileSync(join(root, "summary.md"), "utf8")).toContain(
        `${passes.length} paired passes`,
      );
      // Whole pairs retain the global alternating mode order across partitions.
      const calls = readFileSync(join(root, "calls.jsonl"), "utf8")
        .trim()
        .split("\n")
        .map(
          (line) => JSON.parse(line) as { args: string[]; selection: string },
        );
      expect(calls.map((call) => call.args.at(-1))).toEqual(
        passes
          .map((pass) =>
            (pass % 2 ? ["serial", "parallel"] : ["parallel", "serial"]).map(
              (mode) => `--unit-run=comparison-${pass}-${mode}`,
            ),
          )
          .flat(),
      );
      // The real chain runs the final pair exactly as the comparison invoked it.
      const final = new Map<string, string>();
      for (const mode of ["serial", "parallel"]) {
        const call = calls.find(
          (call) =>
            call.args.at(-1) === `--unit-run=comparison-${lastPass}-${mode}`,
        )!;
        expect(
          readFileSync(
            join(
              directory,
              `unit-comparison/unit-${shard}-comparison-${lastPass}-${mode}.log`,
            ),
            "utf8",
          ),
        ).toContain(`[stand-in] comparison-${lastPass}-${mode}: `);
        const real = await spawn(["scripts/real-ci-tests.ts", ...call.args], {
          ...environment,
          HERDR_CI_SELECTION: call.selection,
        });
        expect(real.code, real.stderr + real.stdout).toBe(0);
        expect(real.stdout + real.stderr).toContain(
          `--parallel=${mode === "serial" ? 1 : 4}`,
        );
        final.set(
          mode,
          readFileSync(
            join(directory, `unit-${shard}-comparison-${lastPass}-${mode}.xml`),
            "utf8",
          ),
        );
        expect(final.get(mode)).toContain('name="kept"');
        expect(
          JSON.parse(
            readFileSync(
              join(
                directory,
                `flakes-unit-${shard}-1-${mode === "serial" ? 1 : 4}-${process.env.GITHUB_RUN_ATTEMPT || "local"}-comparison-${lastPass}-${mode}.json`,
              ),
              "utf8",
            ),
          ),
        ).toEqual({ files: expectedFiles, flaky: [], retried: [] });
      }
      expect(
        assertUnitComparison(final.get("serial")!, final.get("parallel")!),
      ).toBe(expectedFiles.length);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  },
  30000,
);
