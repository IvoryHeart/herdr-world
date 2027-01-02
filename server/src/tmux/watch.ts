import type { Scheduler } from "../service/clock";

/** A read-only, size-ignoring control client. Old tmux/SSH failures use polling. */
export function watchTmux(
  argv: string[],
  scheduler: Scheduler,
  invalidate: () => void,
) {
  let closed = false;
  let process: ReturnType<typeof Bun.spawn> | undefined;
  let settle!: () => void;
  const ready = new Promise<void>((resolve) => {
    settle = resolve;
  });
  const deadline = scheduler.schedule(() => {
    process?.kill();
    settle();
  }, 5000);
  const stop = () => {
    if (closed) return;
    closed = true;
    deadline.cancel();
    settle();
    try {
      process?.kill();
    } catch {
      /* the observer already exited */
    }
  };
  try {
    process = Bun.spawn(argv, {
      stdin: "pipe",
      stdout: "pipe",
      stderr: "ignore",
    });
    void (async () => {
      let pending = "";
      const decoder = new TextDecoder();
      try {
        for await (const bytes of process!
          .stdout as ReadableStream<Uint8Array>) {
          if (closed) break;
          pending += decoder.decode(bytes, { stream: true });
          if (pending.length > 64 * 1024) {
            stop();
            break;
          }
          let newline: number;
          while ((newline = pending.indexOf("\n")) >= 0) {
            const line = pending.slice(0, newline);
            pending = pending.slice(newline + 1);
            if (line.startsWith("%session-changed ")) {
              deadline.cancel();
              settle();
            }
            // Protocol notifications only; terminal output never becomes state.
            if (
              /^%(?:sessions-changed|session-renamed|window-add|window-close|window-renamed|layout-change|pane-mode-changed|pane-exited)(?: |$)/.test(
                line,
              )
            )
              invalidate();
          }
        }
      } catch {
        /* read-only polling repairs an unavailable control stream */
      } finally {
        deadline.cancel();
        settle();
      }
    })();
    void process.exited.finally(() => {
      deadline.cancel();
      settle();
    });
  } catch {
    deadline.cancel();
    settle();
  }
  return { ready, stop };
}
