/**
 * What each runtime says runs in front of a terminal, for World's one
 * conversation reader (process-conversations.ts `readProcessClaim`). This
 * is the only per-runtime part of a conversation read: which process is in
 * front. Which conversation that process holds is the harness's own record
 * on the agent's host, read the same way for every runtime.
 */
import type { FrontProcess } from "../agent/process-session";
import type { Front } from "./process-conversations";

/** A Herdr TUI pane's foreground processes, from `pane.process_info`. */
export const tuiFront =
  (
    call: (method: string, params: Record<string, unknown>) => Promise<unknown>,
    paneId: string,
  ) =>
  async (): Promise<Front> => {
    const info = (await call("pane.process_info", { pane_id: paneId })) as {
      process_info?: { foreground_processes?: unknown };
    } | null;
    const listed = info?.process_info?.foreground_processes;
    return {
      processes: (Array.isArray(listed) ? listed : []).filter(
        (item) => !!item && typeof item === "object",
      ),
    };
  };

/** The part of a herdr-core connection's listing a front reads. */
export type CoreFrontView = {
  terminal(address: string): object | undefined;
  occupancy(address: string): number | null;
};

/**
 * A herdr-core terminal's foreground leader: core lists it (pid, name,
 * argv) itself, so nothing is asked of the runtime. The same program and
 * occupant must still be there when the host read lands (a `cd` alone is the
 * same program); a terminal on another machine core reaches is never read
 * on this host.
 */
export const coreFront =
  (view: CoreFrontView, address: string) => async (): Promise<Front> => {
    const seat = () => {
      const record = view.terminal(address) as
        | { foreground?: unknown; remote?: unknown }
        | undefined;
      const { pid, name, argv } = (record?.foreground ?? {}) as Record<
        string,
        unknown
      >;
      return {
        record,
        identity: JSON.stringify([
          pid,
          name,
          argv,
          view.occupancy(address) ?? null,
        ]),
      };
    };
    const { record, identity } = seat();
    if (record?.remote === true)
      return { unknown: "the terminal runs on another machine" };
    const foreground = record?.foreground as FrontProcess | undefined;
    return {
      processes: foreground ? [foreground] : [],
      unchanged: () => seat().identity === identity,
    };
  };
