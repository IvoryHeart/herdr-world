import type { ReactNode } from "react";
import { AgentBinNotice } from "./bin/AgentBinNotice";

/**
 * What an agent's window says under its header: that the agent is in the
 * bin (AgentBinNotice), then the notice that stands (why it could not be
 * focused, its host's connection), or else that its Chat is not readable
 * yet and Terminal shows meanwhile.
 */
export function InspectorNotices({
  agent,
  notice,
  waiting,
  waitingName,
}: {
  agent: {
    connectionId: string;
    runtimeGeneration: number;
    terminalId?: string;
  };
  notice: ReactNode;
  /** The window waits on Terminal until Chat can be read. */
  waiting: boolean;
  waitingName: string;
}) {
  return (
    <>
      <AgentBinNotice
        connectionId={agent.connectionId}
        generation={agent.runtimeGeneration}
        terminalId={agent.terminalId}
      />
      {notice ??
        (waiting ? (
          // One plain line; the bar's Chat and Terminal buttons are the
          // choice, so it asks nothing.
          <p className="world-inspector-chat-wait" role="status">
            Showing Terminal until Chat can read {waitingName}
            &apos;s conversation. Chat opens here then.
          </p>
        ) : null)}
    </>
  );
}
