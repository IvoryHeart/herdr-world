/**
 * Who arrives when: a new agent's arrival, shared by Town
 * (town/townArrivals.ts walks it along Town's streets) and the World view
 * (isles/useIslesArrivals.ts walks it from the University). A start played
 * in one view is played in neither again (page memory). Pure.
 */

import { AGENT_START_KEEP_MS, type AgentStart } from "../agentStarts";

/** A view's point (Town's world pixels): where a placed start's door is. */
type ArrivalPoint = { x: number; y: number };

/** An agent as a view's model has it: its key and its terminal. */
type ArrivalAgent = {
  key: string;
  currentTerminalRef: {
    connectionId: string;
    generation: number;
    nativeId: string;
  };
};

/** @internal Arrivals that start together set off this far apart. */
export const TOWN_ARRIVAL_STAGGER_MS = 700;
/** The welcome over the seated agent. */
const TOWN_ARRIVAL_WELCOME_MS = 1600;
/**
 * Once in, how long the welcome waits for the agent to sit at its desk before
 * it plays wherever the agent is (a desk it cannot reach). The walk indoors
 * is hurried to TOWN_ARRIVAL_INDOOR_S (townActors.ts).
 */
export const TOWN_ARRIVAL_SIT_WAIT_MS = 3500;

const playedStarts = new Set<number>();

export type TownArrivalFrom = "center" | "stop" | "door";

export type TownArrival = {
  /** The start it plays (AgentStart.id). */
  id: number;
  agentKey: string;
  from: TownArrivalFrom;
  /** Where it steps out, when `from` is a place's door (world pixels). */
  door?: ArrivalPoint;
  /** When it steps out (ms, clock.monotonic()); before then it waits. */
  begin: number;
  /** When it reaches the front door; `begin` when it does not walk. */
  end: number;
  /** Reduced motion: no walk, a still highlight at its desk. */
  still: boolean;
};

/** Each started agent in the model, by its qualified terminal. */
export function townAgentsByTerminal(model: {
  agents: { values(): Iterable<ArrivalAgent> };
}) {
  const byTerminal = new Map<string, string>();
  for (const agent of model.agents.values()) {
    const ref = agent.currentTerminalRef;
    byTerminal.set(
      `${ref.connectionId}\0${ref.generation}\0${ref.nativeId}`,
      agent.key,
    );
  }
  return (
    start: Pick<AgentStart, "connectionId" | "generation" | "terminalId">,
  ) =>
    byTerminal.get(
      `${start.connectionId}\0${start.generation}\0${start.terminalId}`,
    );
}

/**
 * Which arrivals play. Each confirmed start plays once, as soon as Town shows
 * its agent, and only while it is recent (AGENT_START_KEEP_MS).
 */
export class TownArrivals {
  arrivals: readonly TownArrival[] = [];

  /**
   * `played`: the starts already played, across Town's mounts (page memory),
   * so returning to Town never plays one again.
   */
  constructor(private readonly played: Set<number> = playedStarts) {}

  /**
   * Take new starts and drop finished arrivals at `now`. `walkMs` is the
   * agent's walk outdoors, null when it cannot walk (no building or stop).
   * Returns whether the arrivals changed.
   */
  update(
    starts: readonly AgentStart[],
    agentOf: (start: AgentStart) => string | undefined,
    walkMs: (
      agentKey: string,
      from: TownArrivalFrom,
      door?: ArrivalPoint,
    ) => number | null,
    now: number,
    still: boolean,
  ): boolean {
    const kept = this.arrivals.filter(
      (arrival) => now < townArrivalDone(arrival),
    );
    let changed = kept.length !== this.arrivals.length;
    let last = Math.max(-Infinity, ...kept.map((arrival) => arrival.begin));
    for (const start of starts) {
      if (this.played.has(start.id)) continue;
      // Too old to be news: Town opened long after it, or never showed it.
      if (now - start.at >= AGENT_START_KEEP_MS) {
        this.played.add(start.id);
        continue;
      }
      const agentKey = agentOf(start);
      if (!agentKey) continue;
      this.played.add(start.id);
      if (kept.some((arrival) => arrival.agentKey === agentKey)) continue;
      const from: TownArrivalFrom = start.door
        ? "door"
        : start.from === "center"
          ? "center"
          : "stop";
      const begin = Math.max(now, last + TOWN_ARRIVAL_STAGGER_MS);
      const walk = still ? 0 : (walkMs(agentKey, from, start.door) ?? 0);
      kept.push({
        id: start.id,
        agentKey,
        from,
        ...(start.door ? { door: start.door } : {}),
        begin,
        end: begin + walk,
        still,
      });
      last = begin;
      changed = true;
    }
    if (changed) this.arrivals = kept;
    return changed;
  }

  /** Agents still outside at `now`: waiting their turn or walking. */
  outside(now: number): string[] {
    return this.arrivals
      .filter((arrival) => arrival.end > arrival.begin && now < arrival.end)
      .map((arrival) => arrival.agentKey)
      .sort();
  }

  /**
   * Agents whose arrival is not over at `now`: outside, walking in or being
   * welcomed. Their goal is their desk, so each sits for its welcome.
   */
  welcoming(now: number): string[] {
    return this.arrivals
      .filter((arrival) => now < townArrivalDone(arrival))
      .map((arrival) => arrival.agentKey)
      .sort();
  }

  /** The next time the outside agents or the arrivals change, or null. */
  nextChange(now: number): number | null {
    const times = this.arrivals
      .flatMap((arrival) => [arrival.end, townArrivalDone(arrival)])
      .filter((time) => time > now);
    return times.length ? Math.min(...times) : null;
  }
}

/** @internal When an arrival is over: its welcome has played, whenever it sat. */
export const townArrivalDone = (arrival: TownArrival) =>
  arrival.end + TOWN_ARRIVAL_SIT_WAIT_MS + TOWN_ARRIVAL_WELCOME_MS;
