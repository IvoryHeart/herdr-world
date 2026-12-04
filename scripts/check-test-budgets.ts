import assert from "node:assert/strict";
import { unchangedMovedImports, unchangedRenames } from "./unchanged-renames";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { webBrowserSuites, worldBrowserSuites } from "./world-browser-suites";
import {
  DEFAULT_BUDGETS,
  budgetPolicyProblems,
  parseBudgets,
  parseTimings,
  reportTimings,
  selectsNoTests,
  timingProblems,
} from "./test-file-budgets";

const POLICY = "scripts/test-file-budgets.json";
const TIMINGS = "scripts/test-file-timings.json";
function git(args: string[]) {
  const result = Bun.spawnSync(["git", ...args], {
    stdout: "pipe",
    stderr: "pipe",
  });
  assert(result.exitCode === 0, `git ${args[0]} failed`);
  return result.stdout.toString().trim();
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const values = (flag: string) =>
    args.flatMap((arg, index) => (arg === flag ? [args[index + 1]!] : []));
  const base =
    process.env.HERDR_WORLD_RATCHET_TARGET ||
    git(["merge-base", "HEAD", "origin/main"]);
  const policy = parseBudgets(readFileSync(POLICY, "utf8"));
  const prior = Bun.spawnSync(["git", "show", `${base}:${POLICY}`], {
    stdout: "pipe",
    stderr: "pipe",
  });
  const before =
    prior.exitCode === 0
      ? parseBudgets(prior.stdout.toString())
      : DEFAULT_BUDGETS;
  const browser = new Set([...webBrowserSuites, ...worldBrowserSuites]);
  const comments = new Map<number, unknown>();
  const problems = await budgetPolicyProblems(
    policy,
    before,
    browser,
    async (id) => {
      if (!comments.has(id)) {
        const response = Bun.spawnSync(
          ["gh", "api", `repos/IvoryHeart/herdr-world/issues/comments/${id}`],
          { stdout: "pipe", stderr: "pipe" },
        );
        assert(
          response.exitCode === 0,
          `Cannot verify owner approval comment ${id}`,
        );
        comments.set(id, JSON.parse(response.stdout.toString()));
      }
      return comments.get(id);
    },
  );
  const changed = [
    ...new Set([
      ...git([
        "diff",
        "--name-only",
        "--no-renames",
        "--diff-filter=ACM",
        base,
        "--",
      ]).split("\n"),
      ...git(["ls-files", "--others", "--exclude-standard"]).split("\n"),
    ]),
  ];
  const committed = parseTimings(readFileSync(TIMINGS, "utf8"));
  const directories = values("--reports");
  let times = committed.files;
  let observed = false;
  if (directories.length) {
    const reports = new Map<string, string>();
    for (const directory of directories) {
      if (!existsSync(directory)) continue;
      for (const file of new Bun.Glob("**/*.xml").scanSync({
        cwd: directory,
      })) {
        const path = join(directory, file);
        reports.set(path, readFileSync(path, "utf8"));
      }
    }
    const selection = JSON.parse(process.env.HERDR_CI_SELECTION || "null") as {
      full?: boolean;
      unit: string[];
      web: string[];
      world: string[];
    } | null;
    // A scoped run that selected no tests has no JUnit to read; any selected
    // test, a full run or a missing selection still requires current reports.
    observed = !(reports.size === 0 && selectsNoTests(selection));
    times = observed ? reportTimings(reports) : {};
    if (selection) {
      const selected = new Set([
        ...selection.unit,
        ...selection.web,
        ...selection.world,
      ]);
      for (const file of changed)
        if (selected.has(file) && times[file] === undefined)
          problems.push(`${file}: missing current-run JUnit timing`);
    }
    const run = values("--run-url")[0];
    if (args.includes("--refresh") || args.includes("--write")) {
      assert(run, "Refreshing timings requires --run-url <CI run URL>");
      const table = parseTimings(
        JSON.stringify({
          version: 1,
          // Without observations the committed table is retained unchanged.
          sourceRuns: observed
            ? [...new Set([...committed.sourceRuns, run])]
            : committed.sourceRuns,
          files: Object.fromEntries(
            Object.entries({ ...committed.files, ...times }).sort(([a], [b]) =>
              a.localeCompare(b),
            ),
          ),
        }),
      );
      writeFileSync(
        values("--write")[0] || TIMINGS,
        JSON.stringify(table, null, 2) + "\n",
      );
    }
  }
  assert(
    !args.includes("--refresh") || directories.length,
    "--refresh requires --reports <downloaded CI artifacts>",
  );
  // A refresh records observations even when they expose an over-budget changed file.
  // A cached duration is not a new observation when only its file identity or
  // imports of byte-identical moved modules changed. Current JUnit always checks
  // every changed file, including those moves, against the unchanged budgets.
  const moves = unchangedRenames(process.cwd(), base);
  const originals = new Map([...moves].map(([from, to]) => [to, from]));
  const timedChanges = directories.length
    ? changed
    : changed.filter((file) => {
        if (times[file] === undefined || !existsSync(file)) return true;
        const original = originals.get(file) ?? file;
        const priorSource = Bun.spawnSync(
          ["git", "show", `${base}:${original}`],
          { stdout: "pipe", stderr: "pipe" },
        );
        return (
          priorSource.exitCode !== 0 ||
          !unchangedMovedImports(
            priorSource.stdout.toString(),
            readFileSync(file, "utf8"),
            original,
            moves,
            file,
          )
        );
      });
  problems.push(...timingProblems(timedChanges, times, policy, browser));
  if (problems.length) {
    for (const problem of problems) console.error(problem);
    process.exitCode = 1;
  } else
    console.info(
      `test-file budgets: ${changed.length} changed paths checked; ${observed ? "current CI JUnit" : directories.length ? "no tests selected" : "committed CI timings"}; unit ${policy.lanes.unit.milliseconds} ms, browser ${policy.lanes.browser.milliseconds} ms`,
    );
}
