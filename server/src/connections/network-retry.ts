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

type RetryTimer = ReturnType<Scheduler["schedule"]>;

export type RetryState = {
  /** User connection intent survives a temporarily absent runtime. */
  wanted: boolean;
  enabled: boolean;
  attempt: number;
  authAttempt: number;
  token: number;
  retryTimer: RetryTimer | null;
  stableTimer: RetryTimer | null;
};

export function createRetryState(): RetryState {
  return {
    wanted: false,
    enabled: false,
    attempt: 0,
    authAttempt: 0,
    token: 0,
    retryTimer: null,
    stableTimer: null,
  };
}
