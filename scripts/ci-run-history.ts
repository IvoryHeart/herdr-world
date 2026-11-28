/**
 * Read the complete CI interval between a reuse alias and its named origin.
 * The workflow endpoint is unfiltered so branch/event filters cannot hide a
 * newer failed verdict. Ten 100-run pages bound API work; missing endpoints,
 * unavailable history or shifting page boundaries cannot authorize reuse.
 * @internal
 */
export async function ciRunsBetween<T extends { id: number }>(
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
  for (let page = 1; page <= 10; page++) {
    const runs = await readPage(page);
    if (!Array.isArray(runs) || runs.length > 100) return undefined;
    for (const run of runs) {
      if (!Number.isSafeInteger(run.id) || run.id < 1 || run.id >= previous)
        return undefined;
      previous = run.id;
      if (run.id === aliasId) aliasSeen = true;
      if (run.id === originId) return aliasSeen ? interval : undefined;
      if (run.id < originId) return undefined;
      if (run.id < aliasId) interval.push(run);
    }
    if (runs.length < 100) return undefined;
  }
  return undefined;
}
