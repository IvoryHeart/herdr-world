/** Infrastructure-only retries; product failures retain their original evidence.
 *
 * A failed job whose signature is infrastructure gets one retry. A job GitHub
 * never gave a hosted runner ran nothing, so it may be rerun twice: GitHub
 * marks it cancelled after its own acquisition attempts (macOS capacity), and
 * a single rerun can lose its runner the same way.
 */
import { execFileSync } from "node:child_process";

type FailedJob = {
  id: number;
  name: string;
  conclusion: string | null;
  runner_name?: string | null;
  steps?: Array<{ name: string; conclusion: string | null }>;
};

/** GitHub's check-run annotation on a job no hosted runner ever picked up. */
const NOT_ACQUIRED = /not acquired by Runner/i;

/** @internal A job that never started: no runner, no steps and GitHub's
 * acquisition annotation. GitHub reports it as cancelled (sometimes failure). */
export function runnerNeverAcquired(
  job: FailedJob,
  annotations: readonly string[],
): boolean {
  return (
    (job.conclusion === "cancelled" || job.conclusion === "failure") &&
    !job.runner_name &&
    !job.steps?.length &&
    annotations.some((message) => NOT_ACQUIRED.test(message))
  );
}

/** @internal */
export function infrastructureFailure(job: FailedJob, log: string): boolean {
  if (job.conclusion !== "failure") return false;
  if (!job.runner_name && !job.steps?.length) return true;
  const failed = job.steps?.find((step) => step.conclusion === "failure");
  const setup =
    /^(Set up job|Set up runner|.*setup-bun.*|.*setup-node.*|.*setup-java.*|.*checkout.*|.*bun install.*|.*[Dd]ownload.*artifact.*)$/.test(
      failed?.name ?? "",
    );
  return (
    (setup &&
      /403|429|5\d\d|ENOTFOUND|ECONNRESET|timed? ?out|not acquired by Runner|failed to download/i.test(
        log,
      )) ||
    /not acquired by Runner|artifact.*(?:ENOTFOUND|ECONNRESET)|(?:download|setup|docker).*(?:ENOTFOUND|ECONNRESET|service unavailable)/i.test(
      log,
    )
  );
}

/** @internal Reruns another attempt may make: never-started jobs twice, other
 * infrastructure failures once. */
export function retryAllowed(
  attempt: number,
  kinds: { neverAcquired: number; infrastructure: number },
): boolean {
  if (attempt === 1) return kinds.neverAcquired + kinds.infrastructure > 0;
  return attempt === 2 && kinds.neverAcquired > 0;
}

type Api = (path: string, options?: { log?: boolean }) => string;

/** @internal Job logs carry terminal colour codes, which current gh refuses to
 * print without --allow-escape-sequences; an older gh without the flag reads
 * them plainly. */
export const ghApi =
  (repo: string, run = execFileSync): Api =>
  (path, options) => {
    const args = ["api", `repos/${repo}/${path}`];
    if (options?.log)
      try {
        return run("gh", [...args, "--allow-escape-sequences"], {
          encoding: "utf8",
        });
      } catch {
        /* Fall through: a gh without the flag. */
      }
    return run("gh", args, { encoding: "utf8" });
  };

/** @internal Which jobs of an attempt are infrastructure, read-only. */
export function planRetry(api: Api, runId: string, attempt: number) {
  const jobs: FailedJob[] = JSON.parse(
    api(`actions/runs/${runId}/jobs?per_page=100`),
  ).jobs;
  const neverAcquired: FailedJob[] = [];
  const infrastructure: FailedJob[] = [];
  for (const job of jobs) {
    if (job.conclusion !== "failure" && job.conclusion !== "cancelled")
      continue;
    if (!job.runner_name && !job.steps?.length) {
      let annotations: string[] = [];
      try {
        annotations = (
          JSON.parse(api(`check-runs/${job.id}/annotations`)) as Array<{
            message: string;
          }>
        ).map((annotation) => annotation.message);
      } catch {
        /* No annotations: not a recognisable acquisition failure. */
      }
      if (runnerNeverAcquired(job, annotations)) {
        neverAcquired.push(job);
        continue;
      }
    }
    if (job.conclusion !== "failure") continue;
    let log = "";
    try {
      log = api(`actions/jobs/${job.id}/logs`, { log: true });
    } catch {
      /* Runner acquisition may have no log. */
    }
    if (infrastructureFailure(job, log)) infrastructure.push(job);
  }
  return {
    neverAcquired,
    infrastructure,
    retry: retryAllowed(attempt, {
      neverAcquired: neverAcquired.length,
      infrastructure: infrastructure.length,
    }),
  };
}

export async function retryInfrastructure(
  repo: string,
  runId: string,
  attempt: number,
): Promise<boolean> {
  if (attempt !== 1 && attempt !== 2) return false;
  const plan = planRetry(ghApi(repo), runId, attempt);
  if (!plan.retry) return false;
  const count = plan.neverAcquired.length + plan.infrastructure.length;
  // Rerun failed and cancelled jobs and their dependants.
  execFileSync("gh", ["run", "rerun", runId, "--failed", "--repo", repo], {
    stdio: "inherit",
  });
  console.log(
    `Retried infrastructure failure (${count} jobs, ${plan.neverAcquired.length} never started); the issue remains until green.`,
  );
  return true;
}

if (import.meta.main)
  await retryInfrastructure(
    process.env.GITHUB_REPOSITORY!,
    process.env.SOURCE_RUN!,
    Number(process.env.SOURCE_ATTEMPT),
  );
