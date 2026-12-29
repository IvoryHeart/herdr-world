import { networkInterfaces } from "node:os";
import { systemScheduler, type Scheduler } from "../service/clock";

/** Watch only while a retryable SSH connection is waiting. The original
 * callback still checks its supervision token, intent and generation. */
export function networkRetry(
  scheduler: Scheduler = systemScheduler,
  read = networkInterfaces,
) {
  const waiting = new Set<() => void>();
  let timer: ReturnType<Scheduler["schedule"]> | undefined;
  const addresses = () => {
    try {
      return Object.entries(read())
        .flatMap(([name, rows]) =>
          (rows ?? [])
            .filter((row) => !row.internal)
            .map((row) => [name, row.family, row.address].join("|")),
        )
        .sort()
        .join(",");
    } catch {
      return null;
    }
  };
  let last: string | null = null;
  function arm() {
    timer = scheduler.schedule(() => {
      timer = undefined;
      const current = addresses();
      if (current !== null && last !== null && current !== last) {
        for (const wake of [...waiting]) wake();
      }
      last = current ?? last;
      if (waiting.size && !timer) arm();
    }, 5000);
    timer.unref?.();
  }
  return (
    schedule: Scheduler["schedule"],
    callback: () => void,
    delay: number,
  ) => {
    const cancel = () => {
      waiting.delete(wake);
      retry.cancel();
      if (!waiting.size) {
        timer?.cancel();
        timer = undefined;
      }
    };
    const wake = () => {
      if (!waiting.has(wake)) return;
      cancel();
      callback();
    };
    const retry = schedule(wake, delay);
    waiting.add(wake);
    if (!timer) {
      last = addresses();
      arm();
    }
    return { cancel };
  };
}

export function retryDelay(
  base: number,
  max: number,
  attempt: number,
  random: number,
) {
  const window = Math.min(max, base * 2 ** attempt);
  return Math.floor(
    window / 2 + Math.max(0, Math.min(1, random)) * (window / 2),
  );
}

type RetryTimer = ReturnType<Scheduler["schedule"]>;

export type ConnectionRetryOptions = {
  baseDelayMs?: number;
  maxDelayMs?: number;
  /** Optional finite policy; ordinary transient recovery continues until stopped. */
  maxAttempts?: number;
  stableResetMs?: number;
  random?: () => number;
  schedule?: (callback: () => void, delayMs: number) => RetryTimer;
};

export type RetryState = {
  /** User connection intent survives a temporarily absent runtime. */
  wanted: boolean;
  enabled: boolean;
  attempt: number;
  token: number;
  retryTimer: RetryTimer | null;
  stableTimer: RetryTimer | null;
};
