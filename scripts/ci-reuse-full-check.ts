import { appendFileSync, readFileSync } from "node:fs";
import { ciRunsBetween } from "./ci-run-history";
import {
  validationProofFromLog,
  sameValidationSelection,
  type ValidationProof,
  type ValidationOrigin,
} from "./ci-validation-proof";
import {
  repositorySelection,
  fullValidationSelection,
  isDocumentationPath,
  type ValidationSelection,
} from "./validation-scope";
import { execFileSync, spawnSync } from "node:child_process";

type Step = { name: string; conclusion: string | null };
type Job = {
  id: number;
  run_id: number;
  run_attempt: number;
  name: string;
  conclusion: string | null;
  steps: Step[];
};
type TestedSource = {
  checkoutSha: string;
  commitSha: string;
  parents: string[];
  /** The tested checkout commit's tree: identical trees are identical code and workflows. */
  tree?: string;
  validation?: ValidationProof;
};
type Run = {
  id: number;
  run_attempt: number;
  head_sha: string;
  conclusion: string | null;
  status?: string;
  pull_requests: Array<{
    number: number;
    base: { sha: string };
    head: { sha: string };
  }>;
};

/**
 * Scope identity and legacy description-step identity used when reading older runs.
 * Current CI checks descriptions in Delivery and chooses scope independently.
 * @internal
 */
export const SCOPE_JOB = "Validation scope";
/** @internal */
export const DESCRIPTION_STEP = "Check PR description";
/** @internal */
export const SCOPE_STEP = "Determine validation scope";
/**
 * The scope job's step that fails when a title, description or label change
 * meets a head whose latest result is red (mode `hold`).
 * @internal
 */
export const HOLD_STEP = "Hold the head's red result";

/**
 * A legacy run failed only because `check:pr-body` rejected the description: the
 * scope job failed at the description step and never chose a scope, so every
 * code job was skipped and only the report jobs failed after it.
 */
function descriptionOnlyFailure(run: Run, jobs: Job[]): boolean {
  if (run.conclusion !== "failure") return false;
  const scope = jobs.filter(({ name }) => name === SCOPE_JOB);
  if (scope.length !== 1) return false;
  const [job] = scope;
  const step = (name: string) =>
    job.steps.find((step) => step.name === name)?.conclusion;
  return (
    job.run_id === run.id &&
    job.run_attempt === run.run_attempt &&
    job.conclusion === "failure" &&
    step(DESCRIPTION_STEP) === "failure" &&
    step(SCOPE_STEP) === "skipped"
  );
}

/**
 * The run only held its head's red result for a title, description or label
 * change: it tested no code, so like a description failure it neither hides
 * older evidence nor counts as a verdict of its own. Re-running its failed
 * jobs decides again.
 */
function heldResult(run: Run, jobs: Job[]): boolean {
  if (run.conclusion !== "failure") return false;
  const scope = jobs.filter(({ name }) => name === SCOPE_JOB);
  return (
    scope.length === 1 &&
    scope[0].run_id === run.id &&
    scope[0].run_attempt === run.run_attempt &&
    scope[0].steps.find(({ name }) => name === HOLD_STEP)?.conclusion ===
      "failure"
  );
}

/** The run tested no code: its description was refused, or it held a result. */
function testedNothing(run: Run, jobs: Job[]): boolean {
  return descriptionOnlyFailure(run, jobs) || heldResult(run, jobs);
}

/**
 * A failed description leaf must be checked with the corrected event payload,
 * not held for a rerun of the old payload. All code leaves must have succeeded
 * or been skipped, possibly carried over from an earlier failed-jobs attempt.
 * The failed description and Delivery must belong to the current attempt.
 * This permits fresh validation only: failed Delivery evidence
 * remains a barrier to reuse, including failures while aggregating manifests.
 */
