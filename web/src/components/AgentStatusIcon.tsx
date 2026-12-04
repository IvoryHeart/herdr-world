import { cn } from "../utils";
import { AgentIcon } from "./AgentIcon";
import type { WorldAgentStatus } from "../../../shared/agentStatus";
import { agentStateKind } from "./agentSession";
import "./AgentStatusIcon.css";

export function AgentStatusIcon({
  agent,
  status,
  className,
}: {
  agent?: string;
  /** World's published status (shared/agentStatus.ts). */
  status?: WorldAgentStatus;
  className?: string;
}) {
  const stateKind = agentStateKind(status);
  return (
    <span className={cn("agent-status-icon", className)} aria-hidden="true">
      <AgentIcon agent={agent} compact />
      <span className={`agent-status-icon-dot is-${stateKind}`} />
    </span>
  );
}
