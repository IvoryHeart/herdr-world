/**
 * Town's streets and side roads as the bus's road graph
 * (spatial/busDrive.ts times the drive over it).
 */

import { TOWN_TILE as T, type TownLayout, type TownPoint } from "./townLayout";
import { keyOf, type TownRoadGraph } from "../spatial/busDrive";

/** A street is five tiles: pavement, three lanes, pavement. */
const STREET = 5;

/** The middle of a street's lanes, in world pixels. */
export const townLaneY = (road: number) => (road + STREET / 2) * T;

/** The middle of a side road's lanes, in world pixels. */
const sideLaneX = (x: number) => (x + STREET / 2) * T;

export function townRoadGraph(
  layout: Pick<TownLayout, "roads" | "verticalRoads">,
  extra: readonly TownPoint[],
): TownRoadGraph {
  const nodes: TownPoint[] = [];
  const index = new Map<string, number>();
  const node = (point: TownPoint) => {
    const key = keyOf(point);
    let at = index.get(key);
    if (at === undefined) {
      at = nodes.length;
      nodes.push(point);
      index.set(key, at);
    }
    return at;
  };
  const next: number[][] = [];
  const link = (a: number, b: number) => {
    if (a === b) return;
    for (const [from, to] of [
      [a, b],
      [b, a],
    ] as const) {
      const out = (next[from] ??= []);
      if (!out.includes(to)) out.push(to);
    }
  };
  const roads = new Set(layout.roads);
  const onStreet = new Map<number, Set<number>>();
  const mark = (road: number, x: number) => {
    const xs = onStreet.get(road) ?? new Set<number>();
    xs.add(x);
    onStreet.set(road, xs);
  };
  for (const side of layout.verticalRoads) {
    const above = side.y0 - STREET;
    const below = side.y1;
    if (!roads.has(above) || !roads.has(below)) continue;
    const x = sideLaneX(side.x);
    mark(above, x);
    mark(below, x);
    link(node({ x, y: townLaneY(above) }), node({ x, y: townLaneY(below) }));
  }
  for (const point of extra) {
    const road = [...roads].find((r) => townLaneY(r) === point.y);
    if (road !== undefined) mark(road, point.x);
  }
  for (const [road, xs] of onStreet) {
    const sorted = [...xs].sort((a, b) => a - b);
    const y = townLaneY(road);
    for (let i = 1; i < sorted.length; i += 1)
      link(node({ x: sorted[i - 1]!, y }), node({ x: sorted[i]!, y }));
  }
  for (let i = 0; i < nodes.length; i += 1) next[i] ??= [];
  return { nodes, next };
}