function descriptionLeafOnlyFailure(run: Run, jobs: Job[]): boolean {
  if (
    run.conclusion !== "failure" ||
    jobs.some(
      (job) =>
        job.run_id !== run.id ||
        !Number.isSafeInteger(job.run_attempt) ||
        job.run_attempt < 1 ||
        job.run_attempt > run.run_attempt,
    )
  )
    return false;
  const matches = (name: string, conclusion: string, step?: string) => {
    const matching = jobs.filter((job) => job.name === name);
    return (
      matching.length === 1 &&
      matching[0].conclusion === conclusion &&
      (conclusion !== "failure" ||
        matching[0].run_attempt === run.run_attempt) &&
      (!step ||
        matching[0].steps.find((entry) => entry.name === step)?.conclusion ===
          conclusion)
    );
  };
  const delivery = jobs.find((job) => job.name === "Delivery checks");
  // Packed CI checks the description in Delivery, after code/evidence work.
  // A body repair may request fresh validation only when no other step failed.
  const deliveryDescriptionOnly =
    matches("Delivery checks", "failure", DESCRIPTION_STEP) &&
    delivery!.steps.every(
      (step) =>
        step.name === DESCRIPTION_STEP ||
        step.conclusion === "success" ||
        step.conclusion === "skipped",
    );
  return (
    matches(SCOPE_JOB, "success", SCOPE_STEP) &&
    (matches("PR description", "failure", DESCRIPTION_STEP) ||
      deliveryDescriptionOnly) &&
    matches("Delivery checks", "failure") &&
    jobs.every(
      ({ name, conclusion }) =>
        name === "PR description" ||
        name === "Delivery checks" ||
        conclusion === "success" ||
        conclusion === "skipped",
    )
  );
}

/**
 * The head's latest result on this PR is red. A title, description or label
 * change retests nothing, so it holds that red result instead of running the
 * code jobs again (#1373: an edit after an infrastructure failure doubled the
 * PR's macOS demand). Returns the red run's ID. The newest finished run that
 * tested code decides, on any base; a pass, a cancelled run or an unfinished
 * one is no red result to hold, and the event validates as before.
 * A description-leaf-only failure also permits fresh validation with the new
 * body; it remains failed evidence for reuse.
 *
 * @internal
 */
export async function redHeadResult(
  runs: Run[],
  currentRunId: number,
  prNumber: number,
  headSha: string,
  jobsForRun: (runId: number) => Promise<Job[]>,
): Promise<number | undefined> {
  for (const run of [...runs].sort((left, right) => right.id - left.id)) {
    if (
      run.id === currentRunId ||
      run.head_sha !== headSha ||
      !run.pull_requests.some(
        (pr) => pr.number === prNumber && pr.head.sha === headSha,
      )
    )
      continue;
    if (run.conclusion === "failure" || run.conclusion === "timed_out") {
      const jobs = await jobsForRun(run.id);
      if (testedNothing(run, jobs) || descriptionLeafOnlyFailure(run, jobs))
        continue;
      return run.id;
    }
    return undefined;
  }
  return undefined;
}

/**
 * Reuse passing full or identically selected scoped evidence on this exact
 * PR/base/head. With `earlierBase`, a metadata event also restores the head's
 * latest verdict when it was tested on an earlier commit of the base branch:
 * the event changed no code, so the status stays what it was before main moved.
 */
