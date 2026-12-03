/**
 * Which of the World view's DOM labels show (world-view design D2): those
 * in front of the camera and on screen, at the zoom where their kind
 * reads, in priority order, never overlapping one already shown, and at
 * most ISLES_LABEL_CAP. Pure: the view runs it when the camera or the facts
 * change, never every frame.
 */

import type { IslesTarget, IslesTargetKind } from "./islesTargets";

/**
 * The most labels on screen at once (the scale lane checks it).
 * @internal exported for its test
 */
export const ISLES_LABEL_CAP = 120;

/**
 * The camera distance past which a kind's label no longer reads; island
 * names and agents' pins read from anywhere.
 */
const READS_TO: Record<IslesTargetKind, number> = {
  island: Number.POSITIVE_INFINITY,
  agent: Number.POSITIVE_INFINITY,
  gate: 160,
  reception: 160,
  place: 220,
  house: 120,
  pier: 160,
  truck: 60,
  rider: 60,
};

/** A label's size on screen, in CSS pixels, from its text. */
function islesLabelSize(target: Pick<IslesTarget, "kind" | "text">) {
  if (target.kind === "agent") return { width: 26, height: 26 };
  return {
    width: Math.min(220, 18 + target.text.length * 7),
    height: 22,
  };
}

export type IslesLabelSpot = {
  key: string;
  /** Its anchor on screen, in CSS pixels from the stage's top left. */
  x: number;
  y: number;
  /** In front of the camera. */
  front: boolean;
};

/**
 * The labels to show, by key. `focused` (the target the keyboard is on)
 * always shows and is placed first; agents without a pin never show.
 */
export function islesVisibleLabels(
  targets: readonly IslesTarget[],
  spots: ReadonlyMap<string, IslesLabelSpot>,
  view: { width: number; height: number; distance: number },
  focused: string | null = null,
  cap = ISLES_LABEL_CAP,
): Set<string> {
  const shown = new Set<string>();
  const taken: { x0: number; y0: number; x1: number; y1: number }[] = [];
  const candidates = targets
    .filter(
      (target) =>
        target.key === focused ||
        (Number.isFinite(target.priority) &&
          view.distance <= READS_TO[target.kind]),
    )
    .map((target, order) => ({ target, order }))
    .sort(
      (a, b) =>
        Number(b.target.key === focused) - Number(a.target.key === focused) ||
        a.target.priority - b.target.priority ||
        a.order - b.order,
    );
  for (const { target } of candidates) {
    if (shown.size >= cap) break;
    const spot = spots.get(target.key);
    if (!spot?.front) continue;
    const { width, height } = islesLabelSize(target);
    // Labels stand above their anchor, centred on it.
    const box = {
      x0: spot.x - width / 2,
      y0: spot.y - height,
      x1: spot.x + width / 2,
      y1: spot.y,
    };
    if (box.x1 < 0 || box.y1 < 0 || box.x0 > view.width || box.y0 > view.height)
      continue;
    if (
      target.key !== focused &&
      taken.some(
        (other) =>
          box.x0 < other.x1 &&
          other.x0 < box.x1 &&
          box.y0 < other.y1 &&
          other.y0 < box.y1,
      )
    )
      continue;
    taken.push(box);
    shown.add(target.key);
  }
  return shown;
}
