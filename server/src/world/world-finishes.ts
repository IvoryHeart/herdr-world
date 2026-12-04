import {
  DESK_OBSERVATION_LIMIT,
  deskKey,
  validDeskIdentity,
} from "../../../shared/deskState";
import type { WorldAgentStatus } from "../../../shared/agentStatus";
import { admittedAgentPanes } from "./desk-observation";

const BUSY: ReadonlySet<WorldAgentStatus> = new Set(["working", "blocked"]);

type Seen = {
  connectionId: string;
  status: WorldAgentStatus;
  finishedAt: number | null;
};

/**
 * When the service saw each agent's turn end (#1694): an agent that a fresh
 * read shows idle after one showed it working or blocked has finished, until
 * a read shows it busy again. Fed by every admitted fresh read of both
 * runtimes (Desk's own stops cover Herdr TUI hosts only), keyed by Desk
 * identity, so a new session or connection generation starts unfinished.
 * In memory and bounded: a service restart forgets herdr-core finishes, and
 * an agent absent from a read keeps its entry until its connection's
 * generation changes or the oldest entries are dropped past the limit.
 */
export class WorldFinishes {
  private readonly seen = new Map<string, Seen>();
  private readonly generations = new Map<string, number>();

  constructor(private readonly limit = DESK_OBSERVATION_LIMIT) {}

  observe(
    connectionId: string,
    generation: number,
    panes: readonly Record<string, unknown>[],
    observedAt: number,
    agents: readonly Record<string, unknown>[] = [],
  ) {
    if (this.generations.get(connectionId) !== generation) {
      for (const [key, entry] of this.seen)
        if (entry.connectionId === connectionId) this.seen.delete(key);
      this.generations.delete(connectionId);
      this.generations.set(connectionId, generation);
      while (this.generations.size > this.limit)
        this.generations.delete(this.generations.keys().next().value!);
    }
    for (const { terminalId, session, status } of admittedAgentPanes(
      panes,
      agents,
    )) {
      const identity = {
        connection_id: connectionId,
        connection_generation: generation,
        terminal_id: terminalId,
        agent_session_fingerprint: session,
      };
      if (!validDeskIdentity(identity)) continue;
      const key = deskKey(identity);
      const before = this.seen.get(key);
      const finishedAt = BUSY.has(status)
        ? null
        : status === "idle" && before && BUSY.has(before.status)
          ? observedAt
          : (before?.finishedAt ?? null);
      // Re-inserted, so the least recently read entries are dropped first.
      this.seen.delete(key);
      // An unknown status tells nothing: the last known one stands.
      this.seen.set(key, {
        connectionId,
        status: status === "unknown" && before ? before.status : status,
        finishedAt,
      });
    }
    while (this.seen.size > this.limit)
      this.seen.delete(this.seen.keys().next().value!);
  }

  /** When the identity's turn ended, if the service saw it end. */
  readonly finishedAt = (key: string) => this.seen.get(key)?.finishedAt ?? null;
}