export async function canReuseFullCheck(
  runs: Run[],
  currentRunId: number,
  prNumber: number,
  baseSha: string,
  headSha: string,
  jobName: string,
  fullStepName: string,
  jobsForRun: (runId: number) => Promise<Job[]>,
  testedSourceForJob: (jobId: number) => Promise<TestedSource | undefined>,
  selection?: ValidationSelection,
  earlierBase?: (sha: string) => Promise<boolean>,
  onEvidence?: (origin: ValidationOrigin) => void,
): Promise<boolean> {
  for (const run of [...runs].sort((left, right) => right.id - left.id)) {
    if (
      run.id === currentRunId ||
      run.head_sha !== headSha ||
      !run.pull_requests.some(
        (pr) =>
          pr.number === prNumber &&
          (earlierBase !== undefined || pr.base.sha === baseSha) &&
          pr.head.sha === headSha,
      )
    )
      continue;
    const jobs =
      run.conclusion === "success" ? undefined : await jobsForRun(run.id);
    // A run stopped by its PR description, or one that only held the head's
    // red result, tested no code, so it does not hide older evidence; a
    // correction to the description can still reuse it.
    if (jobs && testedNothing(run, jobs)) continue;
    // A failed or unfinished candidate may have no aggregate job at all.
    // Its workflow result is still a barrier to older passing evidence.
    if (run.conclusion !== "success") return false;
    const job = (await jobsForRun(run.id)).find(({ name }) => name === jobName);
    if (!job) continue;
    if (job.run_id !== run.id || job.run_attempt !== run.run_attempt)
      return false;
    const fullStep = job.steps.find(({ name }) => name === fullStepName);
    const reuseStep = job.steps.find(
      ({ name }) => name === "Determine validation scope",
    );
    if (job.conclusion !== "success") return false;
    if (
      fullStep?.conclusion !== "success" &&
      fullStep?.conclusion !== "skipped"
    )
      return false;
    const source = await testedSourceForJob(job.id);
    // PR associations are mutable; the checkout commit's ordered parents bind
    // the actual tested merge even when the job used a scoped plan.
    if (
      !source ||
      source.checkoutSha !== source.commitSha ||
      source.parents.length !== 2 ||
      source.parents[1] !== headSha
    )
      return false;
    // Any result on this head is the latest verdict, so a red or unrelated
    // one stops the search instead of exposing older evidence.
    const movedBase = source.parents[0] !== baseSha;
    if (movedBase && !(earlierBase && (await earlierBase(source.parents[0]))))
      return false;
    if (fullStep.conclusion === "success") {
      onEvidence?.({ runId: run.id, attempt: run.run_attempt });
      return true;
    }
    if (reuseStep?.conclusion !== "success") return false;
    const applicable = job.steps.find(
      ({ name }) => name === "Verify applicable or reused results",
    );
    // Docs and tooling proofs reach here only for metadata events; their
    // identical selection binds them exactly as a scoped proof does. On an
    // earlier base the selection was right for that merge, and its verdict is
    // restored as it stood rather than re-derived for the new base.
    if (
      source.validation &&
      ["scoped", "docs", "tooling"].includes(source.validation.mode)
    ) {
      const accepted =
        applicable?.conclusion === "success" &&
        (movedBase ||
          (selection !== undefined &&
            sameValidationSelection(source.validation.selection, selection)));
      if (accepted) onEvidence?.({ runId: run.id, attempt: run.run_attempt });
      return accepted;
    }
    // Reused successes are not fresh evidence. Older jobs without a proof
    // record cannot establish scoped success, but may lead to a full run.
    if (!source.validation || source.validation.mode === "reuse") continue;
    return false;
  }
  return false;
}

/**
 * Find a passing run that already tested this exact tree. A squash merge gives
 * main the tree its PR run tested, and a re-push of the same tree to a PR gives
 * the same merge tree; equal trees also mean an equal ci.yml, so the evidence
 * binds by tree rather than by mutable PR associations.
 *
 * The newest finished run that tested this tree decides: a pass with fresh
 * evidence returns its ID, while a red or cancelled verdict returns nothing so
 * the tree validates afresh. A reused result must resolve to a passing origin
 * on this tree; a legacy alias searches older discovered runs. `requireFull`
 * refuses scoped origins.
 * Returns the reused run's ID, or undefined to validate afresh.
 *
 * @internal
 */
