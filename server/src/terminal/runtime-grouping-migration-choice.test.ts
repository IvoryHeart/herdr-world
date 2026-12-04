import { test } from "bun:test";
import { checkRuntimeGroupingSchedule } from "./runtime-grouping-schedules.fixture";

test("Group runtimes, every schedule: an older browser's migration races another browser's choice", async () => {
  await checkRuntimeGroupingSchedule({
    name: "an older browser's migration races another browser's choice",
    schedules: 207_780,
    browsers: [
      { legacy: "runtime", script: ["connect"] },
      { script: ["connect", "machine"] },
    ],
    refusals: 0,
  });
}, 30_000);
