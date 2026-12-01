import { requestTownPlace } from "../town/townPlaceRequest";

/**
 * Opens the observatory in Town on its sky chart, stars by agent (#1591),
 * with `card` open: a run's (`run:<row key>`) or an agent's constellation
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

/** The sky chart's card of one run. */
export const usageRunCard = (rowKey: string) => `run:${rowKey}`;

/** The sky chart's card of one agent's constellation. */
export const usageAgentCard = (agentId: string) => `group:agent:${agentId}`;