export async function treeEvidence(
  runs: Run[],
  currentRunId: number,
  tree: string,
  jobName: string,
  fullStepName: string,
  jobsForRun: (runId: number) => Promise<Job[]>,
  testedSourceForJob: (jobId: number) => Promise<TestedSource | undefined>,
  options: {
    requireFull: boolean;
    selection?: ValidationSelection;
    acceptScoped?: boolean;
    runForId?: (runId: number) => Promise<Run>;
    runsBetween?: (
      originId: number,
      aliasId: number,
    ) => Promise<Run[] | undefined>;
    onEvidence?: (origin: ValidationOrigin) => void;
  },
): Promise<number | undefined> {
  if (!/^[0-9a-f]{40}$/.test(tree)) return undefined;
  for (const run of [...runs].sort((left, right) => right.id - left.id)) {
    // Unfinished runs are no verdict yet; the newest finished one decides.
    if (run.id === currentRunId || run.conclusion === null) continue;
    const jobs = await jobsForRun(run.id);
    if (testedNothing(run, jobs)) continue;
    const scope = jobs.filter(({ name }) => name === SCOPE_JOB);
    const tested =
      scope.length === 1 &&
      scope[0].run_id === run.id &&
      scope[0].conclusion !== "skipped"
        ? await testedSourceForJob(scope[0].id)
        : undefined;
    if (!tested?.tree) {
      // A run that chose no scope tested nothing; a red run whose tree is
      // unknown may have tested this one, so it stops the search.
      if (run.conclusion === "success" || scope.length === 0) continue;
      return undefined;
    }
    if (tested.tree !== tree) continue;
    if (run.conclusion !== "success") return undefined;
    const job = jobs.find(({ name }) => name === jobName);
    if (
      !job ||
      job.run_id !== run.id ||
      job.run_attempt !== run.run_attempt ||
      job.conclusion !== "success"
    )
      return undefined;
    const source = await testedSourceForJob(job.id);
    if (
      !source?.validation ||
      source.checkoutSha !== source.commitSha ||
      source.tree !== tree
    )
      return undefined;
    if (source.validation.mode === "reuse") {
      const origin = source.validation.origin;
      // Legacy aliases can only lead to a fresh same-tree run in discovery.
      if (!origin) continue;
      if (
        stepResult(job, "Verify applicable or reused results") !== "success" ||
        origin.runId >= run.id
      )
        return undefined;
      const prior =
        runs.find(({ id }) => id === origin.runId) ??
        (await options.runForId?.(origin.runId));
      if (
        !prior ||
        prior.run_attempt !== origin.attempt ||
        prior.conclusion !== "success"
      )
        return undefined;
      // A direct origin lookup proves identity, not the absence of intervening
      // failures. Production reads the unfiltered interval through both
      // endpoints; an off-page origin without that history must stay held.
      const interval = options.runsBetween
        ? await options.runsBetween(prior.id, run.id)
        : runs.some(({ id }) => id === prior.id)
          ? runs.filter(({ id }) => id > prior.id && id < run.id)
          : undefined;
      if (!interval) return undefined;
      // Validate the named origin itself before considering intervening runs;
      // a different-tree or missing origin cannot expose an unrelated success.
      if (
        !(await treeEvidence(
          [prior],
          currentRunId,
          tree,
          jobName,
          fullStepName,
          jobsForRun,
          testedSourceForJob,
          { ...options, onEvidence: undefined },
        ))
      )
        return undefined;
      // Keep all intervening verdicts: a newer failed tree must never expose
      // the origin's older success. IDs decrease strictly, bounding the chain.
      const earlier = new Map(
        runs.filter(({ id }) => id < run.id).map((run) => [run.id, run]),
      );
      for (const candidate of interval) earlier.set(candidate.id, candidate);
      earlier.set(prior.id, prior);
      return treeEvidence(
        [...earlier.values()],
        currentRunId,
        tree,
        jobName,
        fullStepName,
        jobsForRun,
        testedSourceForJob,
        options,
      );
    }
    const step = (name: string) =>
      job.steps.find((step) => step.name === name)?.conclusion;
    if (source.validation.mode === "full") {
      if (step(fullStepName) !== "success") return undefined;
      options.onEvidence?.({ runId: run.id, attempt: run.run_attempt });
      return run.id;
    }
    if (options.requireFull) return undefined;
    const accepted =
      step("Verify applicable or reused results") === "success" &&
      (options.acceptScoped ||
        (options.selection !== undefined &&
          sameValidationSelection(
            source.validation.selection,
            options.selection,
          )));
    if (accepted)
      options.onEvidence?.({ runId: run.id, attempt: run.run_attempt });
    return accepted ? run.id : undefined;
  }
  return undefined;
}

function stepResult(job: Job, name: string) {
  return job.steps.find((step) => step.name === name)?.conclusion;
}

