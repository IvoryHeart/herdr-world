import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import {
  ghApi,
  infrastructureFailure,
  planRetry,
  retryAllowed,
  retryInfrastructure,
  runnerNeverAcquired,
  workflowGraph,
} from "./pipeline-retry";

/** The run API and this checkout's workflows, as GitHub serves them. */
function workflowApi(path: string): string | undefined {
  if (/^actions\/runs\/\d+$/.test(path))
    return JSON.stringify({
      path: ".github/workflows/nightly-native.yml",
      head_sha: "a".repeat(40),
    });
  const file = /^contents\/(.+)\?ref=a{40}$/.exec(path)?.[1];
  if (file)
    return JSON.stringify({
      content: readFileSync(file).toString("base64"),
      encoding: "base64",
    });
  return undefined;
}

test("retry signatures distinguish unavailable infrastructure from product assertions", () => {
  const job = {
    id: 1,
    name: "native",
    conclusion: "failure",
    runner_name: "runner",
    steps: [{ name: "Run native test", conclusion: "failure" }],
  };
  expect(
    infrastructureFailure(
      { ...job, runner_name: "", steps: [] },
      "not acquired by Runner",
    ),
  ).toBe(true);
  expect(
    infrastructureFailure(job, "expected version 0.3.8 but got 0.3.7"),
  ).toBe(false);
  expect(
    infrastructureFailure(job, "Error: test timed out after 5000 ms"),
  ).toBe(false);
  expect(
    infrastructureFailure(
      {
        ...job,
        steps: [
          { name: "Run oven-sh/setup-bun@pinned", conclusion: "failure" },
        ],
      },
      "HTTP 403",
    ),
  ).toBe(true);
  expect(infrastructureFailure(job, "artifact ENOTFOUND during download")).toBe(
    true,
  );
  expect(
    infrastructureFailure(
      { ...job, conclusion: "success" },
      "artifact ENOTFOUND",
    ),
  ).toBe(false);
});

// Shape GitHub reports for a macOS job no hosted runner picked up (nightly
// native, December): cancelled after 15 minutes, no runner, no steps.
const neverStarted = {
  id: 7,
  name: "native / Package darwin-arm64",
  conclusion: "cancelled",
  runner_name: "",
  steps: [],
};
const acquisition = [
  "The job was not acquired by Runner of type hosted even after multiple attempts",
  "Due to capacity constraints, jobs targeting macOS arm64 runners may experience longer queue times.",
];

test("a cancelled job GitHub never gave a runner is recognised by its annotation", () => {
  expect(runnerNeverAcquired(neverStarted, acquisition)).toBe(true);
  // A queued job cancelled for another reason carries no acquisition annotation.
  expect(runnerNeverAcquired(neverStarted, [])).toBe(false);
  // A job that ran and was cancelled is not an acquisition failure.
  expect(
    runnerNeverAcquired(
      {
        ...neverStarted,
        runner_name: "runner",
        steps: [{ name: "Set up job", conclusion: "success" }],
      },
      acquisition,
    ),
  ).toBe(false);
  expect(
    runnerNeverAcquired(
      { ...neverStarted, conclusion: "success" },
      acquisition,
    ),
  ).toBe(false);
  // The failure-only log classifier never saw these cancelled jobs.
  expect(infrastructureFailure(neverStarted, "")).toBe(false);
});

test("never-started jobs may be rerun twice, other infrastructure once", () => {
  expect(retryAllowed(1, { neverAcquired: 1, infrastructure: 0 })).toBe(true);
  expect(retryAllowed(1, { neverAcquired: 0, infrastructure: 1 })).toBe(true);
  expect(retryAllowed(1, { neverAcquired: 0, infrastructure: 0 })).toBe(false);
  expect(retryAllowed(2, { neverAcquired: 1, infrastructure: 0 })).toBe(true);
  expect(retryAllowed(2, { neverAcquired: 0, infrastructure: 1 })).toBe(false);
  expect(retryAllowed(3, { neverAcquired: 1, infrastructure: 0 })).toBe(false);
});

const verify = {
  id: 8,
  name: "native / Verify complete archive set",
  conclusion: "failure",
  runner_name: "runner",
  steps: [{ name: "Verify archives", conclusion: "failure" }],
};
const signal = {
  id: 9,
  name: "signal",
  conclusion: "failure",
  runner_name: "runner",
  steps: [{ name: "Run bun scripts/nightly-native.ts", conclusion: "failure" }],
};
// Validates the candidate inputs; needs no packaged archive.
const validate = {
  id: 11,
  name: "native / Freeze candidate inputs and audit shipped dependencies",
  conclusion: "failure",
  runner_name: "runner",
  steps: [{ name: "Audit shipped dependencies", conclusion: "failure" }],
};

/** A run whose jobs list is given; every log reads as a product assertion. */
function runApi(jobs: object[], fetched: string[] = []) {
  return (path: string, options?: { log?: boolean }) => {
    fetched.push(`${path}${options?.log ? " (log)" : ""}`);
    if (/^actions\/runs\/\d+\/jobs/.test(path)) return JSON.stringify({ jobs });
    if (path === "check-runs/7/annotations")
      return JSON.stringify(acquisition.map((message) => ({ message })));
    if (path.endsWith("/logs")) return "missing darwin-arm64 archive";
    const served = workflowApi(path);
    if (served !== undefined) return served;
    throw new Error(`unexpected ${path}`);
  };
}

