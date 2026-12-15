import assert from "node:assert/strict";
import { mkdir, readFile, writeFile, watch } from "node:fs/promises";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { runVerificationProcess } from "./verification-process";
import limits from "../tools/quint/resources.json";
import modelLimits from "../tools/quint/model-resources.json";
import { verificationJobs, verificationJob } from "./ci-model-plan";
import { sanitizeDiagnostic } from "./verification-diagnostics";

/** Read actual reports; cancellation controls also leave readiness-only directories. */
export async function readVerificationResources(root: string) {
  const directory = resolve(root, ".agents/verification/resources");
  const reports = [];
  for await (const path of new Bun.Glob("*/resources.json").scan(directory))
    reports.push(JSON.parse(await readFile(resolve(directory, path), "utf8")));
  return reports;
}

export async function verifyResourceCancellation(
  root: string,
  system: boolean,
) {
  const directory = resolve(
    root,
    ".agents/verification/resources",
    `cancellation-${randomUUID()}`,
  );
  await mkdir(directory, { recursive: true });
  const ready = resolve(directory, "ready.json");
  const cancellation = new AbortController();
  const observer = new AbortController();
  const timer = setTimeout(
    () => observer.abort(new Error("Cancellation control did not start")),
    10000,
  );
  const events = watch(directory, { signal: observer.signal });
  const started = (async () => {
    for await (const event of events) {
      if (event.filename !== "ready.json") continue;
      const ids = JSON.parse(await readFile(ready, "utf8")) as number[];
      cancellation.abort(new Error("Synthetic constrained cancellation"));
      return ids;
    }
    throw new Error("Missing cancellation control readiness");
  })().then(
    (ids) => ({ ids }),
    (error) => ({ error }),
  );
  try {
    await assert.rejects(
      runConstrainedVerification(
        root,
        system,
        [
          process.execPath,
          "-e",
          'const child=Bun.spawn([process.execPath,"-e","setInterval(()=>{},1000)"],{stdin:"ignore",stdout:"ignore",stderr:"ignore"}); await Bun.write(process.argv[1]+".tmp",JSON.stringify([process.pid,child.pid])); const {rename}=await import("node:fs/promises"); await rename(process.argv[1]+".tmp",process.argv[1]); setInterval(()=>{},1000);',
          ready,
        ],
        {
          memoryMaxBytes: 128 * 1024 * 1024,
          cpuQuotaPercent: 200,
          timeoutMs: 15000,
        },
        cancellation.signal,
      ),
      (error: unknown) => error === cancellation.signal.reason,
    );
    const outcome = await started;
    if ("error" in outcome) throw outcome.error;
    assert(
      cancellation.signal.aborted,
      "Cancellation produced successful evidence",
    );
    for (const pid of outcome.ids) {
      assert(Number.isSafeInteger(pid) && pid > 0);
      assert.throws(
        () => process.kill(pid, 0),
        { code: "ESRCH" },
        "Constrained cancellation retained a descendant",
      );
    }
  } finally {
    clearTimeout(timer);
    observer.abort();
    cancellation.abort();
    await started;
  }
}

/** @internal */
export function parseCgroupResources(
  peak: string,
  events: string,
  maximum: string,
) {
  const peakBytes = Number(peak.trim());
  const memoryMaxBytes = Number(maximum.trim());
  assert(
    Number.isSafeInteger(peakBytes) && peakBytes > 0,
    "Missing cgroup peak memory",
  );
  assert(
    Number.isSafeInteger(memoryMaxBytes) && memoryMaxBytes > 0,
    "Missing hard memory limit",
  );
  const fields = Object.fromEntries(
    events
      .trim()
      .split("\n")
      .map((line) => line.trim().split(/\s+/)),
  );
  const oomKills = Number(fields.oom_kill);
  assert(
    Number.isSafeInteger(oomKills) && oomKills >= 0,
    "Missing OOM accounting",
  );
  return { peakBytes, memoryMaxBytes, oomKills };
}