/** Read only the checkout action's full commit output; ambiguous logs fail closed. */
export function checkoutCommitFromLog(log: string): string | undefined {
  const lines = log
    .split("\n")
    .map((line) => line.replace(/^\d{4}-\d\d-\d\dT[\d:.]+Z ?/, "").trim());
  const commits = new Set<string>();
  let checkout = false;
  for (let index = 0; index < lines.length - 1; index++) {
    if (lines[index].startsWith("##[group]Run "))
      checkout = lines[index].startsWith("##[group]Run actions/checkout@");
    if (
      checkout &&
      /^\[command\].*\bgit log -1 --format=%H$/.test(lines[index]) &&
      /^[0-9a-f]{40}$/.test(lines[index + 1])
    )
      commits.add(lines[index + 1]);
  }
  return commits.size === 1 ? [...commits][0] : undefined;
}

/**
 * Evidence contracts, execution policy and packaged notices must receive the
 * full candidate gate.
 */

/** Only ordinary documentation changes may use the shorter gate. */
export function isDocsOnlyChange(
  baseSha: string,
  headSha: string,
  cwd = process.cwd(),
): boolean {
  const common = execFileSync("git", ["merge-base", baseSha, headSha], {
    encoding: "utf8",
    cwd,
  }).trim();
  const changed = execFileSync(
    "git",
    ["diff", "--name-only", "-z", "--no-renames", common, headSha],
    { encoding: "utf8", cwd },
  )
    .split("\0")
    .filter(Boolean);
  return changed.length > 0 && changed.every(isDocumentationPath);
}

async function githubResponse(path: string, token: string): Promise<Response> {
  const response = await fetch(`https://api.github.com${path}`, {
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "X-GitHub-Api-Version": "2022-11-28",
    },
  });
  if (!response.ok) throw new Error(`GitHub API returned ${response.status}`);
  return response;
}

async function githubJson<T>(path: string, token: string): Promise<T> {
  return (await (await githubResponse(path, token)).json()) as T;
}

/**
 * A PR `edited` event changed its base branch, not only its title or description.
 * @internal
 */
export function baseChanged(event: unknown): boolean {
  const changes = (event as { changes?: { base?: unknown } } | null)?.changes;
  return changes?.base !== undefined && changes.base !== null;
}

/** @internal */
export const STABILITY_LABEL = "world-browser-stability";

/**
 * A PR `labeled` event added the browser stability label, which requests a
 * fresh stability run.
 * @internal
 */
export function stabilityLabelAdded(event: unknown): boolean {
  const label = (event as { label?: { name?: unknown } } | null)?.label;
  return label?.name === STABILITY_LABEL;
}

/**
 * `older` is the current base commit or one of its ancestors.
 * @internal
 */
export function isEarlierBase(
  older: string,
  current: string,
  cwd = process.cwd(),
): boolean {
  if (!/^[0-9a-f]{40}$/.test(older)) return false;
  const result = spawnSync(
    "git",
    ["merge-base", "--is-ancestor", older, current],
    { cwd, encoding: "utf8" },
  );
  if (result.status === 0) return true;
  if (result.status === 1) return false;
  throw new Error(`Cannot compare base commits: ${result.stderr.trim()}`);
}

/**
 * A title or description edit, or a label other than the stability label,
 * changes no tested input, so it reuses the head's passing proof before
 * stability, tooling or docs would validate afresh, and holds the head's red
 * result (`heldRed`) rather than retesting the unchanged code. A new base is a new merge
 * and always validates afresh; so does adding the stability label. A new
 * commit reuses only a passing run that tested the identical merge tree
 * (`sameTree`), never while the stability label asks for fresh runs.
 */
export async function selectValidationMode(
  action: string | undefined,
  docsOnly: boolean,
  reuse: () => Promise<boolean>,
  toolingOnly = false,
  scoped = false,
  stability = false,
  newBase = false,
  stabilityAdded = false,
  sameTree?: () => Promise<boolean>,
  heldRed?: () => Promise<boolean>,
): Promise<"docs" | "tooling" | "scoped" | "reuse" | "hold" | "full"> {
  const reusable = async (check = reuse) => {
    try {
      return await check();
    } catch (error) {
      console.error(
        `Cannot reuse validation: ${error instanceof Error ? error.message : String(error)}`,
      );
      return false;
    }
  };
  const metadata =
    (action === "edited" && !newBase) ||
    (action === "labeled" && !stabilityAdded);
  if (metadata && (await reusable())) return "reuse";
  // An unreadable answer validates, as before: retesting is never unsafe.
  if (metadata && heldRed && (await reusable(heldRed))) return "hold";
  const commit = ["opened", "synchronize", "reopened"].includes(action ?? "");
  if (commit && !stability && sameTree && (await reusable(sameTree)))
    return "reuse";
  if (stability) return "full";
  if (toolingOnly) return "tooling";
  if (docsOnly) return "docs";
  return scoped ? "scoped" : "full";
}

