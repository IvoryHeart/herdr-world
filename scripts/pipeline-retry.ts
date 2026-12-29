/** Infrastructure-only retries; product failures retain their original evidence.
 *
 * A failed job whose signature is infrastructure gets one retry. A job GitHub
 * never gave a hosted runner ran nothing, so it may be rerun twice: GitHub
 * marks it cancelled after its own acquisition attempts (macOS capacity), and
 * a single rerun can lose its runner the same way.
 *
 * A retry reruns only those admitted jobs and the jobs that need them. Every
 * other failed or cancelled job must need an admitted one (read from the
 * run's workflow and the local workflows it calls); one that does not, or
 * whose name matches no single job there, is independent evidence and the run
 * is not retried at all.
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

type RawJob = {
  name?: string;
  needs?: string | string[];
  uses?: string;
  strategy?: { matrix?: unknown };
};
type GraphNode = {
  pattern: RegExp;
  needs: string[];
  parent?: string;
  children: string[];
};

const EXPRESSION = /\$\{\{[\s\S]*?\}\}/g;
const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** @internal The jobs of a workflow and the local workflows it calls, as the
 * names GitHub shows for them and what each one needs. A called job is shown
 * as "<caller> / <job>", needs what its caller needs, and a job that needs the
 * caller needs every called job. */
export function workflowGraph(read: (path: string) => string, path: string) {
  const nodes = new Map<string, GraphNode>();
  const add = (
    file: string,
    prefix: string,
    scope: string,
    parent: string | undefined,
    depth: number,
  ): string[] => {
    if (depth > 10)
      throw new Error(`${file}: reusable workflows nest too deep`);
    const jobs =
      (Bun.YAML.parse(read(file)) as { jobs?: Record<string, RawJob> }).jobs ??
      {};
    return Object.entries(jobs).map(([key, job]) => {
      const id = `${scope}${key}`;
      // Expressions become wildcards; a matrix job without its own matrix
      // expression is shown with its values appended.
      const shown =
        (job.name ?? key).split(EXPRESSION).map(literal).join(".*") +
        (job.strategy?.matrix ? "(?: \\(.*\\))?" : "");
      const node: GraphNode = {
        pattern: new RegExp(`^${prefix}${shown}$`),
        needs: [job.needs ?? []].flat().map((need) => `${scope}${need}`),
        parent,
        children: [],
      };
      nodes.set(id, node);
      if (job.uses?.startsWith("./"))
        node.children = add(
          job.uses,
          `${prefix}${shown} / `,
          `${id}/`,
          id,
          depth + 1,
        );
      return id;
    });
  };
  add(path, "", "", undefined, 0);
  const descendants = (id: string): string[] =>
    (nodes.get(id)?.children ?? []).flatMap((child) => [
      child,
      ...descendants(child),
    ]);
  return {
    /** Runnable jobs whose shown name matches. */
    match: (name: string) =>
      [...nodes]
        .filter(([, node]) => !node.children.length && node.pattern.test(name))
        .map(([id]) => id),
    /** Every job the given job needs, directly or through others. */
    requires(id: string): Set<string> {
      const seen = new Set<string>();
      const queue = [id];
      const visit = (next: string) => {
        if (seen.has(next)) return;
        seen.add(next);
        queue.push(next);
      };
      while (queue.length) {
        let scope = nodes.get(queue.pop()!);
        for (
          ;
          scope;
          scope = scope.parent ? nodes.get(scope.parent) : undefined
        )
          for (const need of scope.needs) {
            visit(need);
            descendants(need).forEach(visit);
          }
      }
      return seen;
    },
  };
}

/** @internal Failed or cancelled jobs that need none of the admitted ones. */
export function independentJobs(
  graph: ReturnType<typeof workflowGraph>,
  failed: readonly FailedJob[],
  admitted: readonly FailedJob[],
): FailedJob[] {
  const only = (job: FailedJob) => {
    const ids = graph.match(job.name);
    return ids.length === 1 ? ids[0] : undefined;
  };
  const sources = admitted.map(only).filter((id) => id !== undefined);
  return failed.filter((job) => {
    if (admitted.includes(job)) return false;
    const id = only(job);
    if (!id) return true;
    const needs = graph.requires(id);
    return !sources.some((source) => needs.has(source));
  });
}

/** @internal Which jobs of an attempt are infrastructure, and whether all
 * other failures follow from them, read-only. */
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
  const allowed = retryAllowed(attempt, {
    neverAcquired: neverAcquired.length,
    infrastructure: infrastructure.length,
  });
  // Attempt 2 admits only never-started jobs: other infrastructure had its retry.
  const admitted = [...neverAcquired, ...(attempt === 1 ? infrastructure : [])];
  const failed = jobs.filter(
    (job) => job.conclusion === "failure" || job.conclusion === "cancelled",
  );
  let independent = failed.filter((job) => !admitted.includes(job));
  if (allowed && independent.length)
    try {
      const run = JSON.parse(api(`actions/runs/${runId}`)) as {
        path: string;
        head_sha: string;
      };
      const read = (path: string) =>
        Buffer.from(
          JSON.parse(api(`contents/${path}?ref=${run.head_sha}`)).content,
          "base64",
        ).toString("utf8");
      independent = independentJobs(
        workflowGraph(read, run.path.replace(/@.*$/, "")),
        failed,
        admitted,
      );
    } catch {
      /* An unreadable workflow proves no dependency: keep them independent. */
    }
  return {
    neverAcquired,
    infrastructure,
    independent,
    retry: allowed && !independent.length,
  };
}

/** @internal Every failed or cancelled job is admitted or needs an admitted
 * one, so rerunning failed jobs and their dependants reruns exactly the
 * admitted jobs and their dependants. */
export const rerunCommand = (repo: string, runId: string) => [
  "run",
  "rerun",
  runId,
  "--failed",
  "--repo",
  repo,
];

export async function retryInfrastructure(
  repo: string,
  runId: string,
  attempt: number,
  api: Api = ghApi(repo),
  run: (file: string, args: string[]) => unknown = (file, args) =>
    execFileSync(file, args, { stdio: "inherit" }),
): Promise<boolean> {
  if (attempt !== 1 && attempt !== 2) return false;
  const plan = planRetry(api, runId, attempt);
  if (!plan.retry) {
    if (plan.independent.length)
      console.log(
        `Not retried: ${plan.independent.map((job) => job.name).join(", ")} failed on its own.`,
      );
    return false;
  }
  const count = plan.neverAcquired.length + plan.infrastructure.length;
  run("gh", rerunCommand(repo, runId));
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
