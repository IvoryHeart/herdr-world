import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { verificationModels } from "../quint/models";
import execution from "../tools/quint/execution.json";
import timings from "./verification-timings.json";

test("local deadline fits every recorded case on a slower single-CPU host", () => {
  // availableParallelism() can cap the local pool at one worker. The timing
  // record reports a 1.55x slowdown on slower runners; include drain headroom.
  const seconds = verificationModels.map((model) => {
    const duration = timings.seconds[model];
    expect(Number.isFinite(duration) && duration > 0).toBe(true);
    return duration;
  });
  const serialMs = seconds.reduce((sum, duration) => sum + duration, 0) * 1000;
  expect(execution.runTimeoutMs).toBeGreaterThan(
    serialMs * 1.55 + execution.workerGraceMs,
  );
});

test("canonical verification rejects filters before starting checkers", () => {
  const result = spawnSync(
    process.execPath,
    [
      resolve(import.meta.dir, "verification-check.ts"),
      "--case",
      "runtime-leases",
    ],
    { encoding: "utf8" },
  );
  expect(result.status).not.toBe(0);
  expect(result.stderr).toContain("The canonical gate accepts no filters");
});

test("resource sharding admits only the complete maintained three-group partition", () => {
  for (const args of [
    ["--case", "runtime-leases"],
    ["--shard=4/3"],
    ["--shard=1/2"],
    ["--shard=1/3", "--shard=2/3"],
    ["--system", "--system"],
  ]) {
    const result = spawnSync(
      process.execPath,
      [resolve(import.meta.dir, "verification-resources.ts"), ...args],
      { encoding: "utf8" },
    );
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("Resource gate accepts only");
  }
});
