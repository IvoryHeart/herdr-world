/**
 * Where an agent stands, as every spatial view places it (Town spec, *Town
 * agent locations*; world-view design D3): blocked, asking and unchecked
 * finished agents wait at their reception in that order, blocked ones oldest
 * first, within a bounded queue; idle agents rest in the lounge while a spot
 * is free; everyone else stays at their desk. Town walks its actors to these
 * places (town/townActors.ts); the World view draws them on islands. Each
 * view keeps its own geometry: this module decides only who goes where.
 */

import { TOWN_RECEPTION_MARKS, townReceptionMark } from "./receptionFilter";

/** Queue positions at one reception; further waiting agents stay seated. */
export const RECEPTION_QUEUE_SLOTS = 10;

/** Lounge spots per room of a building or island (3 × rooms). */
export const LOUNGE_SPOTS_PER_ROOM = 3;

/** Why an agent waiting by status stays at its desk instead. */
export type KeptAtDesk = {
  /** Its reception does not take its mark (the reception filter). */
  held: boolean;
  /** The user opened it: back at its desk until its status changes. */
  summoned: boolean;
};

/**
 * Whether an agent waits at its reception: blocked, asking or finished
 * unchecked, unless the reception filter keeps it at its desk or the user
 * summoned it there (an asking agent still goes: the question waits).
 */
export function waitsAtReception(
  status: string,
  asking: boolean,
  kept: KeptAtDesk,
): boolean {
  if (kept.held) return false;
  if (status !== "blocked" && status !== "done" && !asking) return false;
  return !(kept.summoned && !asking);
}

/** A reception's order: blocked, then asking, then finished. */
export function receptionRank(status: string, asking: boolean): number {
  const mark = townReceptionMark(status, asking);
  return mark
    ? TOWN_RECEPTION_MARKS.indexOf(mark)
    : TOWN_RECEPTION_MARKS.length;
}

export type ReceptionEntry = {
  key: string;
  rank: number;
  /** When it started waiting so: blocked ones by when they became blocked. */
  since: number;
};

/** The queue's order: by rank, then oldest first, then by key. */
export function compareReception(a: ReceptionEntry, b: ReceptionEntry) {
  return a.rank - b.rank || a.since - b.since || a.key.localeCompare(b.key);
}

/**
 * Whether an idle agent rests in the lounge: not out of fuel (it slumps at
 * its desk until its limit resets), not summoned, not asking, and not at a
 * pinned desk (a pinned desk keeps its agent seated).
 */
export function restsInLounge(
  status: string,
  outOfFuel: boolean,
  kept: { summoned: boolean; asking: boolean; pinnedDesk: boolean },
): boolean {
  return (
    status === "idle" &&
    !outOfFuel &&
    !kept.summoned &&
    !kept.asking &&
    !kept.pinnedDesk
  );
}

/**
 * When each agent started waiting, for the page: first seen blocked, or
 * first seen finished. Town's attention rail, Board and the World view read
 * the same record, so they agree on who waited longest. One feed over the
 * aggregate World keeps it (spatial/finished.ts `PageWaitingFeed`); views
 * only read it. Times are `clock.now()` milliseconds.
 */
export type WaitingSince = {
  blocked: Map<string, number>;
  done: Map<string, number>;
};

const PAGE_WAITING: WaitingSince = { blocked: new Map(), done: new Map() };

/** The page's one record of when agents started waiting. */
export function pageWaitingSince(): WaitingSince {
  return PAGE_WAITING;
}

/**
 * Notes when each listed agent started waiting in `since`: a key in `live`
 * that is not yet there starts now, and a key no longer in `live` is
 * forgotten. Returns `since`.
 */
export function keepSince(
  since: Map<string, number>,
  live: ReadonlySet<string>,
  now: number,
): Map<string, number> {
  for (const key of live) if (!since.has(key)) since.set(key, now);
  for (const key of [...since.keys()]) if (!live.has(key)) since.delete(key);
  return since;
}

