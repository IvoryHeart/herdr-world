import { test } from "bun:test";
import { checkRuntimeGroupingSchedule } from "./runtime-grouping-schedules.fixture";

test("Group runtimes, every schedule: two browsers save different values at once (browser two connects first)", async () => {
  await checkRuntimeGroupingSchedule({
    name: "two browsers save different values at once",
    // The other half; together the two entries retain all 463,320 schedules.
    schedules: 231_660,
    firstBrowser: 1,
    stored: "machine",
    browsers: [
      { script: ["connect", "runtime"] },
      { script: ["connect", "machine"] },
    ],
    refusals: 0,
  });
}, 30_000);
