/** Immutable execution identity can exclude unrelated failures, never prove a pass. */
export type WorkflowReferences = {
  path?: string;
  referenced_workflows?: Array<{ path: string; sha: string }>;
};

/**
 * A run of the target tree must resolve every local reusable workflow at its
 * caller commit. GitHub records those immutable resolutions even when a run
 * is cancelled before any job starts. If they all identify a different tree,
 * that run cannot be a failed verdict on the target. Remote calls, ambiguous
 * resolutions and missing metadata establish nothing; successful reuse still
 * requires the Delivery checkout and proof.
 * https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#jobsjob_iduses
 */
export function workflowTreeExclusion(
  repo: string,
  targetWorkflow: string,
  targetTree: string,
  commitForSha: (
    sha: string,
  ) => Promise<{ sha: string; tree: { sha: string } }>,
): (run: WorkflowReferences) => Promise<boolean> {
  const workflow = Bun.YAML.parse(targetWorkflow) as {
    jobs?: Record<string, { uses?: string }>;
  };
  const calls = Object.values(workflow.jobs ?? {}).flatMap((job) =>
    job.uses ? [job.uses] : [],
  );
  // With remote calls we cannot bind every reference to the caller's commit.
  const paths = new Set(calls.map((path) => `${repo}/${path.slice(2)}`));
  const local =
    calls.length > 0 &&
    calls.every((path) =>
      /^\.\/\.github\/workflows\/[\w.-]+\.ya?ml$/.test(path),
    );
  const cache = new Map<string, Promise<boolean>>();
  return async (run) => {
    const refs = run.referenced_workflows;
    if (
      !local ||
      run.path !== ".github/workflows/ci.yml" ||
      !Array.isArray(refs) ||
      refs.length !== paths.size
    )
      return false;
    const sha = refs[0]?.sha;
    if (!sha || !/^[0-9a-f]{40}$/.test(sha)) return false;
    const resolved = new Set(refs.map((ref) => ref.path));
    if (
      resolved.size !== paths.size ||
      refs.some((ref) => ref.sha !== sha) ||
      [...paths].some((path) => !resolved.has(`${path}@${sha}`))
    )
      return false;
    if (!cache.has(sha))
      cache.set(
        sha,
        commitForSha(sha).then(
          (commit) =>
            commit.sha === sha &&
            /^[0-9a-f]{40}$/.test(commit.tree?.sha) &&
            commit.tree.sha !== targetTree,
        ),
      );
    return cache.get(sha)!;
  };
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
