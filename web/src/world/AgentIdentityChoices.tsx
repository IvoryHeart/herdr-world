import { useState } from "react";
import { endAgentThroughWorld, sameAgentThroughWorld } from "./worldCommands";
import { useWorldPanes } from "./runtimeHooks";

/**
 * The agent-settings popover's identity choices (world-agent-identity 9.1),
 * as World published them on the terminal's row: "Same agent as …?" when
 * World offers an earlier agent, and End. Both go through World and are
 * final; every view follows the publication.
 */
export function AgentIdentityChoices({
  connectionId,
  terminalId,
}: {
  connectionId: string;
  terminalId?: string;
}) {
  const panes = useWorldPanes(connectionId);
  const pane = terminalId
    ? panes?.find((row) => row.terminal_id === terminalId)
    : undefined;
  const [ending, setEnding] = useState(false);
  if (!pane?.agent_id || !terminalId) return null;
  const offer = pane.agent_offer;
  return (
    <div className="workspace-inspector-agent-identity">
      {offer ? (
        <button
          type="button"
          className="workspace-inspector-agent-settings-link"
          onClick={() =>
            void sameAgentThroughWorld(connectionId, terminalId, offer.agent_id)
          }
        >
          Same agent as {offer.name ?? "the earlier one"}?
        </button>
      ) : null}
      {ending ? (
        <span className="workspace-inspector-agent-identity-confirm">
          End this agent for good?
          <button
            type="button"
            onClick={() => {
              setEnding(false);
              void endAgentThroughWorld(connectionId, terminalId);
            }}
          >
            End
          </button>
          <button type="button" onClick={() => setEnding(false)}>
            Keep
          </button>
        </span>
      ) : (
        <button
          type="button"
          className="workspace-inspector-agent-settings-link"
          onClick={() => setEnding(true)}
        >
          End agent…
        </button>
      )}
    </div>
  );
}
