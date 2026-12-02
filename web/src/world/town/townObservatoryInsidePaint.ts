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
import {
  TOWN_DOME_CUTAWAY,
  type TownDomeRing,
} from "./townObservatoryInsideModel";

const PILLAR = "#ece2c8";
const PILLAR_SHADE = "#cfc1a0";
const PILLAR_DARK = "#9a8a6c";
const BRICK = "#3e4a68";
const BRICK_LIGHT = "#4a5878";
const MORTAR = "#313a55";
const SLATE = "#55637e";
const SLATE_LIGHT = "#6f7d99";
const SLATE_DARK = "#424e68";
/** Town dimmed around an open place (townInPlace.css). */
const DIM = "rgb(6 8 12 / 0.62)";
const HALL = "#1c2547";
const HALL_DARK = "#161d3a";
const WOOD = "#5a3d26";
const WOOD_DARK = "#3f2a1a";
const WOOD_LIGHT = "#6e4c30";
const PLANK = "#8a5a34";
const PLANK_DARK = "#6b4527";
const PLANK_LIGHT = "#9c6a40";
const STAR = "#f3ecd8";
const BRASS = "#d6a640";
const BRASS_LIGHT = "#f0c96a";
const BRASS_DARK = "#8a6420";
const FACE = "#18203c";
const TRACK = "#2a3356";
const NUMERAL = "#c9cde0";
const EVEN = "#ffffff";
const BELL = "#8f8e88";
const BELL_LIGHT = "#a6a59e";
const BELL_DARK = "#5f5e59";

/** The ring colours: the harness's, orange when early, red when low. */
const TOWN_DOME_HARNESS_COLOUR: Readonly<Record<string, string>> = {
  claude: "#f0a53c",
  codex: "#6fd0d8",
};
const OTHER_HARNESS = "#c9b8e8";
const EARLY = "#f08a24";
const LOW = "#e0533f";

/** A harness's colour on its gauge and tag. */
export const townDomeHarnessColour = (harness: string) =>
  TOWN_DOME_HARNESS_COLOUR[harness] ?? OTHER_HARNESS;

/** `colour` mixed toward white by `amount`, 0–1. */
function pale(colour: string, amount: number) {
  const n = Number.parseInt(colour.slice(1), 16);
  const mix = (c: number) => Math.round(c + (255 - c) * amount);
  const rgb = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(mix);
  return `#${rgb.map((c) => c.toString(16).padStart(2, "0")).join("")}`;
}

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
 * The building's cutaway over its own outline (TOWN_DOME_CUTAWAY): the tower
 * chamber under the dome (brick, a framed constellation, the brass telescope
 * on its pier, a stool) with a brass beam under the dome, and the hall across
 * both wings (stone pillars, a starry back wall under a beamed ceiling with
 * lamps, a wainscot and a plank floor). Everything else is left to the
 * building's own art: its dome, wing roofs and plinth.
 */
