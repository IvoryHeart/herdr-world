import { availableParallelism } from "node:os";

/** Local delivery can use every affinity-visible CPU without changing CI's runner. */
export function localUnitConcurrency(
  env: NodeJS.ProcessEnv = process.env,
): string[] {
  return env.CI === "true" || env.HERDR_TEST_PARALLEL
    ? []
    : [`--parallel=${availableParallelism()}`];
}
