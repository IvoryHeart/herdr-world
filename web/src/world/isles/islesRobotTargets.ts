/**
 * What the World view lets you reach of its robots (islesTargets.ts has the
 * rest): the checker beside each truck, named with its pull request and
 * World's check result, and each tick, named with its state.
 */

import type { IslesShape, IslesTarget } from "./islesTargets";
import type { IslesChecker, IslesTick } from "./useIslesRobots";
import {
  CHECKER_BESIDE,
  type IslesRobotSize,
  ISLES_ROBOT_SIZES,
} from "./islesRobots";
import { ISLES_YARD_TOP, islesTruckWords } from "./islesYard";

/** Last to keep its label when labels collide, with a bin rider's. */
const PRIORITY = 6;

const shapeAt = (
  at: { x: number; y: number; z: number },
  { half, height }: IslesRobotSize,
): IslesShape => ({
  x0: at.x - half,
  y0: at.y,
  z0: at.z - half,
  x1: at.x + half,
  y1: at.y + height,
  z1: at.z + half,
});

export function islesRobotTargets(
  home: string,
  checkers: readonly IslesChecker[],
  ticks: readonly IslesTick[],
  /** The place open in place (its key), or null. */
  open: string | null,
): IslesTarget[] {
  const size = ISLES_ROBOT_SIZES;
  return [
    // The open Warehouse stands where its yard was: its trucks and their
    // checkers are not drawn, so there is nothing of them to press.
    ...(open === "warehouse" ? [] : checkers).map(
      ({ truck, item, words }): IslesTarget => {
        const at = {
          x: truck.x + CHECKER_BESIDE.x,
          y: ISLES_YARD_TOP,
          z: truck.z + CHECKER_BESIDE.z,
        };
        return {
          key: `robot:checker:${item}`,
          kind: "robot",
          island: home,
          name: `${islesTruckWords(truck).name} checker: ${words}`,
          text: words,
          x: at.x,
          y: at.y + size.checker.height,
          z: at.z,
          radius: 0.8,
          priority: PRIORITY,
          detail: islesTruckWords(truck).name,
          item,
          shape: shapeAt(at, size.checker),
        };
      },
    ),
    ...ticks.map(
      ({ machine, island, at, out, words, alert }): IslesTarget => ({
        key: `robot:tick:${machine.id}`,
        kind: "robot",
        island,
        name: `${machine.name}, robot: ${words}`,
        text: alert ? `${machine.name} · ${alert}` : machine.name,
        x: at.x,
        y: at.y + size.tick.height,
        z: at.z,
        radius: 1.2,
        priority: PRIORITY,
        plot: machine.room,
        detail: words,
        item: machine.id,
        ...(out ? {} : { shape: shapeAt(at, size.tick) }),
      }),
    ),
  ];
}
