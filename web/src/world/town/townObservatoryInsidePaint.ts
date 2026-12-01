/**
 * The observatory's inside art (change town-observatory-inside, design D8):
 * close-up art at TOWN_IN_PLACE_DENSITY art pixels per Town pixel, drawn for
 * this zoom and never enlarged Town art. The tower chamber under the open
 * dome with its brass telescope, a gauge per harness (bezel, dial, the two
 * rings, the even-use tick, painted numerals and a name plate), and the
 * planetarium's half-disc sky. Names, percents and times are text over the
 * art (TownObservatoryInside.tsx); the sky's stars and grid are vector marks
 * drawn crisp at screen resolution, not here.
 *
 * Every function paints in world pixels through a context whose transform
 * makes one art pixel 1 / TOWN_IN_PLACE_DENSITY (TownInPlaceLayer.tsx).
 */

import { TOWN_IN_PLACE_DENSITY as D, type TownBox } from "./townInPlace";
import type { TownDomeRing } from "./townObservatoryInsideModel";

const STONE = "#3a3f5c";
const STONE_LIGHT = "#474d6e";
const STONE_DARK = "#2b2f46";
const FLOOR = "#6b4a2e";
const FLOOR_LIGHT = "#80593a";
const FLOOR_DARK = "#4e3520";
const DOME = "#24304f";
const DOME_RIB = "#5f9e93";
const SKY = "#0e1328";
const STAR = "#f3ecd8";
const BRASS = "#d6a640";
const BRASS_LIGHT = "#f0c96a";
const BRASS_DARK = "#8a6420";
const DIAL = "#ece2c8";
const DIAL_SHADE = "#cfc1a0";
const TRACK = "#bfb294";
const INK = "#1d2440";
const EVEN = "#ffffff";

/** The ring colours: the harness's, orange when early, red when low. */
export const TOWN_DOME_HARNESS_COLOUR: Readonly<Record<string, string>> = {
  claude: "#e0a33c",
  codex: "#4fb6d9",
};
const OTHER_HARNESS = "#c9b8e8";
const EARLY = "#f08a24";
const LOW = "#d9463e";

export const townDomeHarnessColour = (harness: string) =>
  TOWN_DOME_HARNESS_COLOUR[harness] ?? OTHER_HARNESS;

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