/** @internal systemd services start with a separate environment; pass only public CI identity. */
export function verificationIdentityEnvironment(
  env: Record<string, string | undefined> = process.env,
): string[] {
  return ["GITHUB_RUN_ID", "GITHUB_RUN_ATTEMPT"].flatMap((name) => {
    const value = env[name];
    if (value === undefined) return [];
    assert(/^[1-9][0-9]*$/.test(value), `Invalid ${name}`);
    return [`--setenv=${name}=${value}`];
  });
}

export async function runConstrainedVerification(
  root: string,
  system: boolean,
  command: string[],
  options: {
    memoryMaxBytes: number;
    cpuQuotaPercent: number;
    timeoutMs: number;
  },
  signal: AbortSignal,
  onBoundary?: (
    phase: "exited" | "cleanup",
    context: { directory: string },
  ) => void | Promise<void>,
) {
  assert(
    process.platform === "linux",
    "Constrained verification requires Linux cgroup v2 and systemd",
  );
  assert(
    Number.isSafeInteger(options.memoryMaxBytes) && options.memoryMaxBytes > 0,
  );
  assert(
    Number.isSafeInteger(options.cpuQuotaPercent) &&
      options.cpuQuotaPercent > 0,
  );
  const unit = `herdr-verification-${randomUUID()}.service`;
  const prefix = system ? ["sudo", "-n"] : [];
  const manager = system ? [] : ["--user"];
  const control = async (...args: string[]) => {
    const result = await runVerificationProcess(
      [...prefix, "systemctl", ...manager, ...args, unit],
      {
        cwd: root,
        timeoutMs: 15000,
      },
    );
    assert(
      result.code === 0 ||
        (args.includes("--property=ActiveState") &&
          result.code === 5 &&
          result.stdout.trim() === "inactive"),
      `systemctl ${args[0]} failed: ${result.stderr}`,
    );
    return result.stdout.trim();
  };
  const directory = resolve(
    root,
    ".agents/verification/resources",
    unit.replace(".service", ""),
  );
  await mkdir(directory, { recursive: true });
  const exitFile = resolve(directory, "exit-code.txt");
  let code: number | undefined;
  let failure: unknown;
  let tail = "";
  let evidence: ReturnType<typeof parseCgroupResources> | undefined;
  const watching = new AbortController();
  const timer = setTimeout(
    () => watching.abort(new Error("Constrained verification timed out")),
    options.timeoutMs,
  );
  const stopWatching = AbortSignal.any([signal, watching.signal]);
  const events = watch(directory, { signal: stopWatching });
  const completed = (async () => {
    for await (const event of events) {
      if (event.filename === "exit-code.txt")
        return Number((await readFile(exitFile, "utf8")).trim());
    }
    throw new Error("Resource supervisor did not publish an exit code");
  })().then(
    (value) => ({ value }),
    // Report why the watch stopped (the deadline or cancellation), not the
    // watcher's generic AbortError.
    (error) => ({ error: stopWatching.aborted ? stopWatching.reason : error }),
  );
  try {
    try {
      const result = await runVerificationProcess(
        [
          ...prefix,
          "systemd-run",
          ...manager,
          `--unit=${unit}`,
          `--working-directory=${root}`,
          `--setenv=PATH=${process.env.PATH ?? ""}`,
          ...verificationIdentityEnvironment(),
          // Under its CPU quota the constrained run keeps one TLC worker and
          // one check at a time per model, as before local sizing.
          "--setenv=HERDR_VERIFICATION_TLC_WORKERS=1",
          "--setenv=HERDR_VERIFICATION_CONTROL_WORKERS=1",
          `--setenv=RESOURCE_EXIT_FILE=${exitFile}`,
          ...(system
            ? [`--uid=${process.getuid!()}`, `--gid=${process.getgid!()}`]
            : []),
          "--property=MemoryAccounting=yes",
          "--property=Delegate=memory cpu",
          `--property=StandardOutput=append:${resolve(directory, "worker.log")}`,
          `--property=StandardError=append:${resolve(directory, "worker.log")}`,
          "--property=MemorySwapMax=0",
          `--property=CPUQuota=${options.cpuQuotaPercent}%`,
          "--property=KillMode=control-group",
          "--property=TimeoutStopSec=10s",
          "--property=OOMPolicy=continue",
          // Only bounds a unit whose client died. It must outlive the client's
          // own deadline: a unit stopped at that same moment loses its control
          // group, and the timed-out run could then be neither measured nor
          // reported as a timeout.
          `--property=RuntimeMaxSec=${Math.ceil(options.timeoutMs / 1000) + 60}`,
          "--",
          process.execPath,
          resolve(import.meta.dir, "verification-resource-supervisor.ts"),
          String(options.memoryMaxBytes),
          ...command,
        ],
        {
          cwd: root,
          signal,
          timeoutMs: 15000,
          graceMs: 10000,
        },
      );
      assert.equal(result.code, 0, "Resource supervisor failed");
      const outcome = await completed;
      if ("error" in outcome) throw outcome.error;
      code = outcome.value;
      assert(
        Number.isSafeInteger(code) && code >= 0 && code <= 255,
        "Missing child exit code",
      );
      await onBoundary?.("exited", { directory });
      tail = (await readFile(resolve(directory, "worker.log"), "utf8")).slice(
        -65536,
      );
    } catch (error) {
      failure = error;
    }
    // Read the bounded payload, retained by its separately housed supervisor.
    const group = await control("show", "--property=ControlGroup", "--value");
    if (
      !/^\/[a-zA-Z0-9_.@/-]+$/.test(group) ||
      group.split("/").includes("..")
    ) {
      // Name the unit's end state and keep the earlier failure visible rather
      // than replacing it.
      const state = await control(
        "show",
        "--property=ActiveState,SubState,Result,ExecMainCode,ExecMainStatus",
      );
      const output = await readFile(resolve(directory, "worker.log"), "utf8")
        .then((log) => sanitizeDiagnostic(log.slice(-2000), root))
        .catch(() => "");
      throw new Error(
        `Invalid control group (${state.split("\n").join(", ")})${
          failure instanceof Error ? ` after: ${failure.message}` : ""
        }${output ? `\nUnit output:\n${output}` : ""}`,
      );
    }
    const base = resolve("/sys/fs/cgroup", `.${group}`, "payload");
    const [peak, events, maximum, swap, cpu, oomGroup] = await Promise.all([
      readFile(resolve(base, "memory.peak"), "utf8"),
      readFile(resolve(base, "memory.events"), "utf8"),
      readFile(resolve(base, "memory.max"), "utf8"),
      readFile(resolve(base, "memory.swap.max"), "utf8"),
      readFile(resolve(base, "cpu.max"), "utf8"),
      readFile(resolve(base, "memory.oom.group"), "utf8"),
    ]);
    evidence = parseCgroupResources(peak, events, maximum);
    assert.equal(
      evidence.memoryMaxBytes,
      options.memoryMaxBytes,
      "Requested memory limit not enforced",
    );
    assert.equal(swap.trim(), "0", "Swap limit not enforced");
    assert.equal(oomGroup.trim(), "1", "Payload-wide OOM kill not enforced");
    const [quota, period] = cpu.trim().split(/\s+/).map(Number);
    assert.equal(
      (quota! / period!) * 100,
      options.cpuQuotaPercent,
      "CPU quota not enforced",
    );
  } finally {
    clearTimeout(timer);
    watching.abort();
    await completed;
    // The service is separately owned by systemd: killing its client is insufficient.
    try {
      try {
        await onBoundary?.("cleanup", { directory });
      } finally {
        const before = await control(
          "show",
          "--property=ActiveState",
          "--value",
        );
        if (before !== "inactive" && before !== "failed") await control("stop");
        const state = await control(
          "show",
          "--property=ActiveState",
          "--value",
        );
        assert(
          state === "inactive" || state === "failed",
          "Constrained service did not drain",
        );
      }
    } finally {
      await writeFile(
        resolve(directory, "resources.json"),
        JSON.stringify(
          {
            schemaVersion: 1,
            limits: options,
            code,
            cancelled: signal.aborted,
            failure:
              failure instanceof Error
                ? sanitizeDiagnostic(failure.message, root)
                : undefined,
            manifest: tail
              .match(
                /evidence: (\.agents\/verification\/runs\/[a-zA-Z0-9_.-]+)/i,
              )?.[1]
              ?.concat("/manifest.json"),
            ...evidence,
          },
          null,
          2,
        ) + "\n",
      );
      // Existing per-case diagnostics retain sanitized checker failures. This log
      // contains only wrapper output; avoid exporting paths or command arguments.
      console.info(
        `Constrained verification: exit=${code ?? "interrupted"}, peak=${evidence?.peakBytes ?? "unavailable"}, OOM kills=${evidence?.oomKills ?? "unavailable"}`,
      );
    }
  }
  // Child completion is not the acceptance boundary: accounting, service drain
  // and retained diagnostics can all yield after it. Reject only after those
  // mandatory effects finish, including cancellation during the final write.
  signal.throwIfAborted();
  assert(evidence, "Missing constrained resource accounting");
  return { code, failure, evidence, directory };
}

