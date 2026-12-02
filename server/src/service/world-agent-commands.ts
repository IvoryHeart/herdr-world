/**
 * The user's identity choices through World (world-agent-identity 9.1):
 * "Same agent as …?" (`same_as`) and End (`ended`) on a seated agent. Both
 * are World's own facts: the agent store commits them, and the commit is
 * their observation. Nothing is sent to the runtime; the next listing
 * attaches the earlier agent to the seat it takes.
 */
import { offeredAgent, type AgentsPort } from "../storage/agent-store";
import {
  WorldCommandRefused,
  type AgentField,
  type WorldCommandEntity,
  type WorldCommandInput,
} from "../world/commands";
import type { ObservedSnapshots } from "../rpc/context";

type AgentEntity = Extract<WorldCommandEntity, { kind: "agent" }>;

const RECONNECTED =
  "The host reconnected or has not been seen yet; look again and retry.";

export function createWorldAgentCommands(deps: {
  snapshots: Pick<ObservedSnapshots, "topology">;
  agents: () => AgentsPort | undefined;
}) {
  /** The agent seated on this connection and generation now. */
  const seated = (entity: AgentEntity) => {
    if (!deps.snapshots.topology(entity.connection_id, entity.generation))
      return new WorldCommandRefused(RECONNECTED);
    const records = deps.agents()?.list() ?? [];
    const agent = records.find((each) => each.id === entity.agent_id);
    if (
      !agent?.seat ||
      agent.ended_at !== null ||
      agent.seat.connection_id !== entity.connection_id
    )
      return undefined;
    return { agent, records };
  };

  /** The offered agent's ID ("" when none), or "false" while not ended. */
  function current(
    entity: AgentEntity,
    field: AgentField,
  ): string | undefined | WorldCommandRefused {
    const found = seated(entity);
    if (!found || found instanceof WorldCommandRefused) return found;
    return field === "ended"
      ? "false"
      : (offeredAgent(found.records, entity.agent_id) ?? "");
  }

  async function send(command: WorldCommandInput): Promise<"stored"> {
    const entity = command.entity as AgentEntity;
    const port = deps.agents();
    if (!port) throw new WorldCommandRefused("World's agent store is closed.");
    try {
      if (command.field === "same_as")
        await port.same(entity.agent_id, command.value);
      else await port.end(entity.agent_id);
    } catch (error) {
      throw new WorldCommandRefused(
        error instanceof Error ? error.message : String(error),
      );
    }
    return "stored";
  }

  return { current, send };
}
