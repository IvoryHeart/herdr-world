import type { Scheduler } from "../service/clock";

/** One complete answer per window; a dormant waiter performs no reads. */
export class RevisionWaiters {
  private readonly listeners = new Set<() => void>();
  constructor(
    private readonly revision: () => number,
    private readonly scheduler: Scheduler,
  ) {}

  changed() {
    for (const notify of [...this.listeners]) notify();
  }

  wait(after: number, ms: number, signal?: AbortSignal): Promise<boolean> {
    if (this.revision() !== after) return Promise.resolve(true);
    if (signal?.aborted || ms <= 0) return Promise.resolve(false);
    return new Promise((resolve) => {
      const finish = (changed: boolean) => {
        timer.cancel();
        this.listeners.delete(notify);
        signal?.removeEventListener("abort", aborted);
        resolve(changed);
      };
      const notify = () => {
        if (this.revision() !== after) finish(true);
      };
      const aborted = () => finish(false);
      const timer = this.scheduler.schedule(() => finish(false), ms);
      this.listeners.add(notify);
      signal?.addEventListener("abort", aborted, { once: true });
      notify();
    });
  }
}
