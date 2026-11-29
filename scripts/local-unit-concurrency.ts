import { availableParallelism } from "node:os";

/** Standalone units can use all CPUs; mixed delivery retains its existing capacity. */
export function localUnitConcurrency(
  withBrowser: boolean,
  env: NodeJS.ProcessEnv = process.env,
): string[] {
  return withBrowser || env.CI === "true" || env.HERDR_TEST_PARALLEL
    ? []
    : [`--parallel=${availableParallelism()}`];
}