/** @internal Live regression: an entire over-budget payload dies while its observer survives. */
export async function verifyResourceOOMIsolation(
  root: string,
  system: boolean,
) {
  const result = await runConstrainedVerification(
    root,
    system,
    [
      process.execPath,
      "-e",
      `const fs = require("node:fs");
const membership = (pid) => fs.readFileSync("/proc/" + pid + "/cgroup", "utf8").trim();
fs.writeFileSync(process.env.RESOURCE_EXIT_FILE + ".membership", JSON.stringify({
  payload: membership("self"), supervisor: membership(process.ppid)
}));
const blocks = [];
setInterval(() => blocks.push(Buffer.alloc(16 * 1024 * 1024, 1)), 10);`,
    ],
    {
      memoryMaxBytes: 64 * 1024 * 1024,
      cpuQuotaPercent: 200,
      timeoutMs: 10000,
    },
    new AbortController().signal,
    async (phase, { directory }) => {
      if (phase !== "exited") return;
      const groups = JSON.parse(
        await readFile(resolve(directory, "exit-code.txt.membership"), "utf8"),
      );
      assert.notEqual(
        groups.payload,
        groups.supervisor,
        "Supervisor shares the OOM-limited payload group",
      );
      assert(groups.payload.endsWith("/payload"));
      assert(groups.supervisor.endsWith("/supervisor"));
    },
  );
  if (result.failure) throw result.failure;
  assert(
    result.evidence.oomKills > 0 && result.code !== 0,
    "Memory limit control did not kill the over-budget process",
  );
}

