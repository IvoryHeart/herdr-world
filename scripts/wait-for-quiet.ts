import { readFileSync } from "node:fs";
import { posix } from "node:path";

// These are Linux kernel paths, including when a test supplies the file port.
const { dirname, join, resolve } = posix;

/**
 * Wait until the workload's CPUs are quiet before a latency measurement: the World
 * latency trend workflow runs it after installing, so dependency setup and its
 * tail do not land inside a measurement. Quiet means at least `idle` of the CPU
 * time was idle in each of `needed` consecutive one-second samples. A busy or
 * unverifiable setup cannot admit a required measurement.
 */

export type CpuSample = { idle: number; total: number; cpus?: string };

/** Aggregate diagnostics, or counters restricted to an explicit CPU set. @internal */
export function parseStat(text: string, cpus?: readonly number[]): CpuSample {
  const rows = new Map(
    text.split("\n").map((row) => {
      const [name, ...values] = row.trim().split(/\s+/);
      return [name, values] as const;
    }),
  );
  const sample: CpuSample = { idle: 0, total: 0 };
  for (const name of cpus ? cpus.map((cpu) => `cpu${cpu}`) : ["cpu"]) {
    const values = rows.get(name)?.slice(0, 8).map(Number);
    if (
      !values ||
      values.length < 8 ||
      values.some((value) => !Number.isSafeInteger(value) || value < 0)
    )
      throw new Error(`Cannot verify CPU counters: ${name}`);
    // user nice system idle iowait irq softirq steal. Guest time is already
    // included in user/nice; adding the trailing guest fields counts it twice.
    sample.idle += values[3]! + values[4]!;
    sample.total += values.reduce((sum, value) => sum + value, 0);
  }
  if (cpus) sample.cpus = cpus.join(",");
  return sample;
}

/** Linux affinity is inherited by the browser; never substitute host-wide idle. @internal */
export function readWorkloadCpu(
  read = (path: string) => readFileSync(path, "utf8"),
): CpuSample {
  const list = /^Cpus_allowed_list:[\t ]*(\S+)[\t ]*$/m.exec(
    read("/proc/self/status"),
  )?.[1];
  if (!list) throw new Error("Cannot verify workload CPU affinity");
  const cpus: number[] = [];
  for (const part of list.split(",")) {
    const range = /^(\d+)(?:-(\d+))?$/.exec(part);
    const first = Number(range?.[1]);
    const last = Number(range?.[2] ?? range?.[1]);
    if (
      !Number.isSafeInteger(first) ||
      !Number.isSafeInteger(last) ||
      last < first ||
      first <= (cpus.at(-1) ?? -1)
    )
      throw new Error("Cannot verify workload CPU affinity");
    for (let cpu = first; cpu <= last; cpu++) cpus.push(cpu);
  }
  assertUnrestrictedCpuBandwidth(read);
  return parseStat(read("/proc/stat"), cpus);
}

/**
 * Per-CPU idle cannot reveal consumption of a shared cgroup quota. Refuse any
 * finite quota, including a parent's: peers outside our affinity may exhaust it.
 * Only a fully visible, unlimited v2 hierarchy is verifiable by this sampler.
 */
function assertUnrestrictedCpuBandwidth(read: (path: string) => string) {
  const fail = () =>
    new Error(
      "Cannot verify CPU bandwidth: require a visible unlimited cgroup v2 hierarchy",
    );
  try {
    const membership = read("/proc/self/cgroup").trim().split("\n");
    const group = /^0::(\/.*)$/.exec(membership[0] ?? "")?.[1];
    if (
      membership.length !== 1 ||
      !group ||
      group.split("/").some((part) => part === "." || part === "..")
    )
      throw fail();
    const mounts = read("/proc/self/mountinfo")
      .split("\n")
      .filter((line) => line.includes(" - cgroup2 "));
    const mount = mounts.find((line) => line.split(" ")[3] === "/");
    const point = mount
      ?.split(" ")[4]
      ?.replace(/\\(040|011|012|134)/g, (_, octal) =>
        String.fromCharCode(parseInt(octal, 8)),
      );
    if (!point?.startsWith("/")) throw fail();
    const root = resolve(point);
    const hasCpu = (directory: string) => {
      const controllers = read(join(directory, "cgroup.controllers"))
        .trim()
        .split(/\s+/)
        .filter(Boolean);
      if (controllers.some((name) => !/^[a-z0-9_]+$/.test(name))) throw fail();
      return controllers.includes("cpu");
    };
    // CPU availability exposes its interface files in every non-root cgroup.
    // Only the real root has CPU available without cpu.max. Both facts matter:
    // a namespaced root lacking the controller can hide a capped ancestor.
    if (!hasCpu(root)) throw fail();
    try {
      read(join(root, "cpu.max"));
      throw fail();
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
    const check = (directory: string) => {
      const period = /^max\s+([1-9]\d*)\s*$/.exec(
        read(join(directory, "cpu.max")),
      )?.[1];
      if (!period || !Number.isSafeInteger(Number(period))) throw fail();
    };
    let directory = resolve(join(root, group));
    while (directory !== root) {
      try {
        check(directory);
      } catch (error) {
        // An ancestor can stop distributing CPU to its children. That removes
        // their CPU files, but its own inherited quota still needs checking.
        if (
          (error as NodeJS.ErrnoException).code !== "ENOENT" ||
          hasCpu(directory)
        )
          throw error;
      }
      directory = dirname(directory);
    }
  } catch {
    throw fail();
  }
}

/** The idle share between two samples. */
export function idleShare(before: CpuSample, after: CpuSample) {
  const total = after.total - before.total;
  const idle = after.idle - before.idle;
  if (
    before.cpus !== after.cpus ||
    !Number.isFinite(total) ||
    !Number.isFinite(idle) ||
    total <= 0 ||
    idle < 0 ||
    idle > total
  )
    throw new Error("Cannot verify stable, advancing workload CPU counters");
  return idle / total;
}

export async function waitForQuiet({
  read = readWorkloadCpu,
  sleep = (ms: number) => Bun.sleep(ms),
  idle = 0.9,
  needed = 3,
  limit = 60,
}: {
  read?: () => CpuSample;
  sleep?: (ms: number) => Promise<unknown>;
  idle?: number;
  needed?: number;
  limit?: number;
} = {}) {
  let previous = read();
  let quiet = 0;
  const shares: number[] = [];
  for (let second = 1; second <= limit; second++) {
    await sleep(1000);
    const current = read();
    const share = idleShare(previous, current);
    previous = current;
    shares.push(share);
    quiet = share >= idle ? quiet + 1 : 0;
    if (quiet >= needed) return { quiet: true, seconds: second, shares };
  }
  return { quiet: false, seconds: limit, shares };
}

if (import.meta.main) {
  const result = await waitForQuiet();
  const last = result.shares
    .slice(-3)
    .map((share) => `${Math.round(share * 100)}%`);
  console.info(
    result.quiet
      ? `[quiet] idle for 3 s after ${result.seconds} s (${last.join(", ")} idle)`
      : `[quiet] still busy after ${result.seconds} s (${last.join(", ")} idle); ${process.argv.includes("--required") ? "measurement refused" : "measuring anyway"}`,
  );
  if (!result.quiet && process.argv.includes("--required"))
    process.exitCode = 1;
}
