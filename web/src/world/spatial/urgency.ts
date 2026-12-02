/**
 * The urgency order of an agent's attention marks, shared by every spatial
 * view: blocked first, then a question for you, then out of fuel, then
 * finished work not reviewed yet. Town ranks its far bubbles by it
 * (townBubbleCalm.ts); the World view lights a desk's window by it
 * (world-view design D3). A mark always comes with text: never colour alone.
 */

/** Attention marks in urgency order, most urgent first. */
export const AGENT_URGENCY_ORDER = ["blocked", "ask", "fuel", "done"] as const;

export type AgentUrgency = (typeof AGENT_URGENCY_ORDER)[number];

/**
 * An agent's attention mark, if any: out of fuel says so whatever else it
 * reports; otherwise blocked, then an open question for you, then a finish
 * not seen yet. Working, quiet, unknown and idle agents have none.
 */
export function agentUrgency(agent: {
  status: string;
  asking: boolean;
  seen: boolean;
  fuel: boolean;
}): AgentUrgency | null {
  if (agent.fuel) return "fuel";
  if (agent.status === "blocked") return "blocked";
  if (agent.asking) return "ask";
  if (agent.status === "done" && !agent.seen) return "done";
  return null;
}
