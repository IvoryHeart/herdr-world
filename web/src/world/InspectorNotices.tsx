import type { ReactNode } from "react";
import { AgentBinNotice } from "./bin/AgentBinNotice";
import { WorldLoader } from "./WorldLoader";

/**
 * What an agent's window says under its header: that the agent is in the
 * bin (AgentBinNotice), then why it could not be focused, or else that its
 * Chat is not readable yet and Terminal shows meanwhile.
 */
export function InspectorNotices({
  agent,
  focusNotice,
  waitSince,
  waitingName,
  onStayOnTerminal,
}: {
  agent: {
    connectionId: string;
    runtimeGeneration: number;
    terminalId?: string;
  };
  focusNotice: ReactNode;
  /** When the window began waiting for Chat; 0 while it is not waiting. */
  waitSince: number;
  waitingName: string;
  onStayOnTerminal(): void;
}) {
  return (
    <>
      <AgentBinNotice
        connectionId={agent.connectionId}
        generation={agent.runtimeGeneration}
        terminalId={agent.terminalId}
      />
      {focusNotice ??
        (waitSince ? (
          <WorldLoader
            className="world-inspector-chat-wait"
            since={waitSince}
            label="Chat is not available yet: showing Terminal"
            longerLabel="Still showing Terminal: Chat is not available yet"
            detail={`Chat opens here when ${waitingName}'s conversation can be read.`}
            actions={
              <button type="button" onClick={onStayOnTerminal}>
                Stay on Terminal
              </button>
            }
          />
        ) : null)}
    </>
  );
}
