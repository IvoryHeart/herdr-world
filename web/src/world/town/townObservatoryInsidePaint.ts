/**
 * The observatory's inside art (change town-observatory-inside, design D8):
 * close-up art at TOWN_IN_PLACE_DENSITY art pixels per Town pixel, drawn for
 * this zoom and never enlarged Town art: the tower chamber under the open
 * dome with its brass telescope, and the hall, widened as a cutaway, where
 * the limit boards hang over a plank floor. The boards, their bars and all
 * text are drawn by TownObservatoryInside.tsx over the art, crisp at screen
 * resolution.
 *
 * Every function paints in world pixels through a context whose transform
 * makes one art pixel 1 / TOWN_IN_PLACE_DENSITY (TownInPlaceLayer.tsx).
 */

import { TOWN_IN_PLACE_DENSITY as D, type TownBox } from "./townInPlace";
import { TOWN_DOME_CUTAWAY } from "./townObservatoryInsideModel";

const PILLAR = "#ece2c8";
const PILLAR_SHADE = "#cfc1a0";
const PILLAR_DARK = "#9a8a6c";
const BRICK = "#3e4a68";
const BRICK_LIGHT = "#4a5878";
const MORTAR = "#313a55";
const SLATE = "#55637e";
const SLATE_LIGHT = "#6f7d99";
const SLATE_DARK = "#424e68";
const HALL = "#1c2547";
const HALL_DARK = "#161d3a";
const WOOD = "#5a3d26";
const WOOD_DARK = "#3f2a1a";
const WOOD_LIGHT = "#6e4c30";
const PLANK = "#8a5a34";
const PLANK_DARK = "#6b4527";
const PLANK_LIGHT = "#9c6a40";
const BRASS = "#d6a640";
const BRASS_LIGHT = "#f0c96a";
const BRASS_DARK = "#8a6420";

/** A rectangle in art pixels from `at` (world pixels). */
function rect(
  context: CanvasRenderingContext2D,
  at: { x0: number; y0: number },
  colour: string,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  context.fillStyle = colour;
  context.fillRect(at.x0 + x / D, at.y0 + y / D, w / D, h / D);
}

/** A stone pillar's courses, `w` × `h` art pixels from (x, y). */
function pillar(
  R: (c: string, x: number, y: number, w: number, h: number) => void,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  R(PILLAR, x, y, w, h);
  for (let row = 0, yy = y; yy < y + h; yy += 12, row += 1) {
    R(PILLAR_SHADE, x, yy, w, 1);
    R(PILLAR_SHADE, x + (row % 2 ? Math.floor(w / 2) : 0), yy, 1, 12);
  }
  R(PILLAR_DARK, x + w - 1, y, 1, h);
}

/**
 * The building's cutaway: the tower chamber under the dome (brick, the brass
 * telescope on its pier, a stool) with a brass beam under the dome, and the
 * hall (`hall`, world pixels from the house's corner), widened past both
 * wings: a slate roof along its top, stone pillars, a back wall under a
 * beamed ceiling with lamps where the boards hang, and from `floor` down a
 * plank floor the agents stand on. The dome and the tower's top stay the
 * building's own art.
 */
