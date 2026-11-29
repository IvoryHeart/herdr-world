import { availableParallelism } from "node:os";

/** Local delivery units leave the shared runner and hosted defaults intact. */
export function localUnitEnvironment(
  env: NodeJS.ProcessEnv = process.env,
): Record<string, string> {
  if (env.CI === "true" || env.HERDR_TEST_PARALLEL) return {};
  return {
    HERDR_TEST_PARALLEL: String(Math.min(availableParallelism(), 10)),
  };
}