/** @internal Live regression: a child that outlives its deadline is still measured and reported as a timeout. */
export async function verifyTimeoutAccounting(root: string, system: boolean) {
  const result = await runConstrainedVerification(
    root,
    system,
    ["sleep", "30"],
    {
      memoryMaxBytes: 128 * 1024 * 1024,
      cpuQuotaPercent: 200,
      timeoutMs: 1500,
    },
    new AbortController().signal,
  );
  assert(
    result.failure instanceof Error &&
      result.failure.message === "Constrained verification timed out",
    `Timeout reported as: ${String(result.failure)}`,
  );
  assert.equal(result.code, undefined, "Timed-out child reported an exit");
  assert(result.evidence.peakBytes > 0, "Timed-out run skipped accounting");
}

/** @internal Deterministic live regression: zero-exit child, then cancellation at a held boundary. */
export async function verifyPostExitCancellation(
  root: string,
  system: boolean,
  boundary: "exited" | "cleanup",
) {
  const cancellation = new AbortController();
  const reason = new Error(
    `Synthetic post-exit cancellation during ${boundary}`,
  );
  const phases: string[] = [];
  let directory = "";
  await assert.rejects(
    runConstrainedVerification(
      root,
      system,
      [process.execPath, "-e", "process.exit(0)"],
      {
        memoryMaxBytes: 128 * 1024 * 1024,
        cpuQuotaPercent: 200,
        timeoutMs: 10000,
      },
      cancellation.signal,
      async (phase, context) => {
        phases.push(phase);
        directory = context.directory;
        if (phase === boundary) cancellation.abort(reason);
        await Promise.resolve();
      },
    ),
    (error: unknown) => error === reason,
    "Post-exit cancellation returned success",
  );
  assert.deepEqual(
    phases,
    ["exited", "cleanup"],
    "Cancellation skipped required cleanup",
  );
  const record = JSON.parse(
    await readFile(resolve(directory, "resources.json"), "utf8"),
  );
  assert.equal(
    record.code,
    0,
    "Regression did not reach successful child exit",
  );
  assert.equal(
    record.cancelled,
    true,
    "Cancellation absent from retained accounting",
  );
  assert.equal(record.oomKills, 0, "Unrelated OOM caused rejection");
  assert(record.peakBytes > 0, "Cancellation skipped accounting");
}