export function paintDomeRoom(
  context: CanvasRenderingContext2D,
  house: { x0: number; y0: number },
  fixtures: {
    tube: { from: { x: number; y: number }; to: { x: number; y: number } };
  },
  hall: TownBox,
  floor: number,
) {
  const { tower } = TOWN_DOME_CUTAWAY;
  const R = (c: string, x: number, y: number, w: number, h: number) =>
    rect(context, house, c, x, y, w, h);
  // ── The tower chamber.
  const tx = tower.x0 * D;
  const ty = tower.y0 * D;
  const tw = (tower.x1 - tower.x0) * D;
  const th = (tower.y1 - tower.y0) * D;
  R(BRICK, tx, ty, tw, th);
  for (let y = ty + 4, row = 0; y < ty + th; y += 10, row += 1) {
    R(MORTAR, tx, y, tw, 2);
    R(BRICK_LIGHT, tx, y + 2, tw, 1);
    for (let x = tx + (row % 2 ? 10 : 0); x < tx + tw; x += 20)
      R(MORTAR, x, y, 2, 10);
  }
  pillar(R, tx, ty, 16, th);
  pillar(R, tx + tw - 16, ty, 16, th);
  // The brass beam the dome turns on, wider than the tower.
  R(BRASS_DARK, tx - 12, ty - 2, tw + 24, 12);
  R(BRASS, tx - 12, ty - 2, tw + 24, 8);
  R(BRASS_LIGHT, tx - 12, ty - 2, tw + 24, 2);
  // The telescope: a wooden pier, a cradle and the brass tube.
  const from = {
    x: (fixtures.tube.from.x - house.x0) * D,
    y: (fixtures.tube.from.y - house.y0) * D,
  };
  const to = {
    x: (fixtures.tube.to.x - house.x0) * D,
    y: (fixtures.tube.to.y - house.y0) * D,
  };
  R(WOOD_DARK, from.x - 16, from.y, 32, ty + th - from.y);
  R(WOOD, from.x - 14, from.y + 2, 28, ty + th - from.y - 2);
  R(WOOD_LIGHT, from.x - 14, from.y + 2, 4, ty + th - from.y - 2);
  R(BRASS_DARK, from.x - 10, from.y - 6, 20, 8);
  const steps = Math.ceil(Math.hypot(to.x - from.x, to.y - from.y));
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const x = Math.round(from.x + (to.x - from.x) * t);
    const y = Math.round(from.y + (to.y - from.y) * t);
    R(BRASS_DARK, x - 7, y, 14, 1);
    R(BRASS, x - 5, y, 9, 1);
    R(BRASS_LIGHT, x - 3, y, 3, 1);
  }
  for (const t of [0.3, 0.62]) {
    const x = Math.round(from.x + (to.x - from.x) * t);
    const y = Math.round(from.y + (to.y - from.y) * t);
    R(BRASS_DARK, x - 9, y, 18, 4);
  }
  R("#20263a", to.x - 9, to.y - 6, 18, 8);
  // A stool by the pier.
  R(WOOD_DARK, tx + 40, ty + th - 22, 26, 5);
  R(WOOD, tx + 40, ty + th - 22, 26, 3);
  R(WOOD_DARK, tx + 42, ty + th - 17, 3, 17);
  R(WOOD_DARK, tx + 61, ty + th - 17, 3, 17);

  // ── The slate roof along the hall's top, either side of the tower.
  const hx = Math.round(hall.x0 * D);
  const hy = Math.round(hall.y0 * D);
  const hw = Math.round((hall.x1 - hall.x0) * D);
  const hh = Math.round((hall.y1 - hall.y0) * D);
  const roof = 12 * D;
  for (let row = 0; row < roof; row += 1) {
    const y = hy + row;
    const inset = Math.round(((roof - row) / roof) * 6 * D);
    const shade =
      row < 2 * D ? SLATE_LIGHT : row % (5 * D) >= 4 * D ? SLATE_DARK : SLATE;
    R(shade, hx + inset, y, tx - hx - inset, 1);
    R(shade, tx + tw, y, hx + hw - tx - tw - inset, 1);
  }
  // ── The hall: back wall, beamed ceiling with lamps, panels, floor.
  const top = hy + roof;
  const ground = Math.round(floor * D);
  R(HALL, hx, top, hw, ground - top);
  R(HALL_DARK, hx, ground - 24, hw, 24);
  R(WOOD_DARK, hx, top, hw, 12);
  R(WOOD, hx, top, hw, 8);
  for (let x = hx + 40; x < hx + hw - 20; x += 64) {
    R(WOOD_DARK, x, top + 8, 8, 10);
    R(BRASS_DARK, x + 30, top + 12, 14, 4);
    R(BRASS_LIGHT, x + 32, top + 16, 10, 3);
  }
  // The plank floor, joints staggered, under a brass rail.
  R(PLANK, hx, ground, hw, hy + hh - ground);
  R(BRASS_DARK, hx, ground - 4, hw, 4);
  R(BRASS, hx, ground - 4, hw, 2);
  for (let y = ground, row = 0; y < hy + hh; y += 8, row += 1) {
    R(PLANK_DARK, hx, y, hw, 1);
    R(PLANK_LIGHT, hx, y + 1, hw, 1);
    for (let x = hx + ((row * 37) % 60); x < hx + hw; x += 60)
      R(PLANK_DARK, x, y, 2, 8);
  }
  R(PILLAR_DARK, hx, hy + hh - 6, hw, 6);
  R(PILLAR, hx, hy + hh - 6, hw, 3);
  pillar(R, hx, top, 16, hh - roof);
  pillar(R, hx + hw - 16, top, 16, hh - roof);
}
