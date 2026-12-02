/**
 * Herdr reports an agent that finished its turn as idle once it is seen, so
 * Town notices the finish itself: an agent that goes from working (or
 * waiting) to idle while Town is open has finished, and stays finished until
 * the user checks it. Town presents it as done, so it waits at reception with
 * its work on the desk, and a checked one goes for a break.
 *
 * Board and the World view show the same finishes (#787), so there is one
 * observation for the page, made over the aggregate World (every host, before
 * the Hosts filter): whichever view is open hands it the aggregate, and the
 * views only read the result. Switching views or filters keeps what was seen.
 */

import { useEffect, useSyncExternalStore } from "react";
import { clock } from "../../clock";
import { withOfficeReadModel } from "../officeReadModel";
import type {
  HerdrOfficeProjection,
  OfficeAgent,
} from "../herdrOfficeProjection";
import type { WorldObject } from "../worldObject";
import { keepSince, pageWaitingSince, type WaitingSince } from "./agentPlaces";

const BUSY = new Set(["working", "blocked"]);

/**
 * One observation, in a single pass over the roster: agents that went from
 * busy to idle have finished; agents that are busy again, or gone, are no
 * longer finished. The observation is every agent the World has, so an agent
 * missing from it is gone.
 */
export function nextTownFinished<
  T extends Pick<OfficeAgent, "key" | "semanticStatus">,
>(
  before: ReadonlyMap<string, string>,
  agents: Iterable<T>,
  current: ReadonlySet<string>,
) {
  const statuses = new Map<string, string>();
  const started: string[] = [];
  let next: Set<string> | null = null;
  const change = () => (next ??= new Set(current));
  for (const agent of agents) {
    const status = agent.semanticStatus;
    statuses.set(agent.key, status);
    const was = before.get(agent.key);
    const busy = BUSY.has(status);
    if (was !== undefined && BUSY.has(was) && status === "idle") {
      started.push(agent.key);
      if (!current.has(agent.key)) change().add(agent.key);
    } else if (busy && current.has(agent.key)) change().delete(agent.key);
  }
  for (const key of current) if (!statuses.has(key)) change().delete(key);
  return { statuses, started, finished: next ?? current };
}

/** An agent as the page's observation reads it. */
type Observed = Pick<OfficeAgent, "key" | "semanticStatus" | "stale">;

/** The aggregate World's agents, keyed as the office keys them (leaf ID). */
function observedAgents(aggregate: WorldObject): Observed[] {
  const agents: Observed[] = [];
  for (const leaf of aggregate.leaves)
    if (leaf.kind === "agent")
      agents.push({
        key: leaf.id,
        semanticStatus: leaf.status,
        stale: leaf.stale,
      });
  return agents;
}

/**
 * The page's one finish observation. Views read it through `useTownFinished`.
 */
export class TownFinishedTracker {
  private previous: ReadonlyMap<string, string> = new Map();
  private finished: ReadonlySet<string> = new Set();
  private readonly listeners = new Set<() => void>();

  readonly get = () => this.finished;

  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /** One observation of every agent the World has. */
  observe(agents: Iterable<Pick<OfficeAgent, "key" | "semanticStatus">>) {
    const step = nextTownFinished(this.previous, agents, this.finished);
    this.previous = step.statuses;
    if (step.finished === this.finished) return;
    this.finished = step.finished;
    for (const listener of this.listeners) listener();
  }
}

const sharedTracker = new TownFinishedTracker();

/**
 * The page's records, fed once per aggregate World: finishes, and when each
 * agent started waiting (first seen blocked, or first seen finished).
 * Agents stay in both records while the World has them, whatever the Hosts
 * filter or the open view shows, and leave when the World no longer has
 * them. Feeding the same aggregate again changes nothing, so every open
 * view may hand it over.
 */
export class PageWaitingFeed {
  private last: WorldObject | null = null;

  constructor(
    readonly tracker: TownFinishedTracker = sharedTracker,
    readonly since: WaitingSince = pageWaitingSince(),
  ) {}

  feed(aggregate: WorldObject, now: number = clock.now()) {
    if (aggregate === this.last) return;
    this.last = aggregate;
    const agents = observedAgents(aggregate);
    this.tracker.observe(agents);
    const finished = this.tracker.get();
    const blocked = new Set<string>();
    const done = new Set<string>();
    for (const agent of agents) {
      if (agent.stale) continue;
      if (agent.semanticStatus === "blocked") blocked.add(agent.key);
      else if (finished.has(agent.key)) done.add(agent.key);
    }
    keepSince(this.since.blocked, blocked, now);
    keepSince(this.since.done, done, now);
  }
}

const sharedFeed = new PageWaitingFeed();

/**
 * Agents that finished while World was open and are not yet checked, as one
 * record for every view. `aggregate` is the unfiltered World the page
 * observes; the hook hands it to the page's feed.
 */
export function useTownFinished(
  aggregate: WorldObject,
  feed: PageWaitingFeed = sharedFeed,
) {
  const finished = useSyncExternalStore(
    feed.tracker.subscribe,
    feed.tracker.get,
    feed.tracker.get,
  );
  useEffect(() => feed.feed(aggregate), [feed, aggregate]);
  return { finished };
}

/**
 * The projection as Town presents it: agents that finished unchecked are
 * done, and agents the user has checked are idle. Checks come from the World
 * service, so a check made in another browser applies here too; finishes are
 * kept, so a check the service forgets (a restart) leaves the finish unchecked
 * again.
 */
export function withTownFinished(
  office: HerdrOfficeProjection,
  finished: ReadonlySet<string>,
  checked: ReadonlySet<string>,
): HerdrOfficeProjection {
  const changes = (agent: OfficeAgent) =>
    (agent.semanticStatus === "idle" &&
      finished.has(agent.key) &&
      !checked.has(agent.key)) ||
    (agent.semanticStatus === "done" && checked.has(agent.key));
  if (!office.roster.some(({ agent }) => changes(agent))) return office;
  const swapped = new Map<OfficeAgent, OfficeAgent>();
  const present = (agent: OfficeAgent) => {
    if (!changes(agent)) return agent;
    let next = swapped.get(agent);
    if (!next) {
      next = {
        ...agent,
        semanticStatus: agent.semanticStatus === "idle" ? "done" : "idle",
      };
      swapped.set(agent, next);
    }
    return next;
  };
  // Only containers holding a changed agent are copied.
  const list = (agents: OfficeAgent[]) =>
    agents.some(changes) ? agents.map(present) : agents;
  const result = {
    ...office,
    rooms: office.rooms.map((room) => {
      const roomAgents = list(room.roomAgents);
      return roomAgents === room.roomAgents ? room : { ...room, roomAgents };
    }),
    receptions: office.receptions.map((reception) => {
      const waitingAgents = list(reception.waitingAgents);
      return waitingAgents === reception.waitingAgents
        ? reception
        : { ...reception, waitingAgents };
    }),
    barAgents: list(office.barAgents),
    roster: office.roster.map((entry) =>
      changes(entry.agent) ? { ...entry, agent: present(entry.agent) } : entry,
    ),
  };
  return withOfficeReadModel(office, result, swapped);
}
