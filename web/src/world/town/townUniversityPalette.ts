/**
 * The University's painted materials and its plan painter, shared by the
 * hall and floors (townUniversityInsidePaint.ts) and the crown
 * (townUniversityCrown.ts).
 */

import { TOWN_IN_PLACE_DENSITY as D } from "./townInPlace";
import type { Plan } from "./townUniversityInside";

/** Stone, wood, brass and chalk: Town's style-guide tones. */
export const C = {
  stone: "#d9cbad",
  stoneL: "#e8dfc9",
  stoneM: "#c5b593",
  stoneD: "#9f8b6e",
  wood: "#7f5939",
  woodL: "#98704a",
  woodD: "#573b26",
  woodDD: "#3a2719",
  brass: "#c39a50",
  brassD: "#957033",
  cream: "#efe7d4",
  chalk: "#e4e7dc",
  board: "#33473d",
  ink: "#2c2a30",
} as const;

/** A plan painter: rectangles in plan units, edges on whole art pixels. */
export function planPainter(context: CanvasRenderingContext2D, at: Plan) {
  const R = (x: number, y: number, w: number, h: number, color: string) => {
    const left = at.x(x);
    const top = at.y(y);
    context.fillStyle = color;
    context.fillRect(
      left,
      top,
      Math.max(1 / D, at.x(x + w) - left),
      Math.max(1 / D, at.y(y + h) - top),
    );
  };
  return R;
}
