/**
 * Read the complete CI interval between a reuse alias and its named origin.
 * The workflow endpoint is unfiltered so branch/event filters cannot hide a
 * newer failed verdict. Ten 100-run pages bound API work; missing endpoints,
 * unavailable history or shifting page boundaries cannot authorize reuse.
 * run_number increments for every new run of a workflow and survives reruns:
 * https://docs.github.com/en/actions/reference/workflows-and-actions/variables
 * Require its contiguous sequence through both endpoints, since an ordered ID
 * list alone cannot expose a deletion that shifts an offset page past a failure.
 * @internal
 */
export async function ciRunsBetween<
  T extends { id: number; run_number?: number },
>(
  originId: number,
  aliasId: number,
  readPage: (page: number) => Promise<T[]>,
): Promise<T[] | undefined> {
  return readInterval(originId, aliasId, readPage);
}

/**
 * Include every verdict from the newest workflow row through the candidate.
 * Branch-filtered PR/main candidate discovery cannot establish the absence of
 * later failures on other branches, even when the candidate is a fresh run.
 * Starting at the latest row also covers recovery runs newer than a held main
 * run whose old ID is retained on a failed-jobs rerun. @internal
 */
export async function ciRunsSince<
  T extends { id: number; run_number?: number },
>(
  originId: number,
  readPage: (page: number) => Promise<T[]>,
): Promise<T[] | undefined> {
  return readInterval(originId, undefined, readPage);
}

async function readInterval<T extends { id: number; run_number?: number }>(
  originId: number,
  aliasId: number | undefined,
  readPage: (page: number) => Promise<T[]>,
): Promise<T[] | undefined> {
  if (
    !Number.isSafeInteger(originId) ||
    originId < 1 ||
    (aliasId !== undefined &&
      (!Number.isSafeInteger(aliasId) || aliasId <= originId))
  )
    return undefined;
  const interval: T[] = [];
  let previous = Infinity;
  let aliasSeen = aliasId === undefined;
  let previousNumber: number | undefined;
  for (let page = 1; page <= 10; page++) {
    const runs = await readPage(page);
    if (!Array.isArray(runs) || runs.length > 100) return undefined;
    // GitHub can return same-second runs in either order. Normalize one page,
    // then retain the strict ID/sequence checks, including page boundaries.
    for (const run of [...runs].sort((left, right) => right.id - left.id)) {
      if (!Number.isSafeInteger(run.id) || run.id < 1 || run.id >= previous)
        return undefined;
      if (
        !Number.isSafeInteger(run.run_number) ||
        run.run_number! < 1 ||
        (previousNumber !== undefined && run.run_number !== previousNumber - 1)
      )
        return undefined;
      previous = run.id;
      if (run.id === aliasId) aliasSeen = true;
      if (aliasSeen) previousNumber = run.run_number;
      if (run.id === originId) {
        if (!aliasSeen) return undefined;
        if (aliasId === undefined) interval.push(run);
        return interval;
      }
      if (run.id < originId) return undefined;
      if (aliasId === undefined || run.id < aliasId) interval.push(run);
    }
    if (runs.length < 100) return undefined;
  }
  return undefined;
}

/** Share one bounded workflow snapshot across candidate and origin checks. @internal */
export function cachedCiHistory<T extends { id: number; run_number?: number }>(
  readPage: (page: number) => Promise<T[]>,
) {
  const pages = new Map<number, Promise<T[]>>();
  const read = (page: number) => {
    if (!pages.has(page)) pages.set(page, readPage(page));
    return pages.get(page)!;
  };
  return {
    between: (originId: number, aliasId: number) =>
      ciRunsBetween(originId, aliasId, read),
    since: (originId: number) => ciRunsSince(originId, read),
  };
}

/** Expand recent candidates through one complete newer suffix. @internal */
export async function ciCandidateEvidence<T extends { id: number }, E>(
  candidates: readonly T[],
  currentRunId: number,
  history: { since: (id: number) => Promise<T[] | undefined> },
  evidenceForRuns: (runs: T[]) => Promise<E | undefined>,
  excludeCandidate?: (candidate: T) => Promise<boolean>,
): Promise<E | undefined> {
  // Retain the entire newer suffix on each expansion. Recent candidates
  // precede old unrelated recovery, which could exhaust the history budget.
  const unique = new Map(
    candidates.map((candidate) => [candidate.id, candidate]),
  );
  for (const candidate of [...unique.values()].sort((a, b) => b.id - a.id)) {
    // Exclusion only avoids expanding an impossible discovery candidate. A
    // possible match still verifies its complete unfiltered newer suffix;
    // excluded candidates remain in that suffix and cannot hide a verdict.
    if (await excludeCandidate?.(candidate)) continue;
    const runs = await history.since(candidate.id);
    if (!runs || !runs.length || runs[0]!.id < currentRunId) return undefined;
    const evidence = await evidenceForRuns(runs);
    if (evidence !== undefined) return evidence;
  }
  return undefined;
}
