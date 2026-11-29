import { expect, test } from "bun:test";
import {
  idleShare,
  parseStat,
  waitForQuiet,
  readWorkloadCpu,
} from "./wait-for-quiet";

const membership = "0::/team/runner/browser\n";
const mount = "1 0 0:1 / /sys/fs/cgroup rw - cgroup2 cgroup rw\n";
const unlimited = (path: string) => {
  if (path === "/proc/self/cgroup") return membership;
  if (path === "/proc/self/mountinfo") return mount;
  if (path.endsWith("/cgroup.controllers")) return "cpu memory\n";
  if (path === "/sys/fs/cgroup/cpu.max")
    throw Object.assign(new Error("hierarchy root"), { code: "ENOENT" });
  if (path.endsWith("/cpu.max")) return "max 100000\n";
  throw new Error(`Unexpected file: ${path}`);
};

test.each(["root", "uncontrolled-child", "limited-parent", "hidden-root"])(
  "controller-aware bandwidth admission: %s",
  async (kind) => {
    let tick = 0;
    const child = kind === "uncontrolled-child" || kind === "limited-parent";
    const read = (path: string): string => {
      if (path === "/proc/self/status") return "Cpus_allowed_list:\t0\n";
      if (path === "/proc/stat") return `cpu0 0 0 0 ${tick} 0 0 0 0`;
      if (path === "/proc/self/cgroup")
        return `0::${child ? "/team/leaf" : "/"}\n`;
      if (
        kind === "hidden-root" &&
        path === "/sys/fs/cgroup/cgroup.controllers"
      )
        return "memory\n";
      if (child && path === "/sys/fs/cgroup/team/leaf/cgroup.controllers")
        return "memory\n";
      if (child && path === "/sys/fs/cgroup/team/leaf/cpu.max")
        throw Object.assign(new Error("CPU not distributed to child"), {
          code: "ENOENT",
        });
      if (kind === "limited-parent" && path === "/sys/fs/cgroup/team/cpu.max")
        return "400000 100000\n";
      return unlimited(path);
    };
    const operation = waitForQuiet({
      read: () => readWorkloadCpu(read),
      sleep: async () => {
        tick++;
      },
      limit: 3,
    });
    if (kind === "hidden-root" || kind === "limited-parent")
      await expect(operation).rejects.toThrow("CPU bandwidth");
    else
      expect(await operation).toEqual({
        quiet: true,
        seconds: 3,
        shares: [1, 1, 1],
      });
  },
);

test.each([
  "/sys/fs/cgroup/team/runner/browser",
  "/sys/fs/cgroup/team/runner",
  "/sys/fs/cgroup/team",
  "/sys/fs/cgroup",
])(
  "a shared bandwidth quota at %s refuses otherwise-idle CPU admission",
  async (group) => {
    let tick = 0;
    const read = (path: string) => {
      if (path === "/proc/self/status") return "Cpus_allowed_list:\t0-63\n";
      if (path === "/proc/stat")
        return Array.from(
          { length: 64 },
          (_, i) =>
            `cpu${i} ${i < 4 ? tick : 0} 0 0 ${i < 4 ? 0 : tick} 0 0 0 0`,
        ).join("\n");
      if (path === `${group}/cpu.max`) return "400000 100000\n";
      return unlimited(path);
    };
    await expect(
      waitForQuiet({
        read: () => readWorkloadCpu(read),
        sleep: async () => {
          tick++;
        },
      }),
    ).rejects.toThrow("CPU bandwidth");
  },
);

test("bandwidth admission refuses hidden, unsupported, malformed and changing constraints", async () => {
  const status = "Cpus_allowed_list:\t0\n";
  let tick = 0;
  const read = (path: string) =>
    path === "/proc/self/status"
      ? status
      : path === "/proc/stat"
        ? `cpu0 0 0 0 ${tick} 0 0 0 0`
        : unlimited(path);
  for (const [path, value] of [
    ["/proc/self/cgroup", ""],
    ["/proc/self/cgroup", "2:cpu:/team\n"],
    ["/proc/self/cgroup", "0::/team/../elsewhere\n"],
    ["/proc/self/cgroup", "0::/team\n2:cpu:/elsewhere\n"],
    ["/proc/self/mountinfo", ""],
    ["/proc/self/mountinfo", mount.replace(" / /sys", " /hidden /sys")],
    ["/sys/fs/cgroup/cpu.max", "max 100000\n"],
    ["/sys/fs/cgroup/team/cpu.max", "max 0\n"],
    ["/sys/fs/cgroup/team/cpu.max", "max NaN\n"],
    ["/sys/fs/cgroup/team/cpu.max", "max 9007199254740992\n"],
  ])
    expect(() =>
      readWorkloadCpu((file) => (file === path ? value! : read(file))),
    ).toThrow("CPU bandwidth");
  expect(() =>
    readWorkloadCpu((path) => {
      if (path === "/sys/fs/cgroup/team/cpu.max")
        throw Object.assign(new Error("missing ancestor"), { code: "ENOENT" });
      return read(path);
    }),
  ).toThrow("CPU bandwidth");
  // A genuine hierarchy root has no quota file; its non-root children do.
  expect(
    readWorkloadCpu((path) => {
      if (path === "/sys/fs/cgroup/cpu.max")
        throw Object.assign(new Error("root"), { code: "ENOENT" });
      return read(path);
    }),
  ).toMatchObject({ idle: 0, total: 0 });
  await expect(
    waitForQuiet({
      read: () =>
        readWorkloadCpu((path) =>
          tick && path === "/sys/fs/cgroup/team/cpu.max"
            ? "100000 100000\n"
            : read(path),
        ),
      sleep: async () => {
        tick++;
      },
    }),
  ).rejects.toThrow("CPU bandwidth");
});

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
          if (path !== "/proc/stat") return unlimited(path);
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
  const read = (path: string) =>
    path === "/proc/self/status"
      ? status
      : path === "/proc/stat"
        ? stat
        : unlimited(path);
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
            path === "/proc/self/status"
              ? invalid
              : path === "/proc/stat"
                ? stat
                : unlimited(path),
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
        path === "/proc/self/status"
          ? status
          : path === "/proc/stat"
            ? invalid
            : unlimited(path),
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
        path === "/proc/self/status"
          ? "Cpus_allowed_list:\t2\n"
          : path === "/proc/stat"
            ? stat
            : unlimited(path),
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
