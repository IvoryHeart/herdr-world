import {
  DESK_OBSERVATION_LIMIT,
  deskKey,
  validDeskIdentity,
  type DeskIdentity,
} from "../../../shared/deskState";
import type { WorldAgentStatus } from "../../../shared/agentStatus";
import type { FinishSeen } from "../../../shared/worldFinished";
import { admittedAgentPanes } from "./desk-observation";

const BUSY: ReadonlySet<WorldAgentStatus> = new Set(["working", "blocked"]);

type Seen = {
  connectionId: string;
  status: WorldAgentStatus;
  /** The program at the address (herdr-core's occupant fingerprint). */
  occupant: string | null;
  finishedAt: number | null;
  /** When a read first showed it blocked, while it stays blocked. */
  blockedAt: number | null;
  /** The finish stop marked reviewed, until the agent works again. */
  reviewed: string | null;
};

/** The review stop of a finish only the service's reads saw. */
const seenStop = (entry: Seen) =>
  `seen:${JSON.stringify([entry.finishedAt, entry.occupant])}`;

/**
 * What the service's own reads saw of each agent (#1694), on both runtimes
 * (Desk's own stops cover Herdr TUI hosts only), keyed by Desk identity, so
 * a new session or connection generation starts afresh:
 *
 * - its turn's end: a fresh read shows it idle after one showed it working
 *   or blocked; it is finished until a read shows it busy again;
 * - when it began waiting: the first read that showed it blocked, for the
 *   agents whose runtime reports no activity time (herdr-core);
 * - the review of a finish Desk has no stop for (herdr-core): the occupant
 *   that finished, at the generation it finished in, until it works again
 *   or another program takes the address.
 *
 * In memory and bounded: a service restart forgets these, and an agent
 * absent from a read keeps its entry until its connection's generation
 * changes or the oldest entries are dropped past the limit.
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
    const occupants = new Map<string, string>();
    for (const pane of panes)
      if (
        typeof pane.terminal_id === "string" &&
        typeof pane.core_occupant_fingerprint === "string" &&
        pane.core_occupant_fingerprint
      )
        occupants.set(pane.terminal_id, pane.core_occupant_fingerprint);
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
      const occupant = occupants.get(terminalId) ?? null;
      const known = this.seen.get(key);
      // Another program at the address starts afresh.
      const before = known?.occupant === occupant ? known : undefined;
      // An unknown status tells nothing: the last known one stands.
      const now = status === "unknown" && before ? before.status : status;
      const finishedAt = BUSY.has(now)
        ? null
        : now === "idle" && before && BUSY.has(before.status)
          ? observedAt
          : (before?.finishedAt ?? null);
      // Re-inserted, so the least recently read entries are dropped first.
      this.seen.delete(key);
      this.seen.set(key, {
        connectionId,
        status: now,
        occupant,
        finishedAt,
        blockedAt:
          now === "blocked"
            ? before?.status === "blocked"
              ? (before.blockedAt ?? observedAt)
              : observedAt
            : null,
        reviewed: BUSY.has(now) ? null : (before?.reviewed ?? null),
      });
    }
    while (this.seen.size > this.limit)
      this.seen.delete(this.seen.keys().next().value!);
  }

  /** The finish the service saw for this identity, and its review stop. */
  readonly finish: FinishSeen = (key) => {
    const entry = this.seen.get(key);
    if (!entry) return null;
    const stop = seenStop(entry);
    return {
      at: entry.finishedAt,
      stop,
      reviewed: entry.reviewed === stop,
    };
  };

  /** When the agent began waiting, as the service's reads saw it. */
  readonly waitingSince = (key: string) =>
    this.seen.get(key)?.blockedAt ?? null;

  /**
   * Marks (or unmarks) the finish `stop` reviewed. Refused unless it names
   * the identity's current finish: the same connection generation, terminal,
   * session and occupant the service last read, not busy since.
   */
  review(identity: DeskIdentity, stop: string, reviewed: boolean) {
    if (!validDeskIdentity(identity)) return false;
    if (
      this.generations.get(identity.connection_id) !==
      identity.connection_generation
    )
      return false;
    const entry = this.seen.get(deskKey(identity));
    if (!entry || BUSY.has(entry.status) || seenStop(entry) !== stop)
      return false;
    entry.reviewed = reviewed ? stop : null;
    return true;
  }
}
