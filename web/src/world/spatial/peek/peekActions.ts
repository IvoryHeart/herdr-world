import { useMemo } from "react";
import {
  usageRunForPane,
  usageRunList,
} from "../../../../../shared/usageDerived";
import type { AgentUsagePane } from "../../usage/AgentUsageLine";
import { useUsageAnalytics } from "../../usage/usageStore";

/**
 * The card's main action by the agent's state (#1847): one filled button on
 * its bottom row, where the thumb is. A finished agent is followed up; a
 * waiting agent is answered (its offered answers are the main action when
 * shown, so Chat steps back); otherwise Chat opens.
 */
export function peekPrimaryAction(
  status: string,
  answersShown: boolean,
): { label: "Follow up" | "Answer" | "Open chat"; main: boolean } {
  if (status === "done") return { label: "Follow up", main: true };
  if (status === "blocked")
    return answersShown
      ? { label: "Open chat", main: false }
      : { label: "Answer", main: true };
  return { label: "Open chat", main: true };
}

/**
 * Whether the agent's run has a usage warning (the observatory's run read,
 * shared with its usage line): the card's ⋯ shows a dot while one stands.
 */
export function usePeekUsageWarning(pane: AgentUsagePane | null): boolean {
  const state = useUsageAnalytics("run", "7d", pane !== null);
  return useMemo(() => {
    if (!pane || state.status !== "ready") return false;
    const run = usageRunForPane(usageRunList(state.data.rows), pane);
    return Boolean(run?.run.flags.length);
  }, [state, pane]);
}
