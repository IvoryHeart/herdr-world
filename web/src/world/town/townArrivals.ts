/**
 * A new agent's arrival in Town. When World confirms a start this page asked
 * for (agentStarts.ts), the agent steps out at the town center, at the door
 * of the place it was started in (a place open in Town, spatial/inPlace.ts), or
 * at the bus stop nearest its room when it was launched anywhere else, walks the streets
 * and side roads to its building's front door, goes in and sits at its desk
 * whatever its status (as a summoned agent does, townActors.ts) and a short
 * welcome plays over it there; afterwards its status moves it as usual. Nothing plays for agents Town already had, for a failed or
 * uncertain start, or after a reload. Several starts at once arrive one after
 * another. With reduced motion there is no walk: the agent is at its desk
 * with a still highlight that fades.
 *
 * Pure: who arrives when, and the way they walk. TownArrivalLayer draws the
 * walk outdoors and the welcome; the actors keep the agent out of its
 * building until it reaches the front door (`arriving`), then at its desk
 * until the welcome is over (`welcoming`).
 */

import type { TownArrivalFrom } from "../spatial/arrivals";
import { ROAD_GAP } from "./townLots";
import { TOWN_TILE as T, type TownLayout, type TownPoint } from "./townLayout";
import { townNearestStop, type TownBusRoute } from "./townBus";
import { TOWN_WALK_SPEED } from "./townActors";
import type { TownDirection } from "./townSprites";
import { townBuildingOf } from "../spatial/hostGroups";

/** The walk outdoors takes at most this long: a far door is hurried to. */
export const TOWN_ARRIVAL_WALK_MS = 3000;

/** A street is five tiles: pavement, three lanes, pavement. */
const STREET = 5;

/** A tile's walking point, in world pixels (as the actors stand on it). */
const at = (tx: number, ty: number): TownPoint => ({
  x: tx * T + 8,
  y: ty * T + 13,
});

/**
 * The way from where an agent steps out to its building's front door, in
 * straight stretches along pavements: from the center's steps down its square
 * to its street, or from a place's door (`door`) to the nearest pavement,
 * then by the side roads street by street to the street its front door opens
 * onto, along it and up the path to the door. From a stop it walks along the
 * pavement and up to the door. Null when Town has no such building, street
 * or road.
 */
export function townArrivalPath(
  layout: TownLayout,
  route: TownBusRoute,
  agent: { hostKey: string; buildingKey?: string; roomKey: string },
  from: TownArrivalFrom,
  door?: TownPoint,
): TownPoint[] | null {
  const hostKey = townBuildingOf(agent);
  const building = layout.buildings.find((b) => b.hostKey === hostKey);
  if (!building) return null;
  const home = at(building.entryX, building.y + 1);
  const roads = [...new Set(layout.roads)].sort((a, b) => a - b);
  // The street its front door opens onto: the last one above it.
  const front = roads.reduce(
    (found, road, index) => (road + STREET <= building.y ? index : found),
    -1,
  );
  if (front < 0) return null;
  const points: TownPoint[] = [];
  if (from === "stop") {
    const stop = townNearestStop(route, layout, building, agent.roomKey);
    if (!stop) return null;
    points.push(stop.wait, { x: home.x, y: stop.wait.y });
  } else {
    let street: number;
    let x: number;
    if (from === "door") {
      if (!door || !roads.length) return null;
      // Out of the door to the nearest pavement: a street's top or bottom row.
      const row = Math.floor(door.y / T);
      const pavement = (road: number) =>
        Math.abs(road - row) <= Math.abs(road + STREET - 1 - row)
          ? road
          : road + STREET - 1;
      street = roads.reduce(
        (best, road, index) =>
          Math.abs(pavement(road) - row) <
          Math.abs(pavement(roads[best]!) - row)
            ? index
            : best,
        0,
      );
      x = Math.floor(door.x / T);
      const onto = pavement(roads[street]!);
      points.push(door, { x: door.x, y: at(x, onto).y }, at(x, onto));
    } else {
      const center = layout.center;
      const mid = center.x + Math.floor(center.w / 2);
      street = roads.indexOf(center.street);
      if (street < 0) return null;
      x = mid;
      points.push(at(mid, center.y + center.h - 1), at(mid, roads[street]!));
    }
    const nearest = (roadsBetween: TownLayout["verticalRoads"]) =>
      roadsBetween.reduce<TownLayout["verticalRoads"][number] | null>(
        (best, road) =>
          !best ||
          Math.abs(road.x - x) + Math.abs(road.x - building.entryX) <
            Math.abs(best.x - x) + Math.abs(best.x - building.entryX)
            ? road
            : best,
        null,
      );
    while (street !== front) {
      const down = front > street;
      const top = roads[down ? street : street - 1]!;
      const bottom = roads[down ? street + 1 : street]!;
      const side = nearest(
        layout.verticalRoads.filter(
          (road) =>
            !road.edge && road.y0 === top + ROAD_GAP && road.y1 === bottom,
        ),
      );
      if (!side) return null;
      // Cross to the pavement on the way, along it to the side road, then
      // down (or up) the side road's pavement to the next street.
      const here = roads[street]! + (down ? STREET - 1 : 0);
      points.push(
        at(x, here),
        at(side.x, here),
        at(side.x, down ? bottom : top + STREET - 1),
      );
      x = side.x;
      street += down ? 1 : -1;
    }
    const pavement = roads[front]! + STREET - 1;
    points.push(at(x, pavement), { x: home.x, y: at(0, pavement).y });
  }
  points.push(home);
  return points.filter(
    (point, index) =>
      index === 0 ||
      point.x !== points[index - 1]!.x ||
      point.y !== points[index - 1]!.y,
  );
}

/** A path's length in world pixels. */
export function townPathLength(points: readonly TownPoint[]) {
  let length = 0;
  for (let index = 1; index < points.length; index += 1)
    length +=
      Math.abs(points[index]!.x - points[index - 1]!.x) +
      Math.abs(points[index]!.y - points[index - 1]!.y);
  return length;
}

/** How long an arrival walks `points`: walking pace, hurried past the cap. */
export function townArrivalWalkMs(points: readonly TownPoint[]) {
  return Math.min(
    TOWN_ARRIVAL_WALK_MS,
    (townPathLength(points) / TOWN_WALK_SPEED) * 1000,
  );
}

/**
 * Where an arriving agent is `walked` pixels along its path, with the
 * walking frames the actors use (a step every 6 px). At the end it stands
 * facing the door.
 */
export function townPathPose(
  points: readonly TownPoint[],
  walked: number,
): {
  x: number;
  y: number;
  dir: TownDirection;
  frame: number;
  walking: boolean;
} {
  let left = Math.max(0, walked);
  const frame = Math.floor(left / 6) % 4;
  for (let index = 1; index < points.length; index += 1) {
    const a = points[index - 1]!;
    const b = points[index]!;
    const step = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
    if (left < step) {
      const k = left / step;
      const dir: TownDirection =
        b.x !== a.x
          ? b.x > a.x
            ? "right"
            : "left"
          : b.y > a.y
            ? "down"
            : "up";
      return {
        x: a.x + (b.x - a.x) * k,
        y: a.y + (b.y - a.y) * k,
        dir,
        frame,
        walking: true,
      };
    }
    left -= step;
  }
  const end = points[points.length - 1] ?? { x: 0, y: 0 };
  return { x: end.x, y: end.y, dir: "up", frame: 0, walking: false };
}
