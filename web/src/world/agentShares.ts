import { parseWorldShares, type WorldShare } from "../../../shared/worldShares";
import type { WorldRuntimeState } from "./runtimeStore";

const CHECKED = new WeakMap<readonly unknown[], readonly WorldShare[]>();

/** The published records that are well formed; each snapshot's list once. */
function checked(shares: readonly unknown[]) {
  let known = CHECKED.get(shares);
  if (!known) {
    known = parseWorldShares(shares) ?? NONE;
    CHECKED.set(shares, known);
  }
  return known;
}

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
  shares: readonly unknown[] | undefined,
  agentId: string | null,
): readonly WorldShare[] {
  return agentId && shares
    ? checked(shares).filter((share) => share.agent_id === agentId)
    : NONE;
}
