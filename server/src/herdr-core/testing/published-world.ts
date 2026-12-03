import type { AgentSessionFileAccess } from "../../agent/session-file-access";
import { normalizeAgentName } from "../../agent/chat-harnesses";
import { reportedSessionId } from "../../agent/harness-session-id";
import type { createPublishedConversations } from "../../service/world-agents";
import {
  readProcessClaim,
  type ProcessClaim,
} from "../../world/process-conversations";
import { coreFront } from "../../world/runtime-fronts";
import type {
  WorldAgentEntry,
  WorldConnectionSnapshot,
} from "../../world/snapshot-types";
import type { coreWorld } from "./core-world";

/**
 * World's publication of each core agent's conversation, from the same
 * reader World runs on a core terminal (readProcessClaim over coreFront):
 * the claim it names becomes the agent's published conversation.
 */
export async function publishWorld(
  w: Awaited<ReturnType<typeof coreWorld>>,
  access: AgentSessionFileAccess,
  world: ReturnType<typeof createPublishedConversations>,
  connectionId?: string,
) {
  const lease = w.lease(connectionId);
  const { panes } = await w.rows(connectionId);
  const claims = new Map<string, ProcessClaim>();
  const agents: WorldAgentEntry[] = [];
  for (const pane of panes) {
    const harness = normalizeAgentName(String(pane.agent ?? ""));
    if (!harness) continue;
    const claim = await readProcessClaim(
      coreFront(lease.runtime.core, pane.pane_id),
      access,
      harness,
    );
    claims.set(pane.pane_id, claim);
    const id =
      claim.state === "unknown"
        ? null
        : reportedSessionId(harness, claim.session);
    agents.push({
      agent_id: `a-${pane.pane_id}`,
      state: "live",
      harness,
      folder: null,
      name: null,
      conversation:
        claim.state === "unknown" || !id
          ? {
              state: "unknown",
              item: null,
              reason:
                claim.state === "unknown" ? claim.reason : "no conversation ID",
            }
          : {
              state: claim.state,
              item: `${harness}/${id}`,
              source: claim.source ?? "process",
            },
      seat: {
        connection_id: lease.runtime.identity.id,
        terminal_id: pane.pane_id,
        pane_id: pane.pane_id,
      },
    });
  }
  world.published(
    agents,
    [
      {
        connection_id: lease.runtime.identity.id,
        state: "ready",
        stale: false,
        generation: lease.generation,
        snapshot_generation: lease.generation,
        snapshot: null,
      } as unknown as WorldConnectionSnapshot,
    ],
    (seat) => {
      const claim = claims.get(seat.terminal_id);
      return claim && claim.state !== "unknown" ? claim.session : undefined;
    },
  );
}
