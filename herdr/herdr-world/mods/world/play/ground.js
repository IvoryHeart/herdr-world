// Where everything in the Town stands, closed and with one building open in
// place. The streets are laid out once from World's plan; opening a building
// makes room for it by the shared rule (rules/makeRoom.js): the town is cut
// along the building's street and column, what stands left of it slides left,
// right of it right, the streets below slide down and those above up. Nothing changes sides, and
// closing gives back exactly the same places. Pure: no drawing here.
import { roomShift } from "./rules/makeRoom.js";

export const SKY = 76;
export const PLOT = 16;
/** Room for a sign of two lines under its building. */
export const SIGN = 84;
export const ROAD = 26;
export const EDGE = 216;
/** How much of the street stays in view around an open building. */
export const PEEK = 56;
export const PEEK_NARROW = 14;

/** A plot is as wide as its building, or its sign when that says much. */
export const plotWidth = ({ picture, line = "" }, scale) =>
  Math.floor(Math.max(picture[1] + PLOT, line.length > 30 ? 264 : 188) * scale);
const plotHeight = ({ picture }, scale) => picture[2] * scale + SIGN;

/**
 * The closed town: every lot's box, each street's road and greens, the sea
 * along the edge, and the whole size. `lines`, `edge` and `scale` are what
 * town.js's `streets` made of World's plan for this width.
 */
export function layOut({ streets: lines, edge, scale }, width) {
  const land = width - (edge.length ? EDGE : 0);
  const lots = [];
  const roads = [];
  const greens = [];
  let y = SKY;
  lines.forEach(({ middle, right }, row) => {
    const all = [...middle, ...right];
    const inner = Math.max(
      64 + SIGN,
      ...all.map((one) => plotHeight(one, scale)),
    );
    const sum = (list) => list.reduce((s, one) => s + plotWidth(one, scale), 0);
    const rightAt = land - sum(right);
    const gap = Math.max(0, (rightAt - sum(middle)) / 2);
    const road = y + PLOT + inner;
    const put = (one, x) => {
      const w = plotWidth(one, scale);
      const h = plotHeight(one, scale);
      lots.push({ lot: one, row, x, y: road - h, w, h, road });
      return x + w;
    };
    let x = gap;
    for (const one of middle) x = put(one, x);
    greens.push({ row, x: 0, w: gap, road }, { row, x, w: rightAt - x, road });
    x = rightAt;
    for (const one of right) x = put(one, x);
    roads.push({ row, y: road, w: land });
    y = road + ROAD;
  });
  // The edge: open water, its places one under another.
  let sea = SKY + PLOT;
  for (const [n, one] of edge.entries()) {
    const w = plotWidth(one, 1);
    const h = plotHeight(one, 1);
    lots.push({
      lot: one,
      row: `edge-${n}`,
      x: land + (EDGE - w) / 2,
      y: sea,
      w,
      h,
      road: sea + h,
    });
    sea += h + PLOT;
  }
  return {
    land,
    width,
    /** Where the moored ships begin, under the edge's places. */
    harbour: sea,
    height: Math.max(y, edge.length ? sea : 0),
    lots,
    roads,
    greens,
    sea: edge.length ? { x: land, w: EDGE } : null,
  };
}

/**
 * The opening of `lot` grown to fill a `view` (its width and height), less a
 * strip of street around it. What stands on its own street moves as the
 * building's middle, so it only slides sideways; every other street moves as
 * its road, so the streets above slide up and those below down.
 */
export function openingOf(placed, view, narrow) {
  const peek = narrow ? PEEK_NARROW : PEEK;
  return {
    key: placed.lot.key,
    row: placed.row,
    base: {
      x: placed.x + placed.w / 2,
      y: placed.road - placed.h / 2,
      w: placed.w,
      h: placed.h,
    },
    grown: {
      w: Math.max(placed.w, view.width - peek * 2),
      h: Math.max(placed.h, view.height - peek * 2),
    },
    open: 1,
    peek,
  };
}

const moved = (x, y, openings) => {
  const by = roomShift(x, y, openings);
  return { x: x + by.x, y: y + by.y };
};

/**
 * Everything where it stands with `opening` open (null: closed), seen from
 * the camera: the open building fills the view but for its peek; a closed
 * town is scrolled `scrollY` down. Each box keeps its key, so the drawing
 * slides it from where it was.
 */
export function placeAll(town, opening, view, scrollY = 0) {
  const openings = opening ? [opening] : [];
  const span = (x0, x1, y) => {
    const a = moved(x0, y, openings).x;
    const b = moved(x1, y, openings).x;
    return { x: a, w: b - a };
  };
  let camera = {
    x: 0,
    y: Math.max(0, Math.min(scrollY, town.height - view.height)),
  };
  let open = null;
  if (opening) {
    const { base, grown, peek } = opening;
    open = {
      key: opening.key,
      x: base.x - grown.w / 2,
      y: base.y - grown.h / 2,
      w: grown.w,
      h: grown.h,
    };
    camera = { x: open.x - peek, y: open.y - peek };
    open.x -= camera.x;
    open.y -= camera.y;
  }
  const see = (box) => ({ ...box, x: box.x - camera.x, y: box.y - camera.y });
  // Across the streets a thing moves as its road, or as the open building's
  // middle when it stands on the same street.
  const across = (one) =>
    opening && one.row === opening.row ? opening.base.y : one.road;
  const lots = town.lots
    .filter((one) => one.lot.key !== opening?.key)
    .map((one) => {
      const z = across(one);
      const at = moved(one.x + one.w / 2, z, openings);
      return see({ ...one, x: at.x - one.w / 2, y: one.y + (at.y - z) });
    });
  const roads = town.roads.map((one) =>
    see({ ...one, ...span(0, one.w, one.y), y: moved(0, one.y, openings).y }),
  );
  const greens = town.greens.map((one) =>
    see({
      ...one,
      ...span(one.x, one.x + one.w, one.road),
      y: one.road + (moved(0, across(one), openings).y - across(one)),
    }),
  );
  const top = moved(0, 0, openings).y;
  const bottom = moved(0, town.height, openings).y;
  const sky = see({ ...span(0, town.width, 0), y: top, h: SKY });
  const sea = town.sea
    ? see({
        x: moved(town.sea.x, 0, openings).x,
        w: town.sea.w,
        y: top + SKY,
        h: bottom - top - SKY,
      })
    : null;
  return {
    lots,
    roads,
    greens,
    sky,
    sea,
    open,
    camera,
    height: bottom - top,
  };
}
