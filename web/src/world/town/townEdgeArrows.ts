/**
 * Town's edge arrows (spatial/edgeArrows.ts): at room and desk zoom, each
 * agent with a mark outside the visible map gets one. Pure: the canvas feeds
 * it the camera and the marked agents each frame.
 */

import {
  type EdgeArrow,
  edgeArrows,
  type EdgeMark,
  type EdgeRect,
  type EdgeTarget,
} from "../spatial/edgeArrows";
import type { TownLevel, TownViewport } from "./townCamera";

export type TownEdgeMark = EdgeMark;
/** A marked agent and where it is drawn, in world pixels. */
export type TownEdgeTarget = EdgeTarget;
export type TownEdgeRect = EdgeRect;
export type TownEdgeArrow = EdgeArrow;

/** The camera as the canvas draws it (townCamera.ts). */
export type TownEdgeCamera = {
  x: number;
  y: number;
  z: number;
  viewport: TownViewport;
};

/** Arrows exist only zoomed into rooms and desks; zoomed out, all shows. */
export const townEdgeArrowsShown = (level: TownLevel) =>
  level === "room" || level === "desk";

/** The visible map: the view less the chrome along its sides. */
function townEdgeVisibleRect(viewport: TownViewport): TownEdgeRect {
  const { width, height, inset } = viewport;
  return {
    left: inset.left,
    top: inset.top,
    right: width - inset.right,
    bottom: height - inset.bottom,
  };
}

/** Where a screen point lies on the camera's view. */
function townEdgeScreen(camera: TownEdgeCamera, x: number, y: number) {
  return {
    x: (x - camera.x) * camera.z + camera.viewport.width / 2,
    y: (y - camera.y) * camera.z + camera.viewport.height / 2,
  };
}

/**
 * The arrows for this camera: none at town and building zoom, else those of
 * the marked agents outside the visible map.
 */
export function townEdgeArrows(
  targets: readonly TownEdgeTarget[],
  camera: TownEdgeCamera,
  level: TownLevel,
  keepOut: readonly TownEdgeRect[] = [],
): TownEdgeArrow[] {
  if (!townEdgeArrowsShown(level)) return [];
  return edgeArrows(
    targets.map((target) => ({
      ...target,
      ...townEdgeScreen(camera, target.x, target.y),
    })),
    townEdgeVisibleRect(camera.viewport),
    keepOut,
  );
}