export function paintDomeRoom(
  context: CanvasRenderingContext2D,
  house: { x0: number; y0: number },
  fixtures: {
    tube: { from: { x: number; y: number }; to: { x: number; y: number } };
    picture: TownBox;
  },
) {
  const { tower, hall } = TOWN_DOME_CUTAWAY;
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
  // The framed constellation (its name is text over it).
  const p = fixtures.picture;
  const px = (p.x0 - house.x0) * D;
  const py = (p.y0 - house.y0) * D;
  const pw = (p.x1 - p.x0) * D;
  const ph = (p.y1 - p.y0) * D;
  R(PILLAR_SHADE, px, py, pw, ph);
  R(PILLAR, px + 2, py + 2, pw - 4, ph - 4);
  R(FACE, px + 6, py + 6, pw - 12, ph - 12);
  const lyra = [
    [0.25, 0.18],
    [0.55, 0.3],
    [0.48, 0.48],
    [0.62, 0.66],
    [0.78, 0.8],
    [0.3, 0.76],
  ] as const;
  const at = (i: number) => ({
    x: px + 6 + lyra[i]![0] * (pw - 12),
    y: py + 6 + lyra[i]![1] * (ph - 12),
  });
  for (const [a, b] of [
    [0, 1],
    [1, 2],
    [2, 3],
    [3, 4],
    [2, 5],
  ] as const) {
    const s0 = at(a);
    const s1 = at(b);
    for (let t = 0; t <= 1; t += 0.04)
      R(
        "#6f7aa6",
        Math.round(s0.x + (s1.x - s0.x) * t),
        Math.round(s0.y + (s1.y - s0.y) * t),
        1,
        1,
      );
  }
  lyra.forEach((_, i) => {
    const s0 = at(i);
    R(STAR, Math.round(s0.x) - 1, Math.round(s0.y) - 1, 3, 3);
  });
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

  // ── The wings' slate roofs, either side of the tower, sloping out.
  for (let row = 0; row < 12 * D; row += 1) {
    const y = (hall.y0 - 12) * D + row;
    const inset = Math.round(((12 * D - row) / (12 * D)) * 6 * D);
    const shade =
      row < 2 * D ? SLATE_LIGHT : row % (5 * D) >= 4 * D ? SLATE_DARK : SLATE;
    R(shade, hall.x0 * D + inset, y, tower.x0 * D - hall.x0 * D - inset, 1);
    R(shade, tower.x1 * D, y, hall.x1 * D - tower.x1 * D - inset, 1);
  }
  // ── The hall across both wings.
  const hx = hall.x0 * D;
  const hy = hall.y0 * D;
  const hw = (hall.x1 - hall.x0) * D;
  const hh = (hall.y1 - hall.y0) * D;
  const wainscot = hy + 128;
  const floor = hy + 172;
  R(HALL, hx, hy, hw, wainscot - hy);
  R(HALL_DARK, hx, wainscot - 24, hw, 24);
  for (let i = 0; i < 90; i += 1)
    R(
      STAR,
      hx + 16 + Math.floor(hash(i + 3) * (hw - 32)),
      hy + 16 + Math.floor(hash(i + 71) * (wainscot - hy - 40)),
      hash(i + 9) > 0.85 ? 2 : 1,
      hash(i + 9) > 0.85 ? 2 : 1,
    );
  // The beamed ceiling and its lamps.
  R(WOOD_DARK, hx, hy, hw, 12);
  R(WOOD, hx, hy, hw, 8);
  for (let x = hx + 40; x < hx + hw - 20; x += 64) {
    R(WOOD_DARK, x, hy + 8, 8, 10);
    R(BRASS_DARK, x + 30, hy + 12, 14, 4);
    R(BRASS_LIGHT, x + 32, hy + 16, 10, 3);
  }
  // The wainscot: a brass rail over panels.
  R(WOOD, hx, wainscot, hw, floor - wainscot);
  R(BRASS_DARK, hx, wainscot, hw, 6);
  R(BRASS, hx, wainscot, hw, 3);
  for (let x = hx + 24; x < hx + hw - 24; x += 64) {
    R(WOOD_DARK, x, wainscot + 12, 52, floor - wainscot - 20);
    R(WOOD_LIGHT, x + 2, wainscot + 14, 48, floor - wainscot - 24);
    R(WOOD, x + 4, wainscot + 16, 44, floor - wainscot - 28);
  }
  // The plank floor, joints staggered.
  R(PLANK, hx, floor, hw, hy + hh - floor);
  for (let y = floor, row = 0; y < hy + hh; y += 8, row += 1) {
    R(PLANK_DARK, hx, y, hw, 1);
    R(PLANK_LIGHT, hx, y + 1, hw, 1);
    for (let x = hx + ((row * 37) % 60); x < hx + hw; x += 60)
      R(PLANK_DARK, x, y, 2, 8);
  }
  pillar(R, hx, hy, 16, hh);
  pillar(R, hx + hw - 16, hy, 16, hh);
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
            NUMERAL,
            x + (index * 4 + rx) * scale,
            y + ry * scale,
            scale,
            scale,
          );
      }),
    );
  });
}

const toneColour = (ring: TownDomeRing, colour: string) =>
  ring.tone === "low" || ring.tone === "reached"
    ? LOW
    : ring.tone === "early"
      ? EARLY
      : colour;

/** The dial's sweep: from the lower left (0) clockwise to the lower right. */
const SWEEP = 0.75;