/** Write only the lanes that this run must execute; release sealing is independent. */
export function writeValidationOutputs(
  output: string,
  mode: string,
  selection: ValidationSelection,
  origin?: ValidationOrigin,
) {
  const active = mode !== "reuse" && mode !== "hold";
  appendFileSync(
    output,
    [
      `mode=${mode}`,
      `origin=${origin ? JSON.stringify(origin) : ""}`,
      `selection=${JSON.stringify(selection)}`,
      `world=${active && !!(selection.world.length + selection.web.length)}`,
      `verification=${active && selection.verification}`,
      `packaging=${active && selection.packaging}`,
    ].join("\n") + "\n",
  );
}

function treeOf(sha: string): string {
  return execFileSync("git", ["rev-parse", `${sha}^{tree}`], {
    encoding: "utf8",
  }).trim();
}

function jobsReader(repo: string, token: string) {
  const cache = new Map<number, Promise<Job[]>>();
  return (runId: number) => {
    if (!cache.has(runId))
      cache.set(
        runId,
        (async () =>
          (
            await githubJson<{ jobs: Job[] }>(
              `/repos/${repo}/actions/runs/${runId}/jobs?per_page=100`,
              token,
            )
          ).jobs)(),
      );
    return cache.get(runId)!;
  };
}

function testedSourceReader(repo: string, token: string) {
  const cache = new Map<number, Promise<TestedSource | undefined>>();
  return (jobId: number): Promise<TestedSource | undefined> => {
    if (!cache.has(jobId))
      cache.set(
        jobId,
        (async () => {
          const log = await (
            await githubResponse(
              `/repos/${repo}/actions/jobs/${jobId}/logs`,
              token,
            )
          ).text();
          const commit = checkoutCommitFromLog(log);
          if (!commit) return undefined;
          const data = await githubJson<{
            sha: string;
            tree: { sha: string };
            parents: Array<{ sha: string }>;
          }>(`/repos/${repo}/git/commits/${commit}`, token);
          return {
            checkoutSha: commit,
            commitSha: data.sha,
            parents: data.parents.map(({ sha }) => sha),
            tree: data.tree?.sha,
            validation: validationProofFromLog(log),
          };
        })(),
      );
    return cache.get(jobId)!;
  };
}

async function ciRun(repo: string, token: string, id: number): Promise<Run> {
  const run = await githubJson<Run & { path: string }>(
    `/repos/${repo}/actions/runs/${id}`,
    token,
  );
  if (run.id !== id || run.path !== ".github/workflows/ci.yml")
    throw new Error("Reuse origin is not this repository's CI workflow");
  return run;
}

function ciHistoryReader(repo: string, token: string) {
  const pages = new Map<number, Promise<Run[]>>();
  return (originId: number, aliasId: number) =>
    ciRunsBetween(originId, aliasId, (page) => {
      if (!pages.has(page))
        pages.set(
          page,
          githubJson<{ workflow_runs: Run[] }>(
            `/repos/${repo}/actions/workflows/ci.yml/runs?per_page=100&page=${page}`,
            token,
          ).then(({ workflow_runs }) => workflow_runs),
        );
      return pages.get(page)!;
    });
}

/** Recent CI runs of one PR branch, newest first. */
async function branchRuns(
  repo: string,
  token: string,
  branch: string | undefined,
  event = "pull_request",
) {
  const query = new URLSearchParams({
    event,
    ...(branch ? { branch } : {}),
    per_page: "30",
  });
  return (
    await githubJson<{ workflow_runs: Run[] }>(
      `/repos/${repo}/actions/workflows/ci.yml/runs?${query}`,
      token,
    )
  ).workflow_runs;
}

