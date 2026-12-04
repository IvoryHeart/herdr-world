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
 * names and agents' pins read from anywhere. Places read at any island's
 * framing but not from the overview, where, as in the prototype, each
 * island's name speaks for it.
 */
const READS_TO: Record<IslesTargetKind, number> = {
  island: Number.POSITIVE_INFINITY,
  agent: Number.POSITIVE_INFINITY,
  gate: 160,
  reception: 160,
  place: 150,
  house: 120,
  pier: 160,
  truck: 60,
  rider: 60,
};

/**
 * A label's size on screen, in CSS pixels, from its text; one with its sign
 * may be wider (isles.css).
 */
function islesLabelSize(kind: IslesTargetKind, text: string, signed = false) {
  if (kind === "agent") return { width: 26, height: 26 };
  return {
    width: Math.min(signed ? 280 : 220, 18 + text.length * 7),
    height: 22,
  };
}

/** How a shown label fits: moved aside, up or down, with its sign or without. */
export type IslesLabelFit = { dx: number; dy: number; signed: boolean };

/**
 * Where a place's or island's label may move to clear another, in CSS
 * pixels: one label up or down, or aside (`dx` in half label widths).
 * Never further: a label that would stand away from its anchor hides.
 */
const PLACE_NUDGES: readonly [number, number][] = [
  [0, -26],
  [0, 26],
  [-1, 0],
  [1, 0],
];

/**
 * The ways a label may stand, tried in order: with its sign, then without,
 * then (a place, always named at island distance, or an island, named from
 * anywhere) nudged one label up, down or aside.
 */
function fitsOf(target: IslesTarget): IslesLabelFit[] {
  const fits: IslesLabelFit[] = [];
  if (target.sign) fits.push({ dx: 0, dy: 0, signed: true });
  fits.push({ dx: 0, dy: 0, signed: false });
  if (target.kind === "place" || target.kind === "island") {
    const half = islesLabelSize(target.kind, target.text).width / 2 + 4;
    for (const [dx, dy] of PLACE_NUDGES)
      fits.push({ dx: dx * half, dy, signed: false });
  }
  return fits;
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
 * always shows and is placed first; agents without a pin never show. `fits`
 * receives how each shown label stands.
 */
export function islesVisibleLabels(
  targets: readonly IslesTarget[],
  spots: ReadonlyMap<string, IslesLabelSpot>,
  view: { width: number; height: number; distance: number },
  focused: string | null = null,
  cap = ISLES_LABEL_CAP,
  fits?: Map<string, IslesLabelFit>,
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
    for (const fit of fitsOf(target)) {
      const text = fit.signed ? `${target.text} · ${target.sign}` : target.text;
      const { width, height } = islesLabelSize(target.kind, text, fit.signed);
      // Labels stand above their anchor, centred on it.
      const x = spot.x + fit.dx;
      const box = {
        x0: x - width / 2,
        y0: spot.y + fit.dy - height,
        x1: x + width / 2,
        y1: spot.y + fit.dy,
      };
      if (
        box.x1 < 0 ||
        box.y1 < 0 ||
        box.x0 > view.width ||
        box.y0 > view.height
      )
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
      fits?.set(target.key, fit);
      break;
    }
  }
  return shown;
}
