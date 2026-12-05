import { test } from "bun:test";
import { checkRuntimeGroupingSchedule } from "./runtime-grouping-schedules.fixture";

test("Group runtimes, every schedule: two browsers save different values at once", async () => {
  await checkRuntimeGroupingSchedule({
    name: "two browsers save different values at once",
    // Half of the original 463,320 schedules: browser one connects first.
    schedules: 231_660,
    firstBrowser: 0,
    stored: "machine",
    browsers: [
      { script: ["connect", "runtime"] },
      { script: ["connect", "machine"] },
    ],
    refusals: 0,
  });
}, 30_000);
