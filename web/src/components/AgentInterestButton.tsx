import type { Pane } from "../types";
import { useAgentInterest } from "../world/useAgentInterest";
import { interestThroughWorld } from "../world/worldCommands";
import { InterestButton, type InterestChoice } from "./InterestButton";

/** Shared choice and qualified save for header and window-menu presentation. */
export function useAgentInterestChoice(
  connectionId: string,
  pane?: Pane,
): InterestChoice | null {
  const interest = useAgentInterest();
  if (!pane?.agent || !pane.terminal_id) return null;
  const terminalId = pane.terminal_id;
  return {
    current: interest.interestOf(connectionId, terminalId),
    quiet: interest.anyFocused,
    override: interest.overrideOf(connectionId, terminalId),
    description: interest.descriptionOf(connectionId, terminalId),
    // World saves the choice (world.command `interest`) and every view
    // shows it from the publication; a refusal is reported as a notice.
    onDefault: async () => {
      await interestThroughWorld(connectionId, terminalId, null);
    },
    onInterest: async (next) => {
      await interestThroughWorld(connectionId, terminalId, next);
    },
  };
}

/** Shared by Spaces and World Inspectors, with the same saved choice. */
export function AgentInterestButton({
  connectionId,
  pane,
}: {
  connectionId: string;
  pane?: Pane;
}) {
  const choice = useAgentInterestChoice(connectionId, pane);
  return choice ? <InterestButton {...choice} /> : null;
}
