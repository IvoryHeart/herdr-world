import type { WorldShare } from "../../../shared/worldShares";
import type { WorldRuntimeState } from "./runtimeStore";

const NONE: readonly WorldShare[] = [];

/** The World agent World attributed to this pane, or null. */
export function agentAt(
  state: Pick<WorldRuntimeState, "connections">,
  connectionId: string,
  paneId: string | undefined,
): string | null {
  if (!paneId) return null;
  return (
    state.connections
      .find((one) => one.connectionId === connectionId)
      ?.snapshot?.panes.find((pane) => pane.pane_id === paneId)?.agent_id ??
    null
  );
}

/**
 * The files the agent seated in this pane shared with the owner (#1837),
 * from World's published `shares`, newest first. Every view reads them here.
 */
export function agentShares(
  shares: readonly WorldShare[] | undefined,
  agentId: string | null,
): readonly WorldShare[] {
  return agentId && shares
    ? shares.filter((share) => share.agent_id === agentId)
    : NONE;
}
