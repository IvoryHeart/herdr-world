/**
 * Town's reception as World published it (#1694): the blocked agents in
 * World's "needs you" order (shared/needsYou.ts), then the finished,
 * unreviewed agents in World's finished order (shared/worldFinished.ts),
 * each with when it started waiting or finished. Town, Board and every
 * browser rank reception by this one order and show the same finished
 * agents; none watches agents block or finish itself.
 */

import { useMemo } from "react";
import { withOfficeReadModel } from "../officeReadModel";
import { useWorldFinished } from "../useWorldFinished";
import { useWorldNeedsYou } from "../useWorldNeedsYou";
import type {
  HerdrOfficeProjection,
  OfficeAgent,
} from "../herdrOfficeProjection";
import type { WorldFinished } from "../worldFinished";
import { needsYouPaneKey, type WorldNeedsYou } from "../worldNeedsYou";
import type { WorldObject } from "../worldObject";

type Place = { kind: "blocked" | "done"; order: number; since?: number };

export type TownWaiting = {
  /** Whether World published its finished set; else Herdr's status stands. */
  finished: boolean;
  /** Each waiting or finished agent's place, by World leaf ID (agent key). */
  places: ReadonlyMap<string, Place>;
};

const NO_TOWN_WAITING: TownWaiting = {
  finished: false,
  places: new Map(),
};

/**
 * World's published order over these leaves.
 * @internal
 */
export function townWaiting(
  needsYou: WorldNeedsYou,
  finished: WorldFinished | undefined,
  world: Pick<WorldObject, "leaves">,
): TownWaiting {
  if (!needsYou.entries.length && !finished?.entries.length)
    return finished ? { ...NO_TOWN_WAITING, finished: true } : NO_TOWN_WAITING;
  const leafOf = new Map(
    world.leaves.map((leaf) => [
      needsYouPaneKey(leaf.connectionId, leaf.pane.pane_id),
      leaf.id,
    ]),
  );
  const places = new Map<string, Place>();
  const place = (
    kind: Place["kind"],
    pane: { connectionId: string; paneId: string },
    at: number | undefined,
  ) => {
    const id = leafOf.get(needsYouPaneKey(pane.connectionId, pane.paneId));
    if (id && !places.has(id))
      places.set(id, {
        kind,
        order: places.size,
        ...(at === undefined ? {} : { since: at }),
      });
  };
  for (const entry of needsYou.entries)
    if (entry.kind === "blocked") place("blocked", entry.pane, entry.at);
  for (const entry of finished?.entries ?? [])
    place("done", entry.pane, entry.at);
  return { finished: finished !== undefined, places };
}

/** The agent as Town presents it under World's reception. */
function presented(agent: OfficeAgent, waiting: TownWaiting) {
  const place = waiting.places.get(agent.key);
  const status = agent.semanticStatus;
  if (place?.kind === "blocked" && status === "blocked")
    return placed(agent, "blocked", place);
  if (place?.kind === "done" && (status === "idle" || status === "done"))
    return placed(agent, "done", place);
  // Reviewed work, or a finish World no longer publishes: the agent is quiet.
  if (status === "done" && waiting.finished) return withoutPlace(agent, "idle");
  return agent.receptionOrder === undefined && agent.waitingSince === undefined
    ? agent
    : withoutPlace(agent, status);
}

function placed(
  agent: OfficeAgent,
  status: "blocked" | "done",
  place: Place,
): OfficeAgent {
  if (
    agent.semanticStatus === status &&
    agent.receptionOrder === place.order &&
    agent.waitingSince === place.since
  )
    return agent;
  const next: OfficeAgent = {
    ...agent,
    semanticStatus: status,
    receptionOrder: place.order,
  };
  if (place.since === undefined) delete next.waitingSince;
  else next.waitingSince = place.since;
  return next;
}

function withoutPlace(
  agent: OfficeAgent,
  status: OfficeAgent["semanticStatus"],
): OfficeAgent {
  const next: OfficeAgent = { ...agent, semanticStatus: status };
  delete next.receptionOrder;
  delete next.waitingSince;
  return next;
}

/**
 * The projection as Town presents it: World's finished agents are done and
 * waiting at reception, a reviewed done agent is idle, and every waiting or
 * finished agent carries its place in World's order and when it began.
 */
export function withTownWaiting(
  office: HerdrOfficeProjection,
  waiting: TownWaiting,
): HerdrOfficeProjection {
  const swapped = new Map<OfficeAgent, OfficeAgent>();
  const all = [
    ...office.roster.map(({ agent }) => agent),
    ...office.rooms.flatMap((room) => room.roomAgents),
    ...office.receptions.flatMap((reception) => reception.waitingAgents),
    ...office.barAgents,
  ];
  for (const agent of all) {
    if (swapped.has(agent)) continue;
    const next = presented(agent, waiting);
    if (next !== agent) swapped.set(agent, next);
  }
  if (!swapped.size) return office;
  const changes = (agent: OfficeAgent) => swapped.has(agent);
  const present = (agent: OfficeAgent) => swapped.get(agent) ?? agent;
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

/** World's reception order over `world`, as Town and Board read it. */
export function useTownWaiting(
  world: Pick<WorldObject, "leaves">,
): TownWaiting {
  const needsYou = useWorldNeedsYou();
  const finished = useWorldFinished();
  return useMemo(
    () => townWaiting(needsYou, finished, world),
    [needsYou, finished, world],
  );
}
