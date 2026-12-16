import { expect, test } from "bun:test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  localSizing,
  pooledTlcWorkers,
  tlcRunSettings,
  workerOverride,
} from "./verification-sizing";

const GIB = 1024 ** 3;

test.each([
  // cpus, memory, checks at once, TLC workers each
  [10, 32, 4, 2],
  [8, 16, 4, 2],
  [4, 8, 2, 2],
  [2, 8, 1, 2],
  [16, 64, 4, 4],
  [16, 8, 2, 8],
  [1, 4, 1, 1],
  [12, 2, 1, 12],
])(
  "%i CPUs and %i GiB run %i checks with %i workers",
  (cpus, memory, checks, tlcWorkers) => {
    expect(localSizing(cpus, memory * GIB)).toEqual({ checks, tlcWorkers });
  },
);

test("memory bounds checks before CPUs do", () => {
  // Plenty of CPUs, but only room for two checks beside the reserve.
  expect(localSizing(32, 9 * GIB).checks).toBe(2);
});

test("pooled models share the CPUs", () => {
  expect(pooledTlcWorkers(4, 10)).toBe(2);
  expect(pooledTlcWorkers(4, 4)).toBe(1);
  expect(pooledTlcWorkers(2, 16)).toBe(8);
  expect(pooledTlcWorkers(0, 3)).toBe(3);
});

test("an override must be a positive whole number", () => {
  expect(workerOverride(undefined)).toBeUndefined();
  expect(workerOverride("")).toBeUndefined();
  expect(workerOverride("3")).toBe(3);
  for (const bad of ["0", "-1", "1.5", "two"])
    expect(() => workerOverride(bad)).toThrow("Invalid verification worker");
});

const root = resolve(import.meta.dir, "..");

test("a local run writes the local settings with its worker count", async () => {
  const output = await mkdtemp(join(tmpdir(), "verification-sizing-"));
  try {
    const run = tlcRunSettings(root, output, {
      HERDR_VERIFICATION_CONTROL_WORKERS: "3",
      HERDR_VERIFICATION_TLC_WORKERS: "5",
    });
    expect(run.checks).toBe(3);
    expect(run.config).toBe(join(output, "tlc-local.json"));
    await run.write();
    const base = JSON.parse(
      await readFile(join(root, "tools/quint/tlc.json"), "utf8"),
    );
    expect(JSON.parse(await readFile(run.config, "utf8"))).toEqual({
      ...base,
      workers: 5,
    });
  } finally {
    await rm(output, { recursive: true, force: true });
  }
});

test("CI keeps its fixed settings and one check at a time", async () => {
  const output = await mkdtemp(join(tmpdir(), "verification-sizing-"));
  try {
    const run = tlcRunSettings(root, output, {
      HERDR_VERIFICATION_MODEL_CI: "1",
    });
    expect(run).toMatchObject({
      checks: 1,
      config: join(root, "tools/quint/tlc-ci.json"),
    });
    await run.write();
    expect(await Array.fromAsync(new Bun.Glob("*").scan(output))).toEqual([]);
  } finally {
    await rm(output, { recursive: true, force: true });
  }
});