function reportReuse(repo: string, runId: number, tree: string) {
  const url = `${process.env.GITHUB_SERVER_URL ?? "https://github.com"}/${repo}/actions/runs/${runId}`;
  const line = `Reused from run ${runId}, which tested the same tree ${tree.slice(0, 12)}: ${url}`;
  console.log(line);
  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${line}\n`);
}

/**
 * A main commit consumes exact-tree PR proof (including a verified alias), or
 * an explicit full main dispatch that supplied recovery evidence.
 */
async function mainPushEvidence(
  repo: string,
  token: string,
  sha: string,
  currentRunId: number,
  jobName: string,
  fullStepName: string,
  onEvidence: (origin: ValidationOrigin) => void,
): Promise<number | undefined> {
  const [associated, recovery] = await Promise.all([
    githubJson<
      Array<{
        merged_at: string | null;
        merge_commit_sha: string | null;
        base: { ref: string };
        head: { ref: string };
      }>
    >(`/repos/${repo}/commits/${sha}/pulls`, token).catch(() => []),
    branchRuns(repo, token, "main", "workflow_dispatch"),
  ]);
  const pulls = associated.filter(
    (pull) =>
      pull.merged_at &&
      pull.merge_commit_sha === sha &&
      pull.base.ref === "main",
  );
  // A full main dispatch is an explicit recovery, including when PR association
  // metadata is absent or its retained logs have expired. It must test this tree.
  return treeEvidence(
    (
      await Promise.all([
        ...(pulls.length === 1
          ? [
              branchRuns(repo, token, pulls[0].head.ref),
              branchRuns(repo, token, pulls[0].head.ref, "workflow_dispatch"),
            ]
          : // PR associations are mutable and can lag the push. Discovery may
            // broaden, but every candidate still needs identical immutable trees.
            [branchRuns(repo, token, undefined)]),
        Promise.resolve(recovery),
      ])
    ).flat(),
    currentRunId,
    treeOf(sha),
    jobName,
    fullStepName,
    jobsReader(repo, token),
    testedSourceReader(repo, token),
    {
      requireFull: false,
      acceptScoped: true,
      onEvidence,
      runForId: (id) => ciRun(repo, token, id),
      runsBetween: ciHistoryReader(repo, token),
    },
  );
}

if (import.meta.main) {
  const repo = process.env.GITHUB_REPOSITORY;
  const token = process.env.GITHUB_TOKEN;
  const output = process.env.GITHUB_OUTPUT;
  const headSha = process.env.PR_HEAD_SHA ?? "";
  const baseSha = process.env.PR_BASE_SHA ?? "";
  const jobName = process.env.REQUIRED_JOB_NAME;
  const fullStepName = process.env.REQUIRED_FULL_STEP;
  if (process.env.GITHUB_EVENT_NAME !== "pull_request") {
    if (!output) throw new Error("Missing CI output file");
    const sha = process.env.GITHUB_SHA ?? "";
    const runId = Number(process.env.GITHUB_RUN_ID);
    let mode = process.env.GITHUB_EVENT_NAME === "push" ? "hold" : "full";
    let origin: ValidationOrigin | undefined;
    // Only main pushes reuse; merge groups and dispatches always validate fully.
    if (
      process.env.GITHUB_EVENT_NAME === "push" &&
      process.env.GITHUB_REF === "refs/heads/main" &&
      repo?.match(/^[\w.-]+\/[\w.-]+$/) &&
      token &&
      jobName &&
      fullStepName &&
      /^[0-9a-f]{40}$/.test(sha) &&
      Number.isSafeInteger(runId)
    ) {
      try {
        const reused = await mainPushEvidence(
          repo,
          token,
          sha,
          runId,
          jobName,
          fullStepName,
          (evidence) => {
            origin = evidence;
          },
        );
        if (reused) {
          mode = "reuse";
          reportReuse(repo, reused, treeOf(sha));
        }
      } catch (error) {
        console.error(
          `Cannot reuse the PR run: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }
    writeValidationOutputs(
      output,
      mode,
      {
        ...fullValidationSelection(process.cwd()),
        packaging: false,
      },
      origin,
    );
    console.log(`${jobName ?? "Validation"}: ${mode} validation`);
    process.exit(0);
  }

  const prNumber = Number(process.env.PR_NUMBER);
  const currentRunId = Number(process.env.GITHUB_RUN_ID);
  if (
    !repo?.match(/^[\w.-]+\/[\w.-]+$/) ||
    !token ||
    !output ||
    !/^[0-9a-f]{40}$/.test(headSha) ||
    !/^[0-9a-f]{40}$/.test(baseSha) ||
    !jobName ||
    !fullStepName ||
    !Number.isSafeInteger(prNumber) ||
    !Number.isSafeInteger(currentRunId)
  )
    throw new Error("Missing CI reuse context");

  let mode = "full";
  let heldRun: number | undefined;
  let origin: ValidationOrigin | undefined;
  const common = execFileSync("git", ["merge-base", baseSha, headSha], {
    encoding: "utf8",
  }).trim();
  const stability = process.env.WORLD_BROWSER_STABILITY === "true";
  const changedSelection = repositorySelection(process.cwd(), common, headSha);
  let selection = stability
    ? {
        ...fullValidationSelection(process.cwd()),
        packaging: changedSelection.packaging,
      }
    : changedSelection;
  try {
    const event: unknown = JSON.parse(
      readFileSync(process.env.GITHUB_EVENT_PATH ?? "", "utf8"),
    );
    const headRuns = async () => {
      const query = new URLSearchParams({
        head_sha: headSha,
        event: "pull_request",
        per_page: "100",
      });
      return (
        await githubJson<{ workflow_runs: Run[] }>(
          `/repos/${repo}/actions/workflows/ci.yml/runs?${query}`,
          token,
        )
      ).workflow_runs;
    };
    mode = await selectValidationMode(
      process.env.PR_ACTION,
      selection.documentation,
      async () => {
        const runs = await headRuns();
        return canReuseFullCheck(
          runs,
          currentRunId,
          prNumber,
          baseSha,
          headSha,
          jobName,
          fullStepName,
          jobsReader(repo, token),
          testedSourceReader(repo, token),
          selection,
          async (sha) => isEarlierBase(sha, baseSha),
          (evidence) => {
            origin = evidence;
          },
        );
      },
      selection.tooling,
      !selection.full,
      stability,
      baseChanged(event),
      stabilityLabelAdded(event),
      async () => {
        const tree = treeOf(process.env.GITHUB_SHA ?? "HEAD");
        const reused = await treeEvidence(
          await branchRuns(repo, token, process.env.PR_HEAD_REF ?? ""),
          currentRunId,
          tree,
          jobName,
          fullStepName,
          jobsReader(repo, token),
          testedSourceReader(repo, token),
          {
            requireFull: false,
            selection,
            onEvidence: (evidence) => {
              origin = evidence;
            },
            runForId: (id) => ciRun(repo, token, id),
            runsBetween: ciHistoryReader(repo, token),
          },
        );
        if (reused) reportReuse(repo, reused, tree);
        return reused !== undefined;
      },
      async () => {
        heldRun = await redHeadResult(
          await headRuns(),
          currentRunId,
          prNumber,
          headSha,
          jobsReader(repo, token),
        );
        return heldRun !== undefined;
      },
    );
  } catch (error) {
    console.error(
      `Cannot shorten validation: ${error instanceof Error ? error.message : String(error)}`,
    );
    selection = {
      ...fullValidationSelection(process.cwd()),
      packaging: changedSelection.packaging,
    };
  }
  writeValidationOutputs(
    output,
    mode,
    selection,
    mode === "reuse" ? origin : undefined,
  );
  if (mode === "hold" && heldRun) {
    const url = `${process.env.GITHUB_SERVER_URL ?? "https://github.com"}/${repo}/actions/runs/${heldRun}`;
    const line = `This head's latest result, run ${heldRun}, is red, and a title, description or label change retests nothing: ${url}. Re-run that run's failed jobs, then this run's failed jobs, or push a commit.`;
    appendFileSync(output, `held_run=${heldRun}\n`);
    console.log(line);
    if (process.env.GITHUB_STEP_SUMMARY)
      appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${line}\n`);
  }
  console.log(`${jobName}: ${mode} validation`);
}
