import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import {
  percentile,
  updateWallTimeIssue,
  wallTimeReport,
  type ReportAPI,
} from "./ci-wall-time-report";
const at = (seconds: number) =>
  new Date(Date.UTC(2026, 0, 1) + seconds * 1000).toISOString();
const run = (id: number, conclusion = "success", attempt = 1) => ({
  id,
  event: "pull_request",
  status: "completed",
  conclusion,
  run_attempt: attempt,
  created_at: at(0),
  run_started_at: at(100),
});
const jobs = (count: number, end = 420) =>
  Array.from({ length: count }, () => ({
    conclusion: "success",
    started_at: at(10),
    completed_at: at(end),
  }));

test("p50 averages the middle observations; p90 interpolates without mutating samples", () => {
  const values = [600, 120, 480, 240];
  expect(percentile(values, 0.5)).toBe(360);
  expect(percentile(values, 0.9)).toBe(564);
  expect(values).toEqual([600, 120, 480, 240]);
  expect(percentile([], 0.5)).toBeNull();
});

test("daily job split measures queue separately from execution and excludes invalid observations", async () => {
  const report = await wallTimeReport(async (path) => {
    if (path.includes("workflows/ci.yml"))
      return {
        workflow_runs: path.endsWith("page=1") ? [run(3), run(2), run(1)] : [],
      };
    const id = Number(path.match(/runs\/(\d+)/)![1]);
    return {
      jobs: [
        {
          name: "Models | group",
          conclusion: "success",
          created_at: at(20),
          started_at: at(id === 1 ? 10 : id * 30),
          completed_at: at(id * 30 + 60),
        },
        {
          name: "Skipped",
          conclusion: "skipped",
          created_at: at(0),
          started_at: at(0),
          completed_at: at(9999),
        },
      ],
    };
  }, "example/world");
  expect(report).toContain(
    "| Models   group | 2/3 | 0.92 min | 1.12 min | 3/3 | 1.00 min | 1.27 min |",
  );
  expect(report).toContain("Parallel job waits overlap");
  expect(report).not.toContain("| Skipped |");
});

test("last 50 completed PR runs exclude cancellations, keep failures and report >7m and >16 jobs", async () => {
  const paths: string[] = [];
  const runs = [
    run(999, "cancelled"),
    { ...run(998), status: "in_progress" },
    { ...run(997), event: "push" },
    ...Array.from({ length: 55 }, (_, i) =>
      run(100 - i, i === 0 ? "failure" : "success"),
    ),
  ];
  const report = await wallTimeReport(async (path) => {
    paths.push(path);
    if (path.includes("workflows/ci.yml")) return { workflow_runs: runs };
    return {
      jobs: [
        ...jobs(path.includes("/100/") ? 17 : 16, 480),
        { conclusion: "skipped", completed_at: at(9999) },
      ],
    };
  }, "example/world");
  expect(paths).toHaveLength(51);
  expect(paths[0]).toContain("event=pull_request&status=completed");
  expect(report).toContain("50 most recent");
  expect(report).toContain("| CI wall time | 8.00 min | 8.00 min |");
  expect(report).toContain("| Executed jobs | 16.0 | 16.0 |");
  expect(report).toContain("REGRESSION: p50 CI wall time exceeds 7 minutes");
  expect(report).toContain("REGRESSION: 1 run(s) exceed 16 executed jobs");
  expect(report).toContain("[100 / 1]");
  expect(report).not.toContain("[50 / 1]");
});

test("pagination crosses cancelled pages; reruns exclude idle gaps and retain actual job counts", async () => {
  const paths: string[] = [];
  const report = await wallTimeReport(async (path) => {
    paths.push(path);
    if (path.includes("workflows/ci.yml")) {
      if (path.endsWith("page=1"))
        return { workflow_runs: [run(10, "cancelled")] };
      if (path.endsWith("page=2"))
        return { workflow_runs: [run(9, "timed_out", 2)] };
      return { workflow_runs: [] };
    }
    if (path.endsWith("page=1")) return { jobs: jobs(100, 520) };
    return { jobs: jobs(1, 500) };
  }, "example/world");
  expect(paths).toHaveLength(5);
  expect(paths[3]).toContain("/attempts/2/jobs");
  expect(report).toContain("| CI wall time | 7.00 min | 7.00 min |");
  expect(report).toContain("p50 CI wall time is within 7 minutes");
  expect(report).toContain("**OVER 16**");
  expect(report).toContain("101");
  expect(report).toContain("available history exhausted");
});

