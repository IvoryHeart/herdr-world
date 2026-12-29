import { expect, test } from "bun:test";
import {
  ghApi,
  infrastructureFailure,
  planRetry,
  retryAllowed,
  runnerNeverAcquired,
} from "./pipeline-retry";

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

test("a plan reruns never-started jobs and keeps product failures as evidence", () => {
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
    steps: [
      { name: "Run bun scripts/nightly-native.ts", conclusion: "failure" },
    ],
  };
  const fetched: string[] = [];
  const api = (path: string, options?: { log?: boolean }) => {
    fetched.push(`${path}${options?.log ? " (log)" : ""}`);
    if (path === "actions/runs/5/jobs?per_page=100")
      return JSON.stringify({
        jobs: [
          neverStarted,
          verify,
          signal,
          { ...verify, id: 10, conclusion: "success" },
        ],
      });
    if (path === "check-runs/7/annotations")
      return JSON.stringify(acquisition.map((message) => ({ message })));
    if (path.endsWith("/logs")) return "missing darwin-arm64 archive";
    throw new Error(`unexpected ${path}`);
  };
  const plan = planRetry(api, "5", 1);
  expect(plan.neverAcquired.map((job) => job.id)).toEqual([7]);
  expect(plan.infrastructure).toEqual([]);
  expect(plan.retry).toBe(true);
  expect(fetched).toEqual([
    "actions/runs/5/jobs?per_page=100",
    "check-runs/7/annotations",
    "actions/jobs/8/logs (log)",
    "actions/jobs/9/logs (log)",
  ]);
  // Product failures alone never earn a retry.
  const product = (path: string) =>
    path === "actions/runs/6/jobs?per_page=100"
      ? JSON.stringify({ jobs: [verify] })
      : "expected version 0.3.8 but got 0.3.7";
  expect(planRetry(product, "6", 1).retry).toBe(false);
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
