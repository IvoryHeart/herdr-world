import { test } from "bun:test";
import { checkRuntimeGroupingSchedule } from "./runtime-grouping-schedules.fixture";

test("Group runtimes, every schedule: a browser changes its mind, one save refused, another watches", async () => {
  await checkRuntimeGroupingSchedule({
    name: "a browser changes its mind, one save refused, another watches",
    schedules: 201_264,
    stored: "machine",
    browsers: [
      { script: ["connect", "runtime", "machine"] },
      { script: ["connect"] },
    ],
    refusals: 1,
  });
}, 30_000);