/** Run real-cgroup controls before accepting constrained verification. */
export function runResourceRegressions(
  root: string,
  system: boolean,
  signal?: AbortSignal,
) {
  return runVerificationProcess(
    [
      process.execPath,
      resolve(import.meta.dir, "run-tests.ts"),
      "--live",
      "scripts/verification-resources.live.test.ts",
    ],
    {
      cwd: root,
      timeoutMs: 45000,
      env: {
        ...process.env,
        HERDR_RESOURCE_MANAGER: system ? "system" : "user",
      },
      signal,
    },
  );
}

if (import.meta.main) {
  assert(
    process.argv
      .slice(2)
      .every(
        (arg) =>
          arg === "--system" ||
          new RegExp(`^--shard=[1-9][0-9]*/${verificationJobs.length}$`).test(
            arg,
          ),
      ) &&
      new Set(process.argv.slice(2)).size === process.argv.length - 2 &&
      process.argv.filter((arg) => arg.startsWith("--shard=")).length <= 1,
    "Resource gate accepts only --system and a maintained model shard",
  );
  const root = resolve(import.meta.dir, "..");
  const shard = process.argv
    .find((arg) => arg.startsWith("--shard="))
    ?.slice(8);
  if (shard) verificationJob(Number(shard.split("/")[0]));
  const system = process.argv.includes("--system");
  const cancellation = new AbortController();
  const stop = () =>
    cancellation.abort(new Error("Constrained verification cancelled"));
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  try {
    // Real-cgroup regressions include the required over-budget OOM control.
    const regressions = await runResourceRegressions(
      root,
      system,
      cancellation.signal,
    );
    assert.equal(
      regressions.code,
      0,
      `Resource boundary regression failed: ${regressions.stderr}`,
    );
    await verifyResourceCancellation(root, system);
    const result = await runConstrainedVerification(
      root,
      system,
      shard
        ? [process.execPath, "scripts/ci-verification.ts", shard]
        : [process.execPath, "run", "verification:check"],
      shard ? modelLimits : limits,
      cancellation.signal,
    );
    if (result.failure) throw result.failure;
    assert.equal(result.code, 0, "Constrained canonical verification failed");
    assert.equal(
      result.evidence.oomKills,
      0,
      "Canonical verification exceeded its memory limit",
    );
  } finally {
    process.off("SIGINT", stop);
    process.off("SIGTERM", stop);
  }
}
