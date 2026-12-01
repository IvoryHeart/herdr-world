import {
  type ApartmentResident,
  apartmentSessionKey,
} from "../../../shared/apartments";
import type { AgentsPort } from "../storage/agent-store";

/**
 * World's resume result (openspec world-agent-identity task 9.2, design §2).
 * A resume World launched from a resident whose conversation an away World
 * agent ran binds that same agent to the terminal the launch's reply named,
 * on the launch's own connection. Nothing else proves it: a resume typed by
 * hand stays a new agent with a "Same agent?" offer (task 9.1).
 *
 * Returns the agent bound, or null when no single away agent ran it.
 */
export async function bindResumedAgent(
  agents: AgentsPort | undefined,
  resident: Pick<ApartmentResident, "harness" | "session_id"> | undefined,
  launch: {
    adapter: "herdr" | "herdr-core";
    connection_id: string;
    terminal_id: string;
    launched_at: number;
  },
): Promise<string | null> {
  const key = resident ? apartmentSessionKey(resident) : null;
  if (!agents || !key) return null;
  const away = agents
    .list()
    .filter(
      (agent) =>
        agent.ended_at === null && !agent.seat && agent.conversation === key,
    );
  if (away.length !== 1) return null;
  await agents.resume({ agent: away[0]!.id, ...launch });
  return away[0]!.id;
}
