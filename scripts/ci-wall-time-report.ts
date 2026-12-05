import assert from "node:assert/strict";
import { appendFileSync } from "node:fs";

/** @internal Read/write transport; tests supply immutable synthetic API pages. */
export type ReportAPI = (path: string, body?: unknown) => Promise<unknown>;
type Run = {
  id: number;
  run_attempt: number;
  status: string;
  conclusion: string | null;
  event: string;
  created_at: string;
  run_started_at: string;
};
type Job = {
  name?: string;
  conclusion: string | null;
  created_at?: string | null;
  started_at: string | null;
  completed_at: string | null;
};
type Sample = { run: Run; jobs: number; seconds: number | null };
const START = "<!-- ci-wall-time:start -->";
const END = "<!-- ci-wall-time:end -->";
const TITLE = "CI wall-time regression report";
const count = (n: number) => Number.isSafeInteger(n) && n > 0;

/** @internal Linear interpolation over ordered observations, including the even median. */
export function percentile(values: number[], p: number): number | null {
  if (!values.length) return null;
  const ordered = [...values].sort((a, b) => a - b);
  const index = (ordered.length - 1) * p;
  const lower = Math.floor(index),
    upper = Math.ceil(index);
  return (
    ordered[lower]! + (ordered[upper]! - ordered[lower]!) * (index - lower)
  );
}
const duration = (seconds: number | null) =>
  seconds === null ? "unknown" : `${(seconds / 60).toFixed(2)} min`;

