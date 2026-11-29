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
  if (
    !Number.isSafeInteger(originId) ||
    originId < 1 ||
    !Number.isSafeInteger(aliasId) ||
    aliasId <= originId
  )
    return undefined;
  const interval: T[] = [];
  let previous = Infinity;
  let aliasSeen = false;
  let previousNumber: number | undefined;
  for (let page = 1; page <= 10; page++) {
    const runs = await readPage(page);
    if (!Array.isArray(runs) || runs.length > 100) return undefined;
    for (const run of runs) {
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
      if (run.id === originId) return aliasSeen ? interval : undefined;
      if (run.id < originId) return undefined;
      if (run.id < aliasId) interval.push(run);
    }
    if (runs.length < 100) return undefined;
  }
  return undefined;
}
