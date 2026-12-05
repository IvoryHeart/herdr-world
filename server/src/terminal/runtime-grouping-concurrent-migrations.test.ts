import { test } from "bun:test";
import { checkRuntimeGroupingSchedule } from "./runtime-grouping-schedules.fixture";

test("Group runtimes, every schedule: two older browsers' migrations race", async () => {
  await checkRuntimeGroupingSchedule({
    name: "two older browsers' migrations race",
    schedules: 91_512,
    browsers: [
      { legacy: "runtime", script: ["connect"] },
      { legacy: "runtime", script: ["connect"] },
    ],
    refusals: 1,
  });
}, 30_000);