/**
 * One gauge in `box`: a thick brass bezel, a night-blue dial, the week ring
 * outside and the 5 h ring inside, each filling clockwise from the lower
 * left to its percent (the week paler), a white tick where even use would
 * be, and the painted 0 and 100 in the gap at the bottom. A covered gauge is
 * a stone bell down to `floor` (no reading, never an empty dial); a stale
 * one is dimmed by the caller.
 */
export function paintDomeGauge(
  context: CanvasRenderingContext2D,
  box: TownBox,
  gauge: {
    harness: string;
    covered: boolean;
    rings: readonly TownDomeRing[];
  },
  floor: number,
) {
  if (gauge.covered) {
    paintDomeBell(context, box, floor);
    return;
  }
  const size = Math.round((box.x1 - box.x0) * D);
  const c = size / 2;
  const k = size / 136;
  const outer = c - 1;
  const bezel = outer - Math.max(4, Math.round(9 * k));
  const harness = townDomeHarnessColour(gauge.harness);
  // [week, 5 h]: the outer band is the week, the inner the 5 h window.
  const bands = [
    {
      ring: gauge.rings[1]!,
      from: bezel - 3 * k - 9 * k,
      to: bezel - 3 * k,
      colour: pale(harness, 0.45),
    },
    {
      ring: gauge.rings[0]!,
      from: bezel - 15 * k - 9 * k,
      to: bezel - 15 * k,
      colour: harness,
    },
  ];
  const fillOf = (ring: TownDomeRing) =>
    ring.cell.kind === "reached"
      ? 1
      : ring.cell.kind === "used"
        ? ring.cell.used / 100
        : 0;
  for (let y = 0; y < size; y += 1)
    for (let x = 0; x < size; x += 1) {
      const dx = x + 0.5 - c;
      const dy = y + 0.5 - c;
      const d = Math.hypot(dx, dy);
      if (d > outer) continue;
      // Along the sweep, 0–1 from the lower left; outside it in the gap.
      const turn = (Math.atan2(dx, -dy) / (2 * Math.PI) + 1.375) % 1;
      const along = turn / SWEEP;
      let colour = FACE;
      if (d > bezel)
        colour =
          d > outer - 1
            ? BRASS_DARK
            : d < bezel + 1
              ? BRASS_DARK
              : dy < -dx * 0.4
                ? BRASS_LIGHT
                : BRASS;
      else
        for (const band of bands) {
          if (d < band.from || d > band.to || along > 1) continue;
          colour =
            band.ring.tone !== "none" && along <= fillOf(band.ring)
              ? toneColour(band.ring, band.colour)
              : TRACK;
          if (
            band.ring.even !== null &&
            Math.abs(along - band.ring.even / 100) * SWEEP <
              2.5 / (2 * Math.PI * d)
          )
            colour = EVEN;
        }
      // The quarter marks on the bezel's inner edge.
      if (d <= bezel && d > bezel - 2 * k - 1 && along <= 1)
        for (const q of [0, 0.25, 0.5, 0.75, 1])
          if (Math.abs(along - q) * SWEEP < 1 / (2 * Math.PI * d))
            colour = NUMERAL;
      rect(context, box, colour, x, y, 1, 1);
    }
  // Small, as on the spec's dial: the 0 and 100 mark the gap's two ends.
  const s = Math.max(1, Math.round(1.5 * k));
  numeral(context, box, "0", Math.round(c - 30 * k), Math.round(c + 42 * k), s);
  numeral(
    context,
    box,
    "100",
    Math.round(c + 24 * k),
    Math.round(c + 42 * k),
    s,
  );
}