test("missing timestamps are unknown rather than zero and an empty sample makes no timing claim", async () => {
  const report = await wallTimeReport(
    async (path) =>
      path.includes("workflows/ci.yml")
        ? { workflow_runs: path.endsWith("page=1") ? [run(2), run(1)] : [] }
        : {
            jobs: path.includes("/2/")
              ? [{ conclusion: "success", completed_at: null }]
              : jobs(16, 300),
          },
    "example/world",
  );
  expect(report).toContain("1 run(s) have missing/invalid timestamps");
  expect(report).toContain("| CI wall time | 5.00 min | 5.00 min |");
  expect(report).toContain("No sampled run exceeds 16");
  const empty = await wallTimeReport(
    async () => ({ workflow_runs: [] }),
    "example/world",
  );
  expect(empty).toContain("p50 unavailable");
  expect(empty).toContain("0 most recent");
});

test("API failures and bounded discovery never invent passing or complete evidence", async () => {
  await expect(
    wallTimeReport(async () => {
      throw new Error("API down");
    }, "example/world"),
  ).rejects.toThrow("API down");
  let requests = 0;
  const bounded = await wallTimeReport(async () => {
    requests++;
    return { workflow_runs: [run(1, "cancelled")] };
  }, "example/world");
  expect(requests).toBe(10);
  expect(bounded).toContain("bounded 1,000-run discovery exhausted");
  await expect(
    wallTimeReport(
      async (path) =>
        path.includes("workflows/ci.yml")
          ? { workflow_runs: path.endsWith("page=1") ? [run(1)] : [] }
          : { jobs: jobs(100) },
      "example/world",
    ),
  ).rejects.toThrow("pagination exceeds");
});

test("daily writer creates one tracking issue then edits its managed body without adding comments", async () => {
  const writes: Array<{ path: string; body: any }> = [];
  const report =
    "<!-- ci-wall-time:start -->\nnew report\n<!-- ci-wall-time:end -->";
  const api: ReportAPI = async (path, body) => {
    if (body !== undefined) {
      writes.push({ path, body });
      return {};
    }
    return [];
  };
  await updateWallTimeIssue(api, report);
  expect(writes.map((write) => write.path)).toEqual(["labels", "issues"]);
  expect(writes[1]!.body.labels).toEqual(["ci-wall-time"]);
  const original =
    "Owner note\n<!-- ci-wall-time:start -->\nold report\n<!-- ci-wall-time:end -->\nFollow-up";
  const existingAPI: ReportAPI = async (path, body) => {
    if (body !== undefined) {
      writes.push({ path, body });
      return {};
    }
    return [
      {
        number: 42,
        title: "CI wall-time regression report",
        body: original,
        user: { login: "github-actions[bot]" },
      },
    ];
  };
  await updateWallTimeIssue(existingAPI, report);
  expect(writes[2]!.path).toBe("issues/42");
  expect(writes[2]!.body.body).toBe(`Owner note\n${report}\nFollow-up`);
  expect(writes.some((write) => write.path.includes("comments"))).toBe(false);
});

test("untrusted markers do not hijack the issue, and identical daily data makes no write", async () => {
  const report = "<!-- ci-wall-time:start -->x<!-- ci-wall-time:end -->";
  const writes: string[] = [];
  await updateWallTimeIssue(async (path, body) => {
    if (body !== undefined) {
      writes.push(path);
      return {};
    }
    return [
      {
        number: 1,
        title: "CI wall-time regression report",
        body: report,
        user: { login: "contributor" },
      },
      {
        number: 2,
        title: "CI wall-time regression report",
        body: report,
        user: { login: "IvoryHeart" },
      },
    ];
  }, report);
  expect(writes).toEqual([]);
});

test("daily workflow stays advisory and has no PR, push or workflow-run trigger", () => {
  const workflow = Bun.YAML.parse(
    readFileSync(
      new URL("../.github/workflows/ci-wall-time.yml", import.meta.url),
      "utf8",
    ),
  ) as any;
  expect(Object.keys(workflow.on).sort()).toEqual([
    "schedule",
    "workflow_dispatch",
  ]);
  expect(workflow.on.schedule).toHaveLength(1);
  expect(workflow.permissions).toEqual({
    contents: "read",
    actions: "read",
    issues: "write",
  });
  expect(workflow.concurrency["cancel-in-progress"]).toBe(false);
  expect(Object.keys(workflow.jobs)).toEqual(["report"]);
  expect(workflow.jobs.report.steps[0].with.ref).toContain("default_branch");
  expect(workflow.jobs.report.steps.at(-1).run).toBe(
    "bun scripts/ci-wall-time-report.ts",
  );
});
