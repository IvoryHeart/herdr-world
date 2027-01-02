import assert from "node:assert/strict";
import { unitSchedule, unitRunnerSchedule } from "./ci-unit-schedule";
import {
  appendFileSync,
  closeSync,
  mkdirSync,
  openSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { selectedCITests } from "./ci-tests";
import { parseJUnit } from "./test-retry";
import type { ValidationSelection } from "./validation-scope";

/**
 * The revision the requirement diffs from. A pull request run checks out its
 * merge ref, whose first parent is the base branch tip that ref was built on
 * and whose second parent is the PR head. The event's recorded
 * pull_request.base.sha can be older than that tip, and diffing from it would
 * count the base branch's later commits as the PR's own changes. Diffing from
 * the first parent leaves only what this PR changes.
 */
function unitComparisonBase(
  event: string,
  recordedBase: string | undefined,
): string | undefined {
  const git = (...args: string[]) => {
    const result = Bun.spawnSync(["git", ...args], {
      stdout: "pipe",
      stderr: "pipe",
    });
    return result.exitCode === 0 ? result.stdout.toString().trim() : undefined;
  };
  if (event === "workflow_dispatch") return git("rev-parse", "origin/main");
  if (event !== "pull_request") return recordedBase;
  const parents = git("rev-list", "--parents", "-n", "1", "HEAD")?.split(" ");
  assert(
    parents?.length === 3,
    "Pull request checkout is not its two-parent merge ref",
  );
  return parents[1];
}

/** @internal */
export const UNIT_COMPARISON_RUNS = 20;

/** Partition whole pairs, never files within a pair or either mode's inventory. @internal */
export function unitComparisonPasses(partition?: string): number[] {
  assert(
    partition === undefined || /^[1-4]\/4$/.test(partition),
    "Invalid comparison partition",
  );
  return Array.from(
    { length: UNIT_COMPARISON_RUNS },
    (_, index) => index + 1,
  ).filter(
    (pass) =>
      !partition ||
      Math.floor((pass - 1) / (UNIT_COMPARISON_RUNS / 4)) ===
        Number(partition[0]) - 1,
  );
}

// These are the repaired logic boundaries from #1487. Native sanity/browser
// journeys and the rest of the unit pool still run once in their ordinary lanes.
/** @internal */
export const unitBoundarySuites: readonly string[] = [
  "scripts/verification-process.test.ts",
  "scripts/test-chrome.test.ts",
  "scripts/testing/file-deadline.test.ts",
  "scripts/wait-for-quiet.test.ts",
  "scripts/run-performance-tests.test.ts",
  "scripts/run-tests-performance.test.ts",
  "server/src/agent/conversation-send-race.test.ts",
  "server/src/service/testing/services.test.ts",
  "server/src/usage/collector.test.ts",
  "web/src/world/testing/scriptedInput.test.ts",
  "web/src/world/testing/boardJourneys.test.ts",
  "web/src/world/testing/captureClock.test.ts",
  "web/src/world/testing/captureStarted.test.ts",
];

/** Preserve affected selection without letting a config edit repeat the full pool. @internal */
export function unitComparisonFiles(selection: ValidationSelection): string[] {
  return selectedCITests(selection, "unit").filter((file) =>
    unitBoundarySuites.includes(file),
  );
}

/** Scheduling/configuration changes must prove the parallel lane before merge. @internal */
export function unitComparisonRequired(
  paths: readonly string[],
  unitJobChanged = true,
): boolean {
  return paths.some(
    (path) =>
      (path === ".github/workflows/ci.yml" && unitJobChanged) ||
      ["scripts/ci-tests.ts", "scripts/run-tests.ts"].includes(path) ||
      /^scripts\/ci-unit-(?:shards\.ts|timings\.(?:ts|json)|comparison\.ts)$/.test(
        path,
      ),
  );
}

/** Compare first-attempt evidence, even when the normal retry later recovers it. @internal */
export function assertUnitComparison(
  serialXML: string,
  parallelXML: string,
): number {
  const complete = (xml: string) => {
    const cases = parseJUnit(xml);
    const totals = /<testsuites\b([^>]*)>/.exec(xml)?.[1] || "";
    const count = (name: string) =>
      Number(new RegExp(`\\b${name}="(\\d+)"`).exec(totals)?.[1] ?? NaN);
    assert(
      cases.length > 0 &&
        count("tests") === cases.length &&
        (!/\berrors=/.test(totals) || count("errors") === 0) &&
        count("failures") ===
          cases.filter((item) => item.status === "fail").length,
      "Incomplete unit comparison inventory or process errors",
    );
    return cases;
  };
  const serial = complete(serialXML);
  const parallel = complete(parallelXML);
  const inventory = (cases: typeof serial) =>
    cases.map(({ file, name }) => JSON.stringify([file, name])).sort();
  assert.deepEqual(
    inventory(parallel),
    inventory(serial),
    "Parallel unit case inventory changed",
  );
  const statuses = (cases: typeof serial, status: "skip" | "fail") => {
    const counts = new Map<string, number>();
    for (const item of cases.filter((item) => item.status === status)) {
      const key = JSON.stringify([item.file, item.name]);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return counts;
  };
  assert.deepEqual(
    statuses(parallel, "skip"),
    statuses(serial, "skip"),
    "Parallel unit skips changed",
  );
  const baselineFailures = statuses(serial, "fail");
  for (const [key, count] of statuses(parallel, "fail"))
    assert(
      count <= (baselineFailures.get(key) ?? 0),
      `New parallel unit failure: ${key}`,
    );
  return serial.length;
}

async function compare(scope: string, exhaustive: boolean, partition?: string) {
  assert(
    !exhaustive || !partition,
    "Exhaustive comparison cannot partition pairs",
  );
  const passes = unitComparisonPasses(partition);
  const selection = JSON.parse(
    process.env.HERDR_CI_SELECTION || "null",
  ) as ValidationSelection;
  assert(selection, "Missing CI selection");
  assert(
    exhaustive ? /^[1234]\/4$/.test(scope) : scope === "boundaries",
    "Use run boundaries or run <shard> --exhaustive",
  );
  const shard = exhaustive ? scope : undefined;
  const files = exhaustive
    ? selectedCITests(selection, "unit", shard)
    : unitComparisonFiles(selection);
  assert(files.length, "Unit comparison needs selected suites");
  const directory = ".agents/delivery/unit-comparison";
  mkdirSync(directory, { recursive: true });
  const prefix = `unit-${shard?.replace("/", "-of-") || "all"}`;
  const receipt = partition ? `${prefix}-part-${partition[0]}` : prefix;
  const started = performance.now();
  const results: Array<{
    pass: number;
    serial: number;
    parallel: number;
    cases: number;
  }> = [];
  for (const pass of passes) {
    const times = { serial: 0, parallel: 0 };
    for (const mode of pass % 2
      ? (["serial", "parallel"] as const)
      : (["parallel", "serial"] as const)) {
      const label = `comparison-${pass}-${mode}`;
      const log = `${directory}/${prefix}-${label}.log`;
      const started = performance.now();
      const output = openSync(log, "w");
      const child = (() => {
        try {
          return Bun.spawn(
            [
              process.execPath,
              "scripts/ci-tests.ts",
              "unit",
              shard || "",
              `--unit-run=${label}`,
            ],
            {
              stdin: "inherit",
              stdout: output,
              stderr: output,
              env: {
                ...process.env,
                HERDR_CI_SELECTION: JSON.stringify(
                  exhaustive ? selection : { ...selection, unit: files },
                ),
              },
            },
          );
        } finally {
          closeSync(output);
        }
      })();
      const stop = () => child.kill("SIGTERM");
      process.on("SIGINT", stop);
      process.on("SIGTERM", stop);
      let code: number;
      try {
        code = await child.exited;
      } finally {
        process.off("SIGINT", stop);
        process.off("SIGTERM", stop);
      }
      times[mode] = Math.round(performance.now() - started) / 1000;
      if (code !== 0) {
        console.error(
          readFileSync(log, "utf8").split("\n").slice(-50).join("\n"),
        );
        throw new Error(`${prefix} ${label} failed (${code}); retained ${log}`);
      }
    }
    const xml = (mode: string) =>
      readFileSync(
        `.agents/delivery/${prefix}-comparison-${pass}-${mode}.xml`,
        "utf8",
      );
    const cases = assertUnitComparison(xml("serial"), xml("parallel"));
    results.push({ pass, ...times, cases });
    writeFileSync(
      `${directory}/${receipt}.json`,
      JSON.stringify(
        {
          scope,
          partition,
          files,
          results,
          wallSeconds: Math.round(performance.now() - started) / 1000,
          // One runner executes both modes sequentially; child times do not
          // represent CPU time or the cost of the other CI lanes.
          runnerSeconds: Math.round(performance.now() - started) / 1000,
        },
        null,
        2,
      ),
    );
    console.info(
      `${prefix}: comparison ${pass}/${UNIT_COMPARISON_RUNS}, ${cases} cases, serial ${times.serial}s, parallel ${times.parallel}s`,
    );
  }
  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(
      process.env.GITHUB_STEP_SUMMARY,
      `\n### Unit serial/parallel comparison (${scope}${partition ? `, partition ${partition}` : ""})\n\n${passes.length} paired passes (${passes[0]}–${passes.at(-1)} of ${UNIT_COMPARISON_RUNS}); ${files.length} files and ${results[0]!.cases} cases per pass. No new parallel failures, missing cases or extra skips. First-attempt JUnit, retry evidence and command logs are retained. Wall: ${((performance.now() - started) / 1000).toFixed(2)}s; runner: ${((performance.now() - started) / 60000).toFixed(2)} minutes (one runner; excludes setup and other lanes).\n`,
    );
}

if (import.meta.main) {
  const [command, scope, ...options] = process.argv.slice(2);
  if (command === "required") {
    assert(process.env.GITHUB_OUTPUT, "Missing GITHUB_OUTPUT");
    let required = false;
    if (
      ["pull_request", "merge_group", "workflow_dispatch"].includes(
        process.env.GITHUB_EVENT_NAME || "",
      )
    ) {
      const base = unitComparisonBase(
        process.env.GITHUB_EVENT_NAME || "",
        process.env.UNIT_COMPARISON_BASE,
      );
      assert(
        base && /^[a-f0-9]{40}$/.test(base),
        "Missing immutable unit comparison base",
      );
      const diff = Bun.spawnSync(["git", "diff", "--name-only", base, "HEAD"], {
        stdout: "pipe",
        stderr: "pipe",
      });
      assert(diff.exitCode === 0, "Cannot determine unit comparison inputs");
      let paths = diff.stdout.toString().trim().split("\n");
      // Scope-policy repairs do not alter the comparison execution. Keep the
      // twenty-pair requirement whenever its executor/assertions change.
      const source = (revision: string, path: string) => {
        const result = Bun.spawnSync(["git", "show", `${revision}:${path}`]);
        assert(result.exitCode === 0, "Cannot read unit comparison source");
        return result.stdout.toString();
      };
      if (paths.includes("scripts/ci-unit-comparison.ts")) {
        const execution = (text: string) => {
          const start = text.indexOf("export const UNIT_COMPARISON_RUNS");
          const end = text.indexOf("if (import.meta.main)");
          assert(
            start >= 0 && end > start,
            "Missing unit comparison execution",
          );
          return text.slice(start, end);
        };
        if (
          execution(source(base, "scripts/ci-unit-comparison.ts")) ===
          execution(source("HEAD", "scripts/ci-unit-comparison.ts"))
        )
          paths = paths.filter(
            (path) => path !== "scripts/ci-unit-comparison.ts",
          );
      }
      // The watchdog preserves the exact child command and arguments. Its
      // separate regression suite exercises all file phases with stopped clocks.
      if (
        paths.includes("scripts/run-tests.ts") &&
        unitRunnerSchedule(source(base, "scripts/run-tests.ts")) ===
          unitRunnerSchedule(source("HEAD", "scripts/run-tests.ts"))
      )
        paths = paths.filter((path) => path !== "scripts/run-tests.ts");
      const unitJob = (revision: string) => {
        const file = Bun.spawnSync(
          ["git", "show", `${revision}:.github/workflows/ci.yml`],
          { stdout: "pipe", stderr: "pipe" },
        );
        assert(file.exitCode === 0, "Cannot read CI unit job for comparison");
        const workflow = Bun.YAML.parse(file.stdout.toString()) as {
          jobs?: Record<string, unknown>;
        };
        const job = workflow?.jobs?.["unit-tests"];
        assert(job && typeof job === "object", "Missing CI unit job");
        return unitSchedule(job as Record<string, unknown>);
      };
      required = unitComparisonRequired(
        paths,
        !paths.includes(".github/workflows/ci.yml") ||
          unitJob(base) !== unitJob("HEAD"),
      );
    }
    appendFileSync(process.env.GITHUB_OUTPUT, `required=${required}\n`);
  } else {
    const partitions = options.filter((option) =>
      option.startsWith("--partition="),
    );
    assert(
      command === "run" &&
        scope &&
        partitions.length <= 1 &&
        options.every(
          (option) =>
            option === "--exhaustive" || option.startsWith("--partition="),
        ),
      "Use required, run boundaries [--partition=N/4] or run <shard> --exhaustive",
    );
    await compare(
      scope,
      options.includes("--exhaustive"),
      partitions[0]?.slice("--partition=".length),
    );
  }
}