/** A covered gauge: a stone bell from the gauge's top down to `floor`. */
function paintDomeBell(
  context: CanvasRenderingContext2D,
  box: TownBox,
  floor: number,
) {
  const w = Math.round((box.x1 - box.x0) * D);
  const h = Math.round((floor - box.y0) * D);
  const c = w / 2;
  const crown = Math.round(w * 0.42);
  const R = (col: string, x: number, y: number, ww: number, hh: number) =>
    rect(context, box, col, x, y, ww, hh);
  R(BELL_DARK, c - 6, 0, 12, 6);
  for (let y = 4; y < h; y += 1) {
    // A rounded crown, then walls flaring to the base.
    const half =
      y < crown
        ? Math.sqrt(Math.max(0, 1 - ((crown - y) / crown) ** 2)) * (w * 0.36)
        : w * 0.36 + ((y - crown) / Math.max(1, h - crown)) * (w * 0.14);
    const x0 = Math.round(c - half);
    const x1 = Math.round(c + half);
    if (x1 <= x0) continue;
    R(BELL_DARK, x0, y, x1 - x0, 1);
    R(y % 10 === 0 ? BELL_DARK : BELL, x0 + 2, y, x1 - x0 - 4, 1);
    if (y % 10 !== 0) {
      const off = Math.floor(y / 10) % 2 ? 8 : 0;
      for (let x = x0 + 2 + off; x < x1 - 2; x += 16) R(BELL_DARK, x, y, 1, 1);
      R(BELL_LIGHT, x0 + 2, y, 3, 1);
    }
  }
}

/** The brass name plate above a gauge, for its name as text. */
export function paintDomePlate(
  context: CanvasRenderingContext2D,
  box: TownBox,
) {
  const w = Math.round((box.x1 - box.x0) * D);
  const h = Math.round((box.y1 - box.y0) * D);
  rect(context, box, BRASS_DARK, 0, 0, w, h);
  rect(context, box, BRASS, 1, 1, w - 2, h - 3);
  rect(context, box, BRASS_LIGHT, 1, 1, w - 2, 2);
  rect(context, box, BRASS_DARK, w / 2 - 1, -6, 2, 6);
}

/**
 * The planetarium: a half-disc of night sky standing on the hall, a brass
 * rim, darker toward the top, with faint rings and a darker band at its base
 * for the skyline.
 */
export function paintPlanetarium(
  context: CanvasRenderingContext2D,
  box: TownBox,
  disc: { cx: number; base: number; r: number },
) {
  const cx = (disc.cx - box.x0) * D;
  const base = (disc.base - box.y0) * D;
  const r = disc.r * D;
  const rim = 10;
  const R = (col: string, x: number, y: number, ww: number, hh: number) =>
    rect(context, box, col, x, y, ww, hh);
  // Town beside the disc stays dimmed as at the first level.
  const W = (box.x1 - box.x0) * D;
  const H = (box.y1 - box.y0) * D;
  const above = Math.round(base - r - rim);
  R(DIM, 0, 0, W, above);
  R(DIM, 0, base, W, H - base);
  const top = ["#0c1128", "#0f1532", "#121a3a", "#151f43", "#19244b"];
  for (let y = Math.round(base - r - rim); y < base; y += 1) {
    const dy = base - y;
    const outer = Math.sqrt(Math.max(0, (r + rim) ** 2 - dy * dy));
    const inner = dy < r ? Math.sqrt(r * r - dy * dy) : 0;
    const x0 = Math.round(cx - outer);
    const x1 = Math.round(cx + outer);
    R(DIM, 0, y, x0, 1);
    R(DIM, x1, y, W - x1, 1);
    R(BRASS_DARK, x0, y, x1 - x0, 1);
    R(BRASS, x0 + 2, y, x1 - x0 - 4, 1);
    if (dy < r) {
      const band =
        top[Math.min(top.length - 1, Math.floor((1 - dy / r) * top.length))]!;
      const sky = dy < 40 * D ? "#141c3e" : band;
      R(BRASS_LIGHT, Math.round(cx - inner) - 3, y, 2, 1);
      R(sky, Math.round(cx - inner), y, Math.round(inner * 2), 1);
    }
  }
  // Faint rings, as on a star chart.
  for (const f of [0.35, 0.6, 0.85]) {
    const rr = r * f;
    for (let a = 0; a <= Math.PI; a += 1 / rr) {
      const x = Math.round(cx - Math.cos(a) * rr);
      const y = Math.round(base - Math.sin(a) * rr);
      if (base - y > 40 * D) R("#25305a", x, y, 2, 2);
    }
  }
  R(
    BRASS_DARK,
    Math.round(cx - r - rim),
    base - 4,
    Math.round((r + rim) * 2),
    4,
  );
}