/** A small fixed pattern of light for the sky through the shutter. */
function hash(n: number) {
  const x = Math.sin(n * 127.1) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * The tower chamber: stone walls, the dome's ribs with the shutter open on
 * the night sky, a plank floor and the brass telescope on its pier.
 */
export function paintDomeRoom(context: CanvasRenderingContext2D, box: TownBox) {
  const w = Math.round((box.x1 - box.x0) * D);
  const h = Math.round((box.y1 - box.y0) * D);
  const R = (c: string, x: number, y: number, ww: number, hh: number) =>
    rect(context, box, c, x, y, ww, hh);
  // Walls: stone courses with offset joints.
  R(STONE, 0, 0, w, h);
  for (let y = 0, row = 0; y < h; y += 16, row += 1) {
    R(STONE_DARK, 0, y, w, 2);
    for (let x = row % 2 ? 24 : 0; x < w; x += 48) R(STONE_DARK, x, y, 2, 16);
    R(STONE_LIGHT, 0, y + 2, w, 1);
  }
  // The dome: a half-disc of ribs over the top third.
  const domeH = Math.round(h * 0.34);
  const cx = w / 2;
  for (let y = 0; y < domeH; y += 1) {
    const dy = (domeH - y) / domeH;
    const half = Math.round(cx * Math.sqrt(Math.max(0, 1 - dy * dy)));
    R(DOME, cx - half, y, half * 2, 1);
  }
  for (let i = 1; i < 8; i += 1) {
    const a = (Math.PI * i) / 8;
    for (let t = 0; t < 1; t += 0.004) {
      const x = cx - Math.cos(a) * cx * t;
      const y = domeH - Math.sin(a) * domeH * t;
      R(DOME_RIB, Math.round(x), Math.round(y), 2, 2);
    }
  }
  // The shutter, open on the sky, with a few fixed stars.
  const slit = Math.round(w * 0.12);
  R(SKY, cx - slit / 2, 0, slit, domeH - 8);
  for (let i = 0; i < 14; i += 1) {
    const x = cx - slit / 2 + 2 + Math.floor(hash(i) * (slit - 4));
    const y = 2 + Math.floor(hash(i + 50) * (domeH - 14));
    R(STAR, x, y, 2, 2);
  }
  R(BRASS_DARK, 0, domeH - 2, w, 6);
  R(BRASS, 0, domeH - 2, w, 2);
  // The floor: planks.
  const floor = Math.round(h * 0.84);
  R(FLOOR, 0, floor, w, h - floor);
  for (let y = floor; y < h; y += 10) {
    R(FLOOR_DARK, 0, y, w, 2);
    R(FLOOR_LIGHT, 0, y + 2, w, 1);
  }
  // The telescope: a pier, a cradle and a brass tube up to the shutter.
  const pier = { x: cx - 10, y: floor - 70 };
  R(STONE_DARK, pier.x, pier.y, 20, 70);
  R(STONE_LIGHT, pier.x + 2, pier.y, 4, 70);
  R(BRASS_DARK, pier.x - 6, pier.y - 8, 32, 8);
  for (let t = 0; t < 1; t += 0.006) {
    const x = cx - 8 + t * 46;
    const y = pier.y - 8 - t * (pier.y - domeH - 20);
    const r = 9 - t * 3;
    R(BRASS_DARK, Math.round(x - r), Math.round(y - r), Math.round(r * 2), 3);
    R(
      BRASS,
      Math.round(x - r + 2),
      Math.round(y - r + 1),
      Math.round(r * 2 - 4),
      2,
    );
  }
  R(BRASS_LIGHT, cx + 30, domeH + 18, 12, 4);
}

/** Pixel numerals 3 × 5 for the dial's 0 and 100. */
const DIGITS: Record<string, readonly string[]> = {
  "0": ["111", "101", "101", "101", "111"],
  "1": ["010", "110", "010", "010", "111"],
};
function numeral(
  context: CanvasRenderingContext2D,
  at: TownBox,
  text: string,
  x: number,
  y: number,
  scale: number,
) {
  [...text].forEach((ch, index) => {
    const rows = DIGITS[ch]!;
    rows.forEach((row, ry) =>
      [...row].forEach((bit, rx) => {
        if (bit === "1")
          rect(
            context,
            at,
            INK,
            x + (index * 4 + rx) * scale,
            y + ry * scale,
            scale,
            scale,
          );
      }),
    );
  });
}

const toneColour = (ring: TownDomeRing, harness: string) =>
  ring.tone === "low" || ring.tone === "reached"
    ? LOW
    : ring.tone === "early"
      ? EARLY
      : townDomeHarnessColour(harness);

/**
 * One gauge in `box`: a brass bezel, a cream dial, the 5 h ring inside and
 * the week ring outside each filled clockwise from the top to its percent,
 * a white tick where even use would be, the painted 0 and 100, and a name
 * plate above. A covered gauge has a cloth over its dial; a stale one is
 * dimmed by the caller.
 */
export function paintDomeGauge(
  context: CanvasRenderingContext2D,
  box: TownBox,
  gauge: {
    harness: string;
    covered: boolean;
    rings: readonly TownDomeRing[];
  },
) {
  const size = Math.round((box.x1 - box.x0) * D);
  const c = size / 2;
  const outer = c - 1;
  const bands = [
    { from: outer - 9, to: outer - 5 },
    { from: outer - 15, to: outer - 10 },
  ];
  const fills = gauge.rings.map((ring) => {
    const cell = ring.cell;
    if (cell.kind === "reached") return 1;
    if (cell.kind === "used") return cell.used / 100;
    return 0;
  });
  // [week, 5 h]: the outer band is the week, the inner the 5 h window.
  const order = [gauge.rings[1]!, gauge.rings[0]!];
  const fillOf = [fills[1]!, fills[0]!];
  for (let y = 0; y < size; y += 1)
    for (let x = 0; x < size; x += 1) {
      const dx = x + 0.5 - c;
      const dy = y + 0.5 - c;
      const d = Math.hypot(dx, dy);
      if (d > outer) continue;
      // Clockwise from the top, 0–1.
      const turn = (Math.atan2(dx, -dy) / (2 * Math.PI) + 1) % 1;
      let colour = d > outer - 4 ? (dy < 0 ? BRASS : BRASS_DARK) : DIAL;
      if (d <= outer - 4 && d > outer - 5) colour = BRASS_LIGHT;
      if (d < outer - 20 && dy > 0) colour = DIAL_SHADE;
      if (!gauge.covered)
        bands.forEach((band, index) => {
          if (d < band.from || d > band.to) return;
          const ring = order[index]!;
          colour =
            ring.tone !== "none" && turn <= fillOf[index]!
              ? toneColour(ring, gauge.harness)
              : TRACK;
          if (
            ring.even !== null &&
            Math.abs(turn - ring.even / 100) < 1.2 / (2 * Math.PI * d)
          )
            colour = EVEN;
        });
      rect(context, box, colour, x, y, 1, 1);
    }
  if (gauge.covered) {
    // A cloth over the dial: no reading, never an empty gauge.
    for (let y = Math.round(c * 0.35); y < size - 4; y += 1) {
      const half = Math.round(Math.min(outer - 3, (y - c * 0.35) * 0.9 + 6));
      rect(
        context,
        box,
        y % 6 < 3 ? "#5c5470" : "#4c4560",
        c - half,
        y,
        half * 2,
        1,
      );
    }
    return;
  }
  const s = Math.max(1, Math.round(size / 80));
  numeral(context, box, "0", c - 2 * s, 18 * s, s);
  numeral(context, box, "100", c - 22 * s, 18 * s, s);
}

/** The name plate above a gauge, for its name as text. */
export function paintDomePlate(
  context: CanvasRenderingContext2D,
  box: TownBox,
) {
  const w = Math.round((box.x1 - box.x0) * D);
  const h = Math.round((box.y1 - box.y0) * D);
  rect(context, box, BRASS_DARK, 0, 0, w, h);
  rect(context, box, BRASS, 2, 2, w - 4, h - 4);
  rect(context, box, BRASS_LIGHT, 2, 2, w - 4, 2);
}

/** The plaque beside the dome that opens the sky chart. */
export function paintSkyPlaque(
  context: CanvasRenderingContext2D,
  box: TownBox,
) {
  paintDomePlate(context, box);
  const w = Math.round((box.x1 - box.x0) * D);
  const h = Math.round((box.y1 - box.y0) * D);
  rect(context, box, INK, 6, 6, w - 12, h - 12);
  for (let i = 0; i < 6; i += 1)
    rect(
      context,
      box,
      STAR,
      8 + Math.floor(hash(i + 7) * (w - 18)),
      8 + Math.floor(hash(i + 19) * (h - 18)),
      2,
      2,
    );
}

/**
 * The planetarium over the building: a half-disc of night sky with a brass
 * rim, banded darker toward the top, on a stone ledge.
 */
export function paintPlanetarium(
  context: CanvasRenderingContext2D,
  box: TownBox,
) {
  const w = Math.round((box.x1 - box.x0) * D);
  const h = Math.round((box.y1 - box.y0) * D);
  const cx = w / 2;
  const ledge = 12;
  const r = Math.min(cx, h - ledge);
  const bands = ["#0b1024", "#0e1430", "#121a3a", "#172045", "#1c2650"];
  for (let y = 0; y < h - ledge; y += 1) {
    const dy = h - ledge - y;
    if (dy > r) continue;
    const half = Math.round(Math.sqrt(r * r - dy * dy));
    const band =
      bands[
        Math.min(bands.length - 1, Math.floor((y / (h - ledge)) * bands.length))
      ]!;
    rect(context, box, BRASS_DARK, cx - half - 4, y, 4, 1);
    rect(context, box, BRASS_DARK, cx + half, y, 4, 1);
    rect(context, box, band, cx - half, y, half * 2, 1);
  }
  for (let x = Math.round(cx - r); x < cx + r; x += 1) {
    const dx = x - cx;
    const y = Math.round(h - ledge - Math.sqrt(Math.max(0, r * r - dx * dx)));
    rect(context, box, BRASS, x, y - 2, 1, 3);
  }
  rect(context, box, STONE_DARK, 0, h - ledge, w, ledge);
  rect(context, box, STONE_LIGHT, 0, h - ledge, w, 2);
}
