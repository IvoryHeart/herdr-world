const changes = new EventTarget();
/** Synthetic core status/read-model events, with task-turn fallback for native I/O that has no fixture notification. */
export const notifyCoreFixtureChange = () =>
  changes.dispatchEvent(new Event("change"));

/**
 * Resolves once `predicate` holds. `what` names the condition in the failure
 * (a function describes the state at the deadline), so a retry says why.
 */
export function until(
  predicate: () => boolean | Promise<boolean>,
  ms = 3_000,
  what?: string | (() => string | Promise<string>),
): Promise<void> {
  return new Promise((resolve, reject) => {
    let turn: ReturnType<typeof setImmediate> | undefined;
    let reading = false,
      dirty = false,
      finished = false;
    const finish = (error?: unknown) => {
      if (finished) return;
      finished = true;
      clearTimeout(deadline);
      clearImmediate(turn);
      changes.removeEventListener("change", read);
      if (error) reject(error);
      else resolve();
    };
    const read = async () => {
      dirty = true;
      if (reading || finished) return;
      reading = true;
      try {
        while (dirty && !finished) {
          dirty = false;
          if (await predicate()) finish();
        }
      } catch (error) {
        finish(error);
      } finally {
        reading = false;
        // Some callers own separate connections: their native replies do not
        // emit this fixture signal. Recheck on an I/O task turn, without a dwell.
        if (!finished) {
          clearImmediate(turn);
          turn = setImmediate(() => void read());
        }
      }
    };
    const deadline = setTimeout(() => {
      if (!what) return finish(new Error("condition not reached"));
      void Promise.resolve()
        .then(() => (typeof what === "function" ? what() : what))
        .then(
          (text) => finish(new Error(`condition not reached: ${text}`)),
          (error) =>
            finish(new Error(`condition not reached (${String(error)})`)),
        );
    }, ms);
    changes.addEventListener("change", read);
    void read();
  });
}
