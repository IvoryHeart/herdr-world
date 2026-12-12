import { useLayoutEffect, useMemo, useState } from "react";
import { clock } from "../../clock";
import { useAgentStarts } from "../agentStarts";
import type { HerdrOfficeProjection } from "../herdrOfficeProjection";
import type { ArchipelagoLayout, IslandBridge } from "../spatial/islands";
import { TownArrivals, townAgentsByTerminal } from "../spatial/arrivals";
import { islesStill } from "./islesCalm";
import { ISLES_GROUND } from "./islesPlaces";
import {
  islesArrivalDoors,
  islesWalkGraph,
  islesWalkLength,
  islesWalkPath,
  type IslesWalk,
  type IslesWalkPoint,
} from "./islesWalk";

/*
 * A new agent's arrival in the World view (owner try 5, item 7): Town's
 * own arrivals (spatial/arrivals.ts: who arrives, once, one after
 * another, never after a reload, none with reduced motion), walked from
 * the University's door to its office's along the roads (islesWalk.ts).
 * A start played in Town is not played here again, nor one played here
 * in Town.
 */

/** Walking pace, in metres a second, and the longest walk: a far office is hurried to. */
const WALK_SPEED = 3;
const WALK_MAX_MS = 9000;
/** A bridge's deck top, below the island's ground (islesPlaces.ts DECK_TOP). */
const DECK_TOP = 0.68;

/** The walk from the University to `room`, each point on its island's ground or a bridge's deck; null with no way. */
function walkTo(
  layout: ArchipelagoLayout,
  graph: () => ReturnType<typeof islesWalkGraph>,
  room: string,
) {
  const doors = islesArrivalDoors(layout, room);
  const path = doors && islesWalkPath(graph(), doors.from, doors.to);
  if (!path) return null;
  const onLand = (p: IslesWalkPoint) =>
    layout.islands.some(
      (island) => Math.hypot(p.x - island.x, p.z - island.z) < island.radius,
    );
  return path.map((p) => ({ ...p, y: onLand(p) ? ISLES_GROUND : DECK_TOP }));
}

/** The walks the World view plays now; the same array while they are unchanged. */
export function useIslesArrivals(
  office: HerdrOfficeProjection,
  layout: ArchipelagoLayout,
  bridges: readonly IslandBridge[],
): readonly IslesWalk[] {
  const starts = useAgentStarts();
  const [planner] = useState(() => new TownArrivals());
  const [version, setVersion] = useState(0);
  // The roads' graph, made the first time an agent walks them.
  const graph = useMemo(() => {
    let made: ReturnType<typeof islesWalkGraph> | null = null;
    return () => (made ??= islesWalkGraph(layout, bridges));
  }, [layout, bridges]);
  const agents = useMemo(
    () => new Map(office.roster.map(({ agent }) => [agent.key, agent])),
    [office],
  );
  useLayoutEffect(() => {
    const now = clock.monotonic();
    const changed = planner.update(
      starts,
      townAgentsByTerminal({ agents }),
      (key) => {
        const room = agents.get(key)?.roomKey;
        const path = room ? walkTo(layout, graph, room) : null;
        if (!path) return null;
        return Math.min(
          WALK_MAX_MS,
          (islesWalkLength(path) / WALK_SPEED) * 1000,
        );
      },
      now,
      islesStill(),
    );
    if (changed) setVersion((n) => n + 1);
    // Wake when one reaches its door.
    const next = planner.nextChange(now);
    if (next === null) return;
    const timer = clock.setTimeout(
      () => setVersion((n) => n + 1),
      next - now + 20,
    );
    return () => clock.clearTimeout(timer);
  }, [planner, starts, agents, layout, graph, version]);
  const arrivals = planner.arrivals;
  return useMemo(() => {
    void version;
    return arrivals.flatMap((arrival) => {
      const room = agents.get(arrival.agentKey)?.roomKey;
      const path =
        !arrival.still && arrival.end > arrival.begin && room
          ? walkTo(layout, graph, room)
          : null;
      return path
        ? [
            {
              key: arrival.agentKey,
              path,
              begin: arrival.begin,
              end: arrival.end,
            },
          ]
        : [];
    });
  }, [arrivals, agents, layout, graph, version]);
}
