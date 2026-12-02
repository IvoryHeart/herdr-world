import type { Pane } from "./types";
import { basename, shortId } from "./utils";
import { agentTitle } from "../../shared/agentMetadata";

export { agentTitle };

/**
 * A pane's agent title (see agentTitle). Without a Herdr name it is exactly
 * the harness text the caller showed before (`pane.agent` unless given).
 */
export function paneAgentTitle(
  pane: Pick<Pane, "agent_name" | "agent">,
  harness: string | undefined = pane.agent,
): string {
  return agentTitle(pane.agent_name, harness);
}

/** An agent pane in a list: "reviewer · claude · repo · 1a2b3c4d". */
export function paneAgentListing(pane: Pane): string {
  return [
    paneAgentTitle(pane) || "Agent",
    basename(pane.foreground_cwd || pane.cwd),
    shortId(pane.pane_id),
  ]
    .filter(Boolean)
    .join(" · ");
}
