import {
  systemClock,
  systemScheduler,
  type Clock,
  type Scheduler,
} from "../service/clock";
import { CoreUnavailableError } from "./errors";

// hc 0.1.23 shares 16 commands across all clients on the machine. Leave
// room for other World instances and interactive users of the same core.
const EXEC_SLOTS = 4;

export type CoreExecTiming = { clock?: Clock; scheduler?: Scheduler };
type Exec = (
  params: Record<string, unknown>,
  timeoutMs: number,
) => Promise<unknown>;

/**
 * Share slots across all host readers on one framed connection. Queue time
 * consumes both the program budget (seconds) and the RPC deadline (ms).
 * Dispatch stays bound to the original client, which refuses on close.
 */
export function coreExecQueue(
  { clock = systemClock, scheduler = systemScheduler }: CoreExecTiming,
  dispatch: Exec,
): Exec {
  let active = 0;
  const waiting = new Set<() => void>();
  return async (params, timeoutMs) => {
    const budget =
      typeof params.timeout === "number"
        ? Math.min(timeoutMs, params.timeout * 1000)
        : timeoutMs;
    const start = clock.monotonic();
    if (active < EXEC_SLOTS) active++;
    else {
      await new Promise<void>((resolve, reject) => {
        const admit = () => {
          timer.cancel();
          resolve();
        };
        const timer = scheduler.schedule(() => {
          waiting.delete(admit);
          reject(new CoreUnavailableError("timeout: machine.exec"));
        }, budget);
        waiting.add(admit);
      });
    }
    try {
      const waited = Math.floor(clock.monotonic() - start);
      if (waited >= budget)
        throw new CoreUnavailableError("timeout: machine.exec");
      return await dispatch(
        {
          ...params,
          timeout: Math.ceil((budget - waited) / 1000),
        },
        timeoutMs - waited,
      );
    } finally {
      const next = waiting.values().next().value;
      if (next) {
        waiting.delete(next);
        next();
      } else active--;
    }
  };
}
