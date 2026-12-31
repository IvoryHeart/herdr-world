import { shownFloor } from "../spatial/play/shownAt";
import type { IslesShape, IslesTarget } from "./islesTargets";

/** A name plate's height, in CSS pixels. */
const NAME_HEIGHT = 22;

/** The desk of the next row, towards the street, behind each one's chair in its room. */
export function islesRowsBelow(targets: readonly IslesTarget[]) {
  const rooms = new Map<
    string,
    { key: string; z: number; back: IslesShape }[]
  >();
  for (const { key, kind, lean, plot, shape } of targets) {
    if (!plot || !shape?.at || (kind !== "desk" && !lean)) continue;
    const room = rooms.get(plot) ?? [];
    room.push({ key, z: shape.at.z, back: shape });
    rooms.set(plot, room);
  }
  const below = new Map<string, IslesShape>();
  for (const room of rooms.values()) {
    room.sort((a, b) => a.z - b.z);
    for (const { key, z } of room) {
      // One row's chairs stand in one line.
      const next = room.find((other) => other.z > z + 0.2);
      if (next) below.set(key, next.back);
    }
  }
  return below;
}

type Project = (x: number, y: number, z: number) => { y: number };

/** How much smaller a desk is drawn: as large as it is once its office is open. */
const drawnSize = (
  target: Pick<IslesTarget, "x" | "z">,
  shape: IslesShape | undefined,
) => (shownFloor(target) ? 1 : (shape?.size ?? 1));

/**
 * How far down the screen a desk's or its agent's name may reach: to the
 * screens of the row `below`, in a shut office close behind the chair.
 */
export function islesNameLimit(
  target: Pick<IslesTarget, "x" | "z">,
  below: IslesShape | undefined,
  project: Project,
) {
  if (!below?.at) return Number.POSITIVE_INFINITY;
  const back = below.at.z - (below.at.z - below.z0) * drawnSize(target, below);
  const foot = project(target.x, 0, back).y;
  // Turned about, the next row is up the screen, out of the name's way.
  if (foot <= project(target.x, 0, target.z).y) return Number.POSITIVE_INFINITY;
  // As its foot or its top stands higher on the screen.
  return Math.min(foot, project(target.x, below.y1, back).y);
}

/**
 * Seen from straight above, how far down the screen a desk's or its agent's
 * name ends: whole under the chair, as over the head it would hide the agent
 * and its screen, but never on the screens of the row `below`. In a shut
 * office of many rows desks are smaller and stand closer.
 */
export function islesNameEnd(
  target: Pick<IslesTarget, "kind" | "x" | "z" | "shape">,
  below: IslesShape | undefined,
  project: Project,
) {
  const chair =
    (target.kind === "desk" ? 0.65 : 0.3) * drawnSize(target, target.shape);
  return Math.min(
    project(target.x, 0, target.z + chair).y + NAME_HEIGHT,
    islesNameLimit(target, below, project),
  );
}

/**
 * With the roofs off or from straight above, whether a desk's bubble says its
 * work: on an open floor all do. In a shut office a bubble would lie on the
 * next row's screens, and each screen says its own work, so only a desk that
 * is `meant` (pointed at, reached or selected) has one.
 */
export const islesSaysWork = (
  target: Pick<IslesTarget, "key" | "x" | "z">,
  meant: readonly (string | null)[],
) => meant.includes(target.key) || shownFloor(target) !== null;
