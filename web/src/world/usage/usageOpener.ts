import { requestTownPlace } from "../town/townPlaceRequest";

/**
 * Opens the observatory in Town on This week, what used the most by agent
 * (#1591), with `card` open: a run's (`run:<row key>`) or an agent's group
 * (`group:agent:<agent ID>`). From another view, World shows Town first.
 */
export function openUsage(card: string | null = null) {
  requestTownPlace("observatory", {
    from: "view",
    level: 2,
    target: "agent",
    card,
  });
}

/** This week's card of one run. */
export const usageRunCard = (rowKey: string) => `run:${rowKey}`;

/** This week's card of one agent's runs. */
export const usageAgentCard = (agentId: string) => `group:agent:${agentId}`;