test("a plan reruns never-started jobs and the failures that need them", () => {
  const fetched: string[] = [];
  const api = runApi(
    [
      neverStarted,
      verify,
      signal,
      { ...verify, id: 10, conclusion: "success" },
    ],
    fetched,
  );
  const plan = planRetry(api, "5", 1);
  expect(plan.neverAcquired.map((job) => job.id)).toEqual([7]);
  expect(plan.infrastructure).toEqual([]);
  expect(plan.independent).toEqual([]);
  expect(plan.retry).toBe(true);
  expect(fetched.filter((path) => !path.startsWith("contents/"))).toEqual([
    "actions/runs/5/jobs?per_page=100",
    "check-runs/7/annotations",
    "actions/jobs/8/logs (log)",
    "actions/jobs/9/logs (log)",
    "actions/runs/5",
  ]);
  expect(fetched.filter((path) => path.startsWith("contents/"))).toEqual([
    `contents/.github/workflows/nightly-native.yml?ref=${"a".repeat(40)}`,
    `contents/./.github/workflows/release-candidate.yml?ref=${"a".repeat(40)}`,
    `contents/./.github/workflows/release-walk.yml?ref=${"a".repeat(40)}`,
  ]);
  // Product failures alone never earn a retry.
  expect(planRetry(runApi([verify]), "6", 1).retry).toBe(false);
});

test("an independent product failure beside a never-started job is never retried", () => {
  const plan = planRetry(runApi([neverStarted, validate, signal]), "5", 1);
  expect(plan.independent.map((job) => job.id)).toEqual([11]);
  expect(plan.retry).toBe(false);
  // Attempt 2 refuses it the same way.
  expect(planRetry(runApi([neverStarted, validate]), "5", 2).retry).toBe(false);
  // A failure whose name matches no job is not proven to follow.
  const unknown = { ...verify, id: 12, name: "native / Something renamed" };
  expect(planRetry(runApi([neverStarted, unknown]), "5", 1).retry).toBe(false);
  // Nor is one when the workflow cannot be read.
  const unreadable = (path: string, options?: { log?: boolean }) =>
    path.startsWith("contents/")
      ? (() => {
          throw new Error("404");
        })()
      : runApi([neverStarted, verify])(path, options);
  expect(planRetry(unreadable, "5", 1).retry).toBe(false);
});

test("the retry runs gh only for admitted jobs and their dependants", async () => {
  const runs: Array<[string, string[]]> = [];
  const run = (file: string, args: string[]) => runs.push([file, args]);
  expect(
    await retryInfrastructure(
      "example/world",
      "5",
      1,
      runApi([neverStarted, validate, signal]),
      run,
    ),
  ).toBe(false);
  expect(runs).toEqual([]);
  expect(
    await retryInfrastructure(
      "example/world",
      "5",
      2,
      runApi([neverStarted, verify, signal]),
      run,
    ),
  ).toBe(true);
  expect(runs).toEqual([
    ["gh", ["run", "rerun", "5", "--failed", "--repo", "example/world"]],
  ]);
  expect(
    await retryInfrastructure("example/world", "5", 3, runApi([]), run),
  ).toBe(false);
  expect(runs).toHaveLength(1);
});

test("job names from real nightly runs resolve to the workflow's jobs and needs", () => {
  const graph = workflowGraph(
    (path) => readFileSync(path, "utf8"),
    ".github/workflows/nightly-native.yml",
  );
  const one = (name: string) => {
    const ids = graph.match(name);
    expect(ids, name).toHaveLength(1);
    return ids[0]!;
  };
  const walk = one("native / release-walk / Release walk (darwin-arm64)");
  const npm = one("native / npm fresh install (macos-15)");
  const pkg = one("native / Package darwin-arm64");
  const archives = one("native / Verify complete archive set");
  const frozen = one(validate.name);
  expect(graph.requires(one("signal"))).toContain(walk);
  expect(graph.requires(one("signal"))).toContain(npm);
  expect(graph.requires(archives)).toContain(pkg);
  expect(graph.requires(walk)).toContain(pkg);
  expect(graph.requires(frozen).size).toBe(0);
  expect(graph.requires(archives)).not.toContain(npm);
  expect(graph.match("native / Package")).toEqual([]);
});

test("job logs are read with escape sequences allowed, falling back for an older gh", () => {
  const calls: string[][] = [];
  const run = ((_file: string, args: readonly string[]) => {
    calls.push([...args]);
    if (args.includes("--allow-escape-sequences") && calls.length === 1)
      throw new Error("unknown flag: --allow-escape-sequences");
    return "log text";
  }) as unknown as typeof import("node:child_process").execFileSync;
  const api = ghApi("example/world", run);
  expect(api("actions/jobs/1/logs", { log: true })).toBe("log text");
  expect(calls).toEqual([
    [
      "api",
      "repos/example/world/actions/jobs/1/logs",
      "--allow-escape-sequences",
    ],
    ["api", "repos/example/world/actions/jobs/1/logs"],
  ]);
  calls.length = 0;
  api("actions/runs/1/jobs");
  expect(calls).toEqual([["api", "repos/example/world/actions/runs/1/jobs"]]);
});