/**
 * When agent `key` with `status` started waiting, by the page's record: a
 * blocked or finished agent not yet in it, or an asking one, waits from now.
 */
export function waitedSince(since: WaitingSince, key: string, status: string) {
  const record =
    status === "blocked"
      ? since.blocked
      : status === "done"
        ? since.done
        : undefined;
  return record?.get(key) ?? Infinity;
}

/** One agent as the island placement reads it. */
export type PlacedAgent = {
  key: string;
  /** The island (group) whose reception and lounge it uses. */
  island: string;
  status: string;
  asking: boolean;
  outOfFuel: boolean;
  pinnedDesk: boolean;
  /** Stale agents grey at their desk and take no part in places. */
  stale: boolean;
};

export type AgentPlace =
  | { kind: "desk"; cue: "waiting" | "idle" | null }
  | { kind: "queue"; slot: number }
  | { kind: "lounge"; spot: number };

export type IslandPlaces = {
  /** Every listed agent's place. */
  byAgent: ReadonlyMap<string, AgentPlace>;
  /** Waiting agents past the queue, per island: the reception's exact count. */
  overflow: ReadonlyMap<string, number>;
};

/**
 * Places every agent on its island (world-view design D3): queues in
 * reception order up to `RECEPTION_QUEUE_SLOTS`, the rest seated with the
 * waiting cue and counted; idle agents fill `loungeSpots(island)` spots in
 * the given order, the rest seated with the idle cue. Pure and deterministic
 * for the same agents, record and capacities.
 */
export function placeIslandAgents(
  agents: readonly PlacedAgent[],
  options: {
    held: ReadonlySet<string>;
    summoned?: ReadonlySet<string>;
    since: WaitingSince;
    loungeSpots: (island: string) => number;
  },
): IslandPlaces {
  const summoned = options.summoned ?? new Set<string>();
  const byAgent = new Map<string, AgentPlace>();
  const queues = new Map<string, ReceptionEntry[]>();
  const lounge = new Map<string, number>();
  for (const agent of agents) {
    const kept = {
      held: options.held.has(agent.key),
      summoned: summoned.has(agent.key),
    };
    if (agent.stale) {
      byAgent.set(agent.key, { kind: "desk", cue: null });
      continue;
    }
    if (waitsAtReception(agent.status, agent.asking, kept)) {
      const rank = receptionRank(agent.status, agent.asking);
      const since = waitedSince(options.since, agent.key, agent.status);
      const queue = queues.get(agent.island) ?? [];
      queue.push({ key: agent.key, rank, since });
      queues.set(agent.island, queue);
      continue;
    }
    if (
      restsInLounge(agent.status, agent.outOfFuel, {
        summoned: kept.summoned,
        asking: agent.asking,
        pinnedDesk: agent.pinnedDesk,
      })
    ) {
      const taken = lounge.get(agent.island) ?? 0;
      if (taken < options.loungeSpots(agent.island)) {
        lounge.set(agent.island, taken + 1);
        byAgent.set(agent.key, { kind: "lounge", spot: taken });
      } else byAgent.set(agent.key, { kind: "desk", cue: "idle" });
      continue;
    }
    byAgent.set(agent.key, { kind: "desk", cue: null });
  }
  const overflow = new Map<string, number>();
  for (const [island, queue] of queues) {
    queue.sort(compareReception);
    queue.forEach((entry, slot) =>
      byAgent.set(
        entry.key,
        slot < RECEPTION_QUEUE_SLOTS
          ? { kind: "queue", slot }
          : { kind: "desk", cue: "waiting" },
      ),
    );
    if (queue.length > RECEPTION_QUEUE_SLOTS)
      overflow.set(island, queue.length - RECEPTION_QUEUE_SLOTS);
  }
  return { byAgent, overflow };
}
