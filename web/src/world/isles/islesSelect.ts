import type { Box3, Ray } from "three";
import type { OfficeAgent } from "../officeProjectionTypes";
import type { IslesGrab } from "./islesGesture";
import { islesBuildingOf, islesShapePick } from "./islesSight";
import type { IslesTarget } from "./islesTargets";

/**
 * Which agents the hands reach in the World view: the figure under a press,
 * with how tall it is drawn; those a box is drawn round; and those of one
 * kind. Only agents that are on screen and in sight: never one inside a
 * closed house, on an island the Hosts filter hides, or a robot. Pure, over
 * the stage's own projection and rays.
 */
export type IslesSightline = {
  project(
    x: number,
    y: number,
    z: number,
  ): { x: number; y: number; front: boolean };
  rayAt(x: number, y: number): Ray;
  /** The buildings' boxes, those drawn see-through, and whether houses stand open. */
  buildings: ReadonlyMap<string, Box3>;
  ghosts: ReadonlySet<string>;
  open: boolean;
  /** Every building's roof is off. */
  roofless?: boolean;
};

type Point = { x: number; y: number };

/** A figure's middle and height on screen; null behind the camera. */
function drawn(target: IslesTarget, sight: IslesSightline) {
  const shape = target.shape;
  if (!shape) return null;
  // As it is drawn in a room that stands open: by its own spot.
  const { x, z } = shape.at ?? {
    x: (shape.x0 + shape.x1) / 2,
    z: (shape.z0 + shape.z1) / 2,
  };
  const head = sight.project(x, shape.y1, z);
  const foot = sight.project(x, shape.y0, z);
  if (!head.front || !foot.front) return null;
  return {
    x: (head.x + foot.x) / 2,
    y: (head.y + foot.y) / 2,
    height: Math.hypot(head.x - foot.x, head.y - foot.y),
  };
}

/** What a press on `target` could carry: an agent's figure or a desk, or nothing. */
export function islesGrabOf(
  target: IslesTarget | null,
  sight: IslesSightline,
  selected: ReadonlySet<string>,
): IslesGrab | null {
  if (target?.kind !== "agent" && target?.kind !== "desk") return null;
  const at = drawn(target, sight);
  return at
    ? {
        key: target.key,
        height: at.height,
        selected: target.agent !== undefined && selected.has(target.agent),
      }
    : null;
}

/** Whom choosing `target` means: the figure, or the one agent whose desk it is, wherever it strolls. */
export function islesAgentMeant(
  target: IslesTarget | null,
  agents: ReadonlyMap<string, Pick<OfficeAgent, "deskKey">>,
): string | null {
  if (target?.kind !== "desk") return target?.agent ?? null;
  const own = [...agents].filter(([, agent]) => agent.deskKey === target.item);
  return own.length === 1 ? own[0]![0] : null;
}

/** The agents in sight whose figure's middle lies in the box from `a` to `b`. */
export function islesBoxed(
  targets: readonly IslesTarget[],
  a: Point,
  b: Point,
  sight: IslesSightline,
): string[] {
  const walls = targets.filter((target) => islesBuildingOf(target) !== null);
  const keys = new Set<string>();
  for (const target of targets) {
    if (target.kind !== "agent" || !target.agent) continue;
    const at = drawn(target, sight);
    if (
      !at ||
      at.x < Math.min(a.x, b.x) ||
      at.x > Math.max(a.x, b.x) ||
      at.y < Math.min(a.y, b.y) ||
      at.y > Math.max(a.y, b.y)
    )
      continue;
    // Behind a wall it is not seen, so it is not meant.
    const seen = islesShapePick(
      [...walls, target],
      sight.buildings,
      sight.rayAt(at.x, at.y),
      sight,
    );
    if (seen === target) keys.add(target.agent);
  }
  return [...keys];
}

/** Every agent of `key`'s harness on its island, itself first. */
export function islesSameKind(
  key: string,
  targets: readonly IslesTarget[],
  agents: ReadonlyMap<string, Pick<OfficeAgent, "harness">>,
): string[] {
  const own = targets.find((target) => target.agent === key);
  const harness = agents.get(key)?.harness;
  if (!own || !harness) return own ? [key] : [];
  const same = targets.flatMap((target) =>
    target.kind === "agent" &&
    target.agent &&
    target.island === own.island &&
    agents.get(target.agent)?.harness === harness
      ? [target.agent]
      : [],
  );
  return [...new Set([key, ...same])];
}
