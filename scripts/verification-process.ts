import {
  type Clock,
  type Scheduler,
  systemClock,
  systemScheduler,
} from "../server/src/service/clock";

/** The supervisor owns only the group returned by its process port. @internal */
export type VerificationProcessPorts = {
  clock: Pick<Clock, "monotonic">;
  scheduler: Scheduler;
  spawn(
    command: string[],
    options: { cwd?: string; env?: ProcessOptions["env"] },
  ): {
    pid: number;
    exited: Promise<number>;
    stdout: ReadableStream<Uint8Array>;
    stderr: ReadableStream<Uint8Array>;
    resourceUsage(): { maxRSS: number } | undefined;
  };
  signalGroup(pid: number, signal: NodeJS.Signals | 0): boolean;
};

/** Native adapter exposed for the two port sanity checks. @internal */
export const systemVerificationProcessPorts: VerificationProcessPorts = {
  clock: systemClock,
  scheduler: systemScheduler,
  spawn: (command, options) =>
    Bun.spawn(command, {
      ...options,
      detached: true,
      stdin: "ignore",
      stdout: "pipe",
      stderr: "pipe",
    }),
  signalGroup(pid, signal) {
    try {
      process.kill(-pid, signal);
      return true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ESRCH") return false;
      throw error;
    }
  },
};

export class VerificationProcessError extends Error {
  constructor(
    readonly reason: "timeout" | "aborted" | "output-limit",
    message: string,
  ) {
    super(message);
  }
}

export type ProcessOptions = {
  cwd?: string;
  env?: Record<string, string | undefined>;
  timeoutMs: number;
  signal?: AbortSignal;
  maxOutputBytes?: number;
  graceMs?: number;
  onStart?(pid: number): void;
  onOutput?(text: string): void;
};

/** Identity probes share the worker's cancellation and report their command. */
export async function runVerificationMetadata(
  command: string[],
  options: Omit<ProcessOptions, "timeoutMs"> = {},
  ports = systemVerificationProcessPorts,
) {
  const label = command.join(" ");
  try {
    const result = await runVerificationProcess(
      command,
      { ...options, timeoutMs: 30_000 },
      ports,
    );
    if (result.code !== 0)
      throw new Error(`exit ${result.code}: ${result.stderr.trim()}`);
    return result;
  } catch (cause) {
    throw new Error(
      `Verification metadata command ${label} failed: ${String(cause)}`,
      { cause },
    );
  }
}

/** Own a Unix process group, including checker grandchildren and inherited pipes. */
export async function runVerificationProcess(
  command: string[],
  options: ProcessOptions,
  ports = systemVerificationProcessPorts,
) {
  if (process.platform === "win32")
    throw new Error(
      "Checker process supervision requires a POSIX runner; use the required CI check on Windows",
    );
  if (!Number.isSafeInteger(options.timeoutMs) || options.timeoutMs <= 0)
    throw new Error("Invalid checker deadline");
  if (options.signal?.aborted)
    throw new VerificationProcessError(
      "aborted",
      "Verification command aborted before spawn",
    );
  const started = ports.clock.monotonic();
  const child = ports.spawn(command, {
    cwd: options.cwd,
    env: options.env,
  });
  let failure: unknown;
  let stopped: Promise<void> | undefined;
  let bytes = 0;
  const limit = options.maxOutputBytes ?? 8 * 1024 * 1024;
  const signalGroup = (signal: NodeJS.Signals | 0) =>
    ports.signalGroup(child.pid, signal);
  const stop = () => {
    if (stopped) return stopped;
    if (!signalGroup("SIGTERM")) return Promise.resolve();
    stopped = new Promise<void>((resolve, reject) => {
      ports.scheduler.schedule(() => {
        try {
          signalGroup("SIGKILL");
          resolve();
        } catch (error) {
          reject(error);
        }
      }, options.graceMs ?? 250);
    });
    return stopped;
  };
  const fail = (error: unknown) => {
    failure ??= error;
    void stop().catch((cleanupError) => {
      failure = cleanupError;
    });
  };
  const abort = () =>
    fail(
      new VerificationProcessError("aborted", "Verification command aborted"),
    );
  const timer = ports.scheduler.schedule(
    () =>
      fail(
        new VerificationProcessError(
          "timeout",
          "Verification command timed out",
        ),
      ),
    options.timeoutMs,
  );
  options.signal?.addEventListener("abort", abort, { once: true });
  if (options.signal?.aborted) abort();
  const read = async (stream: ReadableStream<Uint8Array>) => {
    const chunks: Uint8Array[] = [];
    const reader = stream.getReader();
    const decoder = new TextDecoder();
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > limit) {
          fail(
            new VerificationProcessError(
              "output-limit",
              "Verification output limit exceeded",
            ),
          );
          continue;
        }
        chunks.push(value);
        try {
          options.onOutput?.(decoder.decode(value, { stream: true }));
        } catch (error) {
          fail(error);
        }
      }
    } catch (error) {
      fail(error);
    } finally {
      reader.releaseLock();
    }
    return new TextDecoder().decode(Buffer.concat(chunks));
  };
  try {
    try {
      options.onStart?.(child.pid);
    } catch (error) {
      fail(error);
    }
    const [code, stdout, stderr] = await Promise.all([
      child.exited,
      read(child.stdout),
      read(child.stderr),
    ]);
    // A normally exited parent can leave a quiet daemon behind. Clean the owned
    // group as well, never a shared server or process discovered by name.
    await stop();
    if (failure !== undefined) throw failure;
    return {
      code,
      stdout,
      stderr,
      elapsedMs: Math.round(ports.clock.monotonic() - started),
      maxRSSBytes: child.resourceUsage()?.maxRSS,
    };
  } finally {
    timer.cancel();
    options.signal?.removeEventListener("abort", abort);
    await stop();
  }
}
