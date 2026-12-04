import type { Logger } from "../utils/logger";
import { isRecord, stringValue } from "./session-utils";

/** Panes remembered at once; the oldest is forgotten first. */
const PANE_LIMIT = 512;

/**
 * Logs once at info when Herdr's `agent.get` stops reporting an agent
 * session for a pane it reported one for, so a Herdr-side loss can be
 * chased upstream if it recurs (#1669). Chat treats that answer as
 * transient and re-checks; this only records it.
 */
export function createSessionLossLog(logger: Pick<Logger, "info">) {
  // Pane → whether its last answer carried a session (false: lost, logged).
  const panes = new Map<string, boolean>();
  return (paneId: string, info: Record<string, unknown> | null) => {
    if (!info || !stringValue(info.agent)) return;
    const reported = isRecord(info.agent_session);
    const before = panes.get(paneId);
    if (reported === before) return;
    panes.delete(paneId);
    panes.set(paneId, reported);
    if (panes.size > PANE_LIMIT) panes.delete(panes.keys().next().value!);
    if (!reported && before === true)
      logger.info("Herdr stopped reporting an agent session", {
        pane: paneId,
        agent: stringValue(info.agent),
        agent_status: stringValue(info.agent_status) || "unknown",
      });
  };
}
