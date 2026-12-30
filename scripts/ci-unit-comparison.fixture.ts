import { expect } from "bun:test";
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
  unitComparisonPasses,
} from "./ci-unit-comparison";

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

/** Each scope's real comparison takes seconds, so the scopes share two files. */
export type RealComparisonScope =
  "boundaries" | "exhaustive" | `partition-${1 | 2 | 3 | 4}`;

export const REAL_COMPARISON_TITLE =
  "the real %s comparison completes every assigned pair and retains separate first-pass and retry evidence";
export const REAL_COMPARISON_TIMEOUT = 30000;

/**
 * Runs the real `ci-unit-comparison.ts run` for one scope in a scratch checkout
 * and checks every assigned pair, its order and the final pair's evidence.
 */
export async function realComparison(scope: RealComparisonScope) {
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
      : ["scripts/ordinary-a.test.ts", "scripts/verification-process.test.ts"];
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
      .map((line) => JSON.parse(line) as { args: string[]; selection: string });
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
}