/** @internal One bounded daily snapshot, never a status wait or PR merge check. */
export async function wallTimeReport(
  api: ReportAPI,
  repository: string,
): Promise<string> {
  assert(/^[\w.-]+\/[\w.-]+$/.test(repository), "Invalid repository");
  const runs: Run[] = [];
  const seen = new Set<number>();
  let exhausted = false;
  for (let page = 1; page <= 10 && runs.length < 50; page++) {
    const data = (await api(
      `actions/workflows/ci.yml/runs?event=pull_request&status=completed&per_page=100&page=${page}`,
    )) as { workflow_runs: Run[] };
    assert(Array.isArray(data.workflow_runs), "Missing CI runs page");
    if (!data.workflow_runs.length) {
      exhausted = true;
      break;
    }
    for (const run of data.workflow_runs) {
      if (
        run.event !== "pull_request" ||
        run.status !== "completed" ||
        !run.conclusion ||
        run.conclusion === "cancelled"
      )
        continue;
      assert(count(run.id) && count(run.run_attempt), "Invalid run identity");
      if (!seen.has(run.id) && runs.length < 50) {
        seen.add(run.id);
        runs.push(run);
      }
    }
    // A short page is not a promise that GitHub has no later page.
  }
  const samples: Sample[] = [];
  const jobTimings = new Map<
    string,
    { count: number; queue: number[]; execution: number[] }
  >();
  const elapsed = (start: string | null | undefined, end: string | null) => {
    const seconds = (Date.parse(end || "") - Date.parse(start || "")) / 1000;
    return Number.isFinite(seconds) && seconds >= 0 ? [seconds] : [];
  };
  for (const run of runs) {
    const jobs: Job[] = [];
    let complete = false;
    for (let page = 1; page <= 5; page++) {
      const data = (await api(
        `actions/runs/${run.id}/attempts/${run.run_attempt}/jobs?per_page=100&page=${page}`,
      )) as { jobs: Job[] };
      assert(Array.isArray(data.jobs), "Missing run jobs");
      jobs.push(...data.jobs);
      if (data.jobs.length < 100) {
        complete = true;
        break;
      }
    }
    assert(complete, `Job pagination exceeds 500 jobs for run ${run.id}`);
    const active = jobs.filter((job) => job.conclusion !== "skipped");
    for (const job of active) {
      const name = (job.name || "Unknown job").replace(/[|`<>\r\n]/g, " ");
      const timings = jobTimings.get(name) ?? {
        count: 0,
        queue: [],
        execution: [],
      };
      timings.count++;
      timings.queue.push(...elapsed(job.created_at, job.started_at));
      timings.execution.push(...elapsed(job.started_at, job.completed_at));
      jobTimings.set(name, timings);
    }
    // Rerun idle time between attempts is not CI execution/queue wall time.
    const start = Date.parse(
      run.run_attempt === 1 ? run.created_at : run.run_started_at,
    );
    const ends = active.map((job) => Date.parse(job.completed_at || ""));
    const end = Math.max(...ends);
    const seconds =
      active.length &&
      Number.isFinite(start) &&
      ends.every(Number.isFinite) &&
      end >= start
        ? (end - start) / 1000
        : null;
    samples.push({ run, jobs: active.length, seconds });
  }
  const walls = samples.flatMap((sample) =>
    sample.seconds === null ? [] : [sample.seconds],
  );
  const p50 = percentile(walls, 0.5),
    p90 = percentile(walls, 0.9);
  const excess = samples.filter((sample) => sample.jobs > 16);
  const lines = [
    START,
    "## Latest PR CI sample",
    "",
    `${samples.length} most recent completed, non-cancelled pull_request runs of CI; latest attempt only. Failures and timeouts remain in the sample.`,
    "",
    "Informational daily report; never blocks merges or starts a per-run workflow.",
    "",
    "| Metric | p50 | p90 |",
    "| --- | ---: | ---: |",
    `| CI wall time | ${duration(p50)} | ${duration(p90)} |`,
    `| Executed jobs | ${
      percentile(
        samples.map((sample) => sample.jobs),
        0.5,
      )?.toFixed(1) ?? "unknown"
    } | ${
      percentile(
        samples.map((sample) => sample.jobs),
        0.9,
      )?.toFixed(1) ?? "unknown"
    } |`,
    "",
    p50 === null
      ? "Wall-time p50 unavailable."
      : p50 > 420
        ? "**REGRESSION: p50 CI wall time exceeds 7 minutes.**"
        : "p50 CI wall time is within 7 minutes.",
    excess.length
      ? `**REGRESSION: ${excess.length} run(s) exceed 16 executed jobs.**`
      : "No sampled run exceeds 16 executed jobs.",
    ...(walls.length < samples.length
      ? [
          `Incomplete wall-time evidence: ${samples.length - walls.length} run(s) have missing/invalid timestamps; these are excluded from wall-time percentiles, never counted as zero.`,
        ]
      : []),
    ...(samples.length < 50
      ? [
          `Sample has fewer than 50 runs (${exhausted ? "available history exhausted" : "bounded 1,000-run discovery exhausted"}).`,
        ]
      : []),
    "",
    "Wall time includes initial queueing: workflow created_at to the latest non-skipped job completion. Reruns start at run_started_at for the latest attempt. Job counts include matrix/reusable runner leaves and exclude skipped jobs. Percentiles use linear interpolation.",
    "",
    "| Run / attempt | Wall time | Jobs |",
    "| --- | ---: | ---: |",
    ...samples.map(
      (sample) =>
        `| [${sample.run.id} / ${sample.run.run_attempt}](https://github.com/${repository}/actions/runs/${sample.run.id}/attempts/${sample.run.run_attempt}) | ${duration(sample.seconds)} | ${sample.jobs}${sample.jobs > 16 ? " **OVER 16**" : ""} |`,
    ),
    "",
    "### Job queue and execution split",
    "",
    "Queue is job created_at → started_at; execution is started_at → completed_at. Parallel job waits overlap and must not be added to wall time. Dependency waits before job creation are excluded. Missing, invalid and negative durations are excluded independently; observation counts expose incomplete evidence. Latest attempt only, including failures and timeouts.",
    "",
    "| Job | Queue observations | Queue p50 | Queue p90 | Execution observations | Execution p50 | Execution p90 |",
    "| --- | ---: | ---: | ---: | ---: | ---: | ---: |",
    ...[...jobTimings]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(
        ([name, timings]) =>
          `| ${name} | ${timings.queue.length}/${timings.count} | ${duration(percentile(timings.queue, 0.5))} | ${duration(percentile(timings.queue, 0.9))} | ${timings.execution.length}/${timings.count} | ${duration(percentile(timings.execution, 0.5))} | ${duration(percentile(timings.execution, 0.9))} |`,
      ),
    "",
    END,
  ];
  return lines.join("\n");
}

/** @internal Preserve owner notes; never add daily issue comments or duplicate the issue. */
export async function updateWallTimeIssue(api: ReportAPI, report: string) {
  let existing: { number: number; body: string } | undefined;
  let complete = false;
  for (let page = 1; page <= 10; page++) {
    const issues = (await api(
      `issues?state=all&labels=ci-wall-time&per_page=100&page=${page}`,
    )) as Array<{
      number: number;
      title: string;
      body: string;
      pull_request?: unknown;
      user?: { login: string };
    }>;
    assert(Array.isArray(issues), "Missing tracking issues");
    const found = issues.filter(
      (issue) =>
        !issue.pull_request &&
        issue.title === TITLE &&
        issue.body?.includes(START) &&
        ["github-actions[bot]", "IvoryHeart", "socialvibing[bot]"].includes(
          issue.user?.login ?? "",
        ),
    );
    assert(
      found.length <= 1 && !(existing && found.length),
      "Duplicate CI wall-time tracking issues",
    );
    existing = found[0] ?? existing;
    if (issues.length < 100) {
      complete = true;
      break;
    }
  }
  assert(
    complete,
    "Tracking issue lookup exceeds 1,000 issues; refusing to create a duplicate",
  );
  if (!existing) {
    await api("labels", {
      name: "ci-wall-time",
      color: "1D76DB",
      description: "Daily advisory CI wall-time and job-count report",
    });
    return api("issues", {
      title: TITLE,
      body: report,
      labels: ["ci-wall-time"],
    });
  }
  const start = existing.body.indexOf(START),
    end = existing.body.indexOf(END);
  assert(end > start, "Invalid managed report boundary");
  const body =
    existing.body.slice(0, start) +
    report +
    existing.body.slice(end + END.length);
  if (body !== existing.body) await api(`issues/${existing.number}`, { body });
}

if (import.meta.main) {
  const repository = process.env.GITHUB_REPOSITORY;
  const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
  assert(
    repository && /^[\w.-]+\/[\w.-]+$/.test(repository) && token,
    "Missing repository/token",
  );
  const api: ReportAPI = async (path, body) => {
    const response = await fetch(
      `https://api.github.com/repos/${repository}/${path}`,
      {
        method:
          body === undefined
            ? "GET"
            : path.startsWith("issues/")
              ? "PATCH"
              : "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/vnd.github+json",
          "Content-Type": "application/json",
          "X-GitHub-Api-Version": "2022-11-28",
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      },
    );
    if (path === "labels" && response.status === 422) return undefined;
    assert(response.ok, `CI wall-time API failed (${response.status})`);
    return response.json();
  };
  const report = await wallTimeReport(api, repository);
  await updateWallTimeIssue(api, report);
  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, report);
}
