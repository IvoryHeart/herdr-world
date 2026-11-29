/** Keep the runner default until native and complete mixed-delivery acceptance. */
export function localUnitEnvironment(): Record<string, string> {
  return { HERDR_TEST_EXCLUDE_WORLD_BROWSER: "1" };
}
