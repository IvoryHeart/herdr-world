import { expect, test } from "bun:test";
import {
  idleShare,
  parseStat,
  waitForQuiet,
  readWorkloadCpu,
} from "./wait-for-quiet";

test("reads the aggregate CPU line, counting iowait as idle", () => {
  const sample = parseStat(
    "cpu  100 0 50 800 50 0 0 0 0 0\ncpu0 1 2 3 4 5 6 7 8 9 10\n",
  );
  expect(sample).toEqual({ idle: 850, total: 1000 });
  expect(idleShare({ idle: 0, total: 0 }, sample)).toBe(0.85);
});

test.each([false, true])(
  "only the workload CPU set determines quiet admission (quiet=%s)",
  async (quiet) => {
    let tick = 0;
    const result = await waitForQuiet({
      read: () =>
        readWorkloadCpu((path) => {
          if (path === "/proc/self/status")
            return quiet
              ? "Cpus_allowed_list:\t0-3\n"
              : "Cpus_allowed_list:\t12-13,40-41\n";
          if (path !== "/proc/stat")
            throw new Error(`Unexpected file: ${path}`);
          const busy = new Set(
            quiet
              ? Array.from({ length: 60 }, (_, i) => i + 4)
              : [12, 13, 40, 41],
          );
          return [
            `cpu ${busy.size * tick} 0 0 ${(64 - busy.size) * tick} 0 0 0 0 0 0`,
            ...Array.from(
              { length: 64 },
              (_, cpu) =>
                `cpu${cpu} ${busy.has(cpu) ? tick : 0} 0 0 ${busy.has(cpu) ? 0 : tick} 0 0 0 0 0 0`,
            ),
          ].join("\n");
        }),
      sleep: async () => {
        tick++;
      },
      limit: 3,
    });
    expect(result).toEqual({
      quiet,
      seconds: 3,
      shares: Array(3).fill(quiet ? 1 : 0),
    });
  },
);

test("quiet admission measures only the allowed CPUs and rejects unverifiable telemetry", async () => {
  const status = "Cpus_allowed_list:\t2,4-5\n";
  const stat =
    "cpu 1000 0 0 0 0 0 0 0\ncpu2 1 0 0 95 4 0 0 0\ncpu4 2 0 0 94 4 0 0 0\ncpu5 3 0 0 93 4 0 0 0\n";
  const read = (path: string) => (path === "/proc/self/status" ? status : stat);
  const sample = readWorkloadCpu(read);
  expect(sample).toMatchObject({ idle: 294, total: 300 });
  expect(idleShare({ ...sample, idle: 0, total: 0 }, sample)).toBe(0.98);
  for (const invalid of [
    "",
    "Cpus_allowed_list:\t\n",
    "Cpus_allowed_list:\t4-2\n",
    "Cpus_allowed_list:\t2,x\n",
    "Cpus_allowed_list:\t99\n",
  ]) {
    await expect(
      waitForQuiet({
        read: () =>
          readWorkloadCpu((path) =>
            path === "/proc/self/status" ? invalid : stat,
          ),
        sleep: async () => {},
      }),
    ).rejects.toThrow();
  }
  expect(() =>
    readWorkloadCpu(() => {
      throw new Error("CPU telemetry unavailable");
    }),
  ).toThrow("CPU telemetry unavailable");
  for (const invalid of [
    stat.replace("cpu2 1", "cpu2 NaN"),
    stat.replace("cpu4 2", "cpu4 -2"),
  ])
    expect(() =>
      readWorkloadCpu((path) =>
        path === "/proc/self/status" ? status : invalid,
      ),
    ).toThrow("Cannot verify CPU counters");
  expect(() => idleShare(sample, sample)).toThrow();
  expect(() => idleShare(sample, { ...sample, total: 299 })).toThrow();
  expect(() =>
    idleShare(sample, { ...sample, total: 301, idle: 296 }),
  ).toThrow();
  expect(() =>
    idleShare(
      { ...sample, idle: 0, total: 0 },
      readWorkloadCpu((path) =>
        path === "/proc/self/status" ? "Cpus_allowed_list:\t2\n" : stat,
      ),
    ),
  ).toThrow();
});

test("waits for consecutive quiet seconds, and gives up at the limit", async () => {
  // Idle shares per second: busy, busy, quiet, busy, quiet, quiet, quiet.
  const shares = [0.2, 0.5, 0.95, 0.4, 0.92, 0.97, 0.99];
  let at = 0;
  let sample = { idle: 0, total: 0 };
  const read = () => {
    const share = shares[at - 1] ?? 1;
    if (at > 0)
      sample = { idle: sample.idle + share * 100, total: sample.total + 100 };
    at++;
    return sample;
  };
  const sleep = async () => {};
  const quiet = await waitForQuiet({ read, sleep });
  expect(quiet).toMatchObject({ quiet: true, seconds: 7 });
  at = 0;
  sample = { idle: 0, total: 0 };
  const busy = await waitForQuiet({
    read: () => {
      sample = { idle: sample.idle + 10, total: sample.total + 100 };
      return sample;
    },
    sleep,
    limit: 5,
  });
  expect(busy).toMatchObject({ quiet: false, seconds: 5 });
});
