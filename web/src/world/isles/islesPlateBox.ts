import type { IslesRect } from "./islesPlaceController";
import type { IslesStageHandle } from "./islesStage";

/*
 * Where an open place's names and buttons are drawn (IslesInPlace.tsx), from
 * the camera that sees them.
 */

type IslesProjected = Pick<IslesStageHandle, "project">;

/**
 * Town's compact target (24 CSS pixels): a control projected smaller, a far
 * floor or a bed, grows to it about its centre so a finger can press it.
 */
const TARGET = 24;

/** A control's box: its rectangle's, at least a target wide and tall. */
export function islesTargetBox(
  box: NonNullable<ReturnType<typeof islesPlateBox>>,
) {
  const width = Math.max(TARGET, box.width);
  const height = Math.max(TARGET, box.height);
  return {
    left: box.left - (width - box.width) / 2,
    top: box.top - (height - box.height) / 2,
    width,
    height,
  };
}

/** The box of a rectangle that turns to the camera, its size at its middle. */
function facingBox(stage: IslesProjected, rect: IslesRect) {
  const at = stage.project(rect.x, rect.y, rect.z, true);
  if (!at.front) return null;
  const width = rect.w * at.metre;
  const height = rect.h * at.metre;
  return { left: at.x - width / 2, top: at.y - height / 2, width, height };
}

/** A rectangle's box on the stage, in CSS pixels; null when behind the camera. */
export function islesPlateBox(stage: IslesProjected, rect: IslesRect) {
  if (rect.facing) return facingBox(stage, rect);
  // Its width runs across the way it faces.
  const turn = rect.turn ?? 0;
  const across = { x: Math.cos(turn), z: -Math.sin(turn) };
  const corners = [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ].map(([sx, sy]) =>
    stage.project(
      rect.x + (sx! * rect.w * across.x) / 2,
      rect.y + (sy! * rect.h) / 2,
      rect.z + (sx! * rect.w * across.z) / 2,
    ),
  );
  if (corners.some((corner) => !corner.front)) return null;
  const xs = corners.map((corner) => corner.x);
  const ys = corners.map((corner) => corner.y);
  const left = Math.min(...xs);
  const top = Math.min(...ys);
  return {
    left,
    top,
    width: Math.max(...xs) - left,
    height: Math.max(...ys) - top,
  };
}
