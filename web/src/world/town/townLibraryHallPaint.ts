/**
 * The Library's reading hall art (town-library-inside, "Lamplight"; the
 * art rules in docs/design/library/design.md): the hall band of arched
 * windows, bookcases and hanging lamps; a shelf's spines, lit where the
 * chosen reader reads; a reading table's banker's lamps; and each reader's
 * 20 × 20 bust in the read pose, built only from its Town look. Integer
 * art pixels in Town's painter colours, light as a dithered checkerboard,
 * no gradients and nothing that moves. The art paints no names or counts,
 * which are the DOM's (TownLibraryHall.tsx).
 */

import type { SpineState } from "../places/library/model";
import { townHash, townRandom, type TownLook } from "../spatial/look";
import { townShade } from "./townSprites";

type Paint = CanvasRenderingContext2D;

const WOOD_DARK = "#3a2f2b";
const WOOD = "#5b4535";
const WOOD_LIGHT = "#7a6250";
const WOOD_PALE = "#8a7058";
const BRASS = "#80693c";
const BRASS_LIGHT = "#e3aa3a";
const LAMP = "#ffd166";
const BULB = "#fff3c4";
const OUTLINE = "#1a120d";
/** Carpet colours: the kinds' spines and the hall's filler books. */
export const LIBRARY_KIND_COLOURS = {
  instructions: "#4e5e95",
  rules: "#8b4e4e",
  memory: "#4d7f56",
  agent: "#7a4f80",
  readonly: "#5c7a8c",
} as const;
const CARPETS = [
  "#3d7c77",
  "#7a4f80",
  "#4e5e95",
  "#80693c",
  "#8b4e4e",
  "#4d7f56",
  "#6b5a8f",
  "#5c7a8c",
];

function mix(a: string, b: string, t: number) {
  const A = Number.parseInt(a.slice(1), 16);
  const B = Number.parseInt(b.slice(1), 16);
  const c = [16, 8, 0].map((s) =>
    Math.round(((A >> s) & 255) * (1 - t) + ((B >> s) & 255) * t),
  );
  return `#${c.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

const rect =
  (g: Paint) =>
  (colour: string, x: number, y: number, w = 1, h = 1) => {
    g.fillStyle = colour;
    g.fillRect(x, y, w, h);
  };

/** Dither `colour` over a box as a checkerboard. */
function dither(
  g: Paint,
  colour: string,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
) {
  g.fillStyle = colour;
  for (let y = y0; y < y1; y += 1)
    for (let x = x0; x < x1; x += 1)
      if ((x + y) % 2 === 0) g.fillRect(x, y, 1, 1);
}

/**
 * The hall band, W × H art pixels: plaster wall, a cornice, a parquet
 * floor and, every bay, an arched window (day sky with clouds, or night
 * with stars), a full bookcase and a hanging lamp whose glow falls at
 * night.
 */
export function paintHallBand(g: Paint, W: number, H: number, night: boolean) {
  const R = rect(g);
  const rnd = townRandom(77);
  const wallA = night ? "#3a3140" : "#e6dccb";
  const wallB = night ? "#2a2430" : "#d5c8a9";
  g.imageSmoothingEnabled = false;
  for (let y = 0; y < H; y += 1) R(y < H * 0.55 ? wallA : wallB, 0, y, W, 1);
  for (let x = 0; x < W; x += 2)
    for (let y = (x / 2) % 2; y < H; y += 7)
      R(night ? "#332b39" : "#ddd1b8", x, y);
  R(WOOD_DARK, 0, 0, W, 2);
  R(WOOD, 0, 2, W, 1);
  R(WOOD_LIGHT, 0, 3, W, 1);
  const floorY = H - 3;
  R(WOOD, 0, floorY - 4, W, 1);
  R(night ? "#4a3a30" : WOOD_LIGHT, 0, floorY - 3, W, 3);
  for (let x = 0; x < W; x += 9) R(WOOD_DARK, x, floorY - 3, 1, 3);
  R(night ? "#6d5a4a" : "#b98a5b", 0, floorY, W, 3);
  for (let x = 0; x < W; x += 13) R(night ? WOOD : "#a98b6a", x, floorY, 6, 1);
  const bay = 46;
  for (let x0 = -4; x0 < W; x0 += bay) {
    const wx = x0 + 4;
    const wy = 6;
    const ww = 14;
    const wh = floorY - wy - 7;
    R(WOOD_DARK, wx - 1, wy - 1, ww + 2, wh + 2);
    for (let y = 0; y < wh; y += 1) {
      const t = y / wh;
      R(
        night ? mix("#141a33", "#2b3560", t) : mix("#8fd0f2", "#c8eaf9", t),
        wx,
        wy + y,
        ww,
        1,
      );
    }
    for (const [dx, dy] of [
      [0, 0],
      [1, 0],
      [0, 1],
      [ww - 1, 0],
      [ww - 2, 0],
      [ww - 1, 1],
    ] as const)
      R(wallA, wx + dx, wy + dy);
    R(WOOD_DARK, wx + 2, wy - 1, ww - 4, 1);
    R(WOOD_DARK, wx, wy + 1, 1, 1);
    R(WOOD_DARK, wx + ww - 1, wy + 1, 1, 1);
    if (night) {
      for (let i = 0; i < 4; i += 1) {
        const sx = wx + 1 + Math.floor(rnd() * (ww - 2));
        const sy = wy + 2 + Math.floor(rnd() * (wh * 0.6));
        R(rnd() < 0.5 ? "#fff5d6" : "#b9d4ff", sx, sy);
      }
      if (Math.floor(x0 / bay) % 3 === 1) {
        R("#fff5d6", wx + 8, wy + 4, 3, 3);
        R("#2b3560", wx + 9, wy + 4, 2, 2);
      }
    } else {
      R("#ffffff", wx + 3, wy + 6, 5, 1);
      R("#ffffff", wx + 2, wy + 7, 7, 1);
      R("#f1f6fb", wx + 4, wy + 5, 2, 1);
    }
    R(WOOD, wx + ww / 2 - 1, wy, 1, wh);
    R(WOOD, wx, wy + Math.floor(wh * 0.45), ww, 1);
    R(WOOD_LIGHT, wx - 2, wy + wh, ww + 4, 1);
    R(WOOD, wx - 2, wy + wh + 1, ww + 4, 1);
    if (!night) {
      g.fillStyle = "rgba(255,246,214,.22)";
      for (let y = wy + wh + 2; y < floorY; y += 1)
        for (let x = wx + (y - wy - wh); x < wx + ww + (y - wy - wh); x += 1)
          if ((x + y) % 2 === 0) g.fillRect(x, y, 1, 1);
    }
    const bx = x0 + 21;
    const by = 5;
    const bw = 21;
    const bh = floorY - by - 4;
    R(WOOD_DARK, bx - 1, by - 1, bw + 2, bh + 1);
    R(WOOD, bx, by, bw, bh);
    R("#2a201c", bx + 1, by + 1, bw - 2, bh - 1);
    const shelfH = Math.max(7, Math.floor((bh - 1) / (H > 40 ? 3 : 2)));
    for (let sy = by + 1; sy + shelfH <= by + bh; sy += shelfH) {
      let x = bx + 1;
      while (x < bx + bw - 2) {
        const w = 1 + Math.floor(rnd() * 2);
        const h = shelfH - 2 - Math.floor(rnd() * 3);
        const c = CARPETS[Math.floor(rnd() * 8)]!;
        if (x + w > bx + bw - 1) break;
        R(c, x, sy + shelfH - 1 - h, w, h);
        R(townShade(c, 0.2), x, sy + shelfH - 1 - h, 1, h);
        if (h > 3) R(BRASS_LIGHT, x, sy + shelfH - h + 1, w, 1);
        x += w + (rnd() < 0.15 ? 1 : 0);
      }
      R(WOOD_LIGHT, bx, sy + shelfH - 1, bw, 1);
    }
    const lx = x0 + bay - 2;
    const cord = Math.min(10, Math.floor(H * 0.18));
    R(WOOD_DARK, lx, 4, 1, cord);
    const ly = 4 + cord;
    R(BRASS, lx - 2, ly, 5, 1);
    R(BRASS_LIGHT, lx - 3, ly + 1, 7, 2);
    R(BRASS, lx - 3, ly + 3, 7, 1);
    R(night ? BULB : "#f5e27a", lx - 1, ly + 4, 3, 1);
    if (night) {
      g.fillStyle = "rgba(255,209,102,.16)";
      for (let y = ly + 3; y < floorY; y += 1) {
        const rr = Math.min(14, (y - ly) * 0.9);
        for (let x = Math.floor(lx - rr); x <= lx + rr; x += 1)
          if ((x + y) % 2 === 0) g.fillRect(x, y, 1, 1);
      }
    }
  }
  if (night) {
    g.fillStyle = "rgba(8,10,24,.18)";
    g.fillRect(0, 0, W, H);
  }
}

/** A book on a shelf strip. */
export type SpineBook = {
  id: string;
  state: SpineState | "missing";
  size: number;
  /** Lit for the chosen reader (A) or the compared one (B). */
  lit: boolean;
  litB: boolean;
  /** Found by the search. */
  hit: boolean;
};

/** Spines a strip shows at most; a stack of more stands after them. */
const STRIP_SPINES = 14;

/** A shelf strip's size in art pixels for `count` books. */
export function spineStripSize(count: number) {
  const shown = Math.min(count, STRIP_SPINES);
  return {
    w: Math.max(18, shown * 5 + (count > shown ? 9 : 0) + 5),
    h: 19,
  };
}

/**
 * One shelf: a spine per book in its kind's colour, 25% lighter and glowing
 * where the chosen reader reads (gold), the compared one (blue) or both; a
 * missing file a dashed outline; a refused one banded red; a find starred.
 */
export function paintSpineStrip(
  g: Paint,
  colour: string,
  books: readonly SpineBook[],
) {
  const { w: W, h: H } = spineStripSize(books.length);
  const R = rect(g);
  g.imageSmoothingEnabled = false;
  R("#3a2a22", 0, 0, W, H - 3);
  for (let x = 2; x < W; x += 5) R("#33251e", x, 0, 1, H - 3);
  R("#2a1d17", 0, 0, W, 1);
  R(WOOD_LIGHT, 0, H - 3, W, 1);
  R(WOOD, 0, H - 2, W, 2);
  R(WOOD_DARK, 0, H - 1, W, 1);
  let x = 3;
  books.slice(0, STRIP_SPINES).forEach((book, i) => {
    const h = 9 + (townHash(book.id) % 5);
    const w = book.state === "missing" ? 4 : 3 + (book.size > 3000 ? 1 : 0);
    const top = H - 3 - h;
    if (book.lit || book.litB) {
      g.fillStyle =
        book.lit && book.litB
          ? "rgba(200,220,180,.55)"
          : book.lit
            ? "rgba(255,209,102,.55)"
            : "rgba(111,195,255,.55)";
      for (let yy = 0; yy < H - 3; yy += 1)
        for (let xx = x - 1; xx < x + w + 1; xx += 1)
          if ((xx + yy) % 2 === 0 || yy > top - 1) g.fillRect(xx, yy, 1, 1);
    }
    if (book.state === "missing") {
      for (let yy = top; yy < H - 3; yy += 2) {
        R("#a8946a", x, yy);
        R("#a8946a", x + w - 1, yy);
      }
      for (let xx = x; xx < x + w; xx += 2) R("#a8946a", xx, top);
      x += w + 1;
      return;
    }
    let col =
      book.state === "readonly" ? LIBRARY_KIND_COLOURS.readonly : colour;
    if (book.state === "hidden") col = townShade(col, -0.45);
    if (book.state === "empty") col = mix(col, "#d8d2c4", 0.6);
    if (book.lit || book.litB) col = townShade(col, 0.25);
    R(col, x, top, w, h);
    R(townShade(col, 0.25), x, top, 1, h);
    R(townShade(col, -0.3), x + w - 1, top, 1, h);
    if (book.state !== "empty") {
      R(BRASS_LIGHT, x, top + 2, w, 1);
      R(BRASS_LIGHT, x, H - 6, w, 1);
    }
    if (book.state === "refused") {
      R("#d9644a", x - 1, top + Math.floor(h / 2), w + 2, 1);
      R("#d9644a", x + 1, top + Math.floor(h / 2) + 1, 1, 2);
    }
    if (book.hit) {
      R(BULB, x + (w >> 1), top - 3);
      R("#f5e27a", x + (w >> 1) - 1, top - 2, 3);
      R(BULB, x + (w >> 1), top - 1);
    }
    x += w + (i % 4 === 3 ? 1 : 0);
  });
  if (books.length > STRIP_SPINES) {
    R(BRASS, x + 1, H - 12, 6, 9);
    R(BRASS_LIGHT, x + 1, H - 12, 6, 1);
  }
}

/** Lamps a table shows at most; three dots stand for the rest. */
const TABLE_LAMPS = 12;

/**
 * A reading table seen from the front, W art pixels wide and 26 high: one
 * banker's lamp per reader, green when off, bright with a dithered pool of
 * light when its reader is lit.
 */
export function paintTable(g: Paint, W: number, lit: readonly boolean[]) {
  const R = rect(g);
  g.imageSmoothingEnabled = false;
  R(WOOD_DARK, 0, 11, W, 13);
  R(WOOD_LIGHT, 1, 12, W - 2, 1);
  R(WOOD_PALE, 1, 13, W - 2, 1);
  R(WOOD, 1, 14, W - 2, 9);
  for (let x = 4; x < W - 4; x += 17) {
    R("#4f3c2e", x, 16, 9, 1);
    R("#4f3c2e", x + 5, 20, 7, 1);
  }
  R(WOOD_DARK, 4, 24, 3, 2);
  R(WOOD_DARK, W - 7, 24, 3, 2);
  const shown = Math.min(lit.length, TABLE_LAMPS);
  const start = Math.max(W - 6 - shown * 11, Math.floor(W * 0.42));
  const gap = Math.max(
    8,
    Math.min(11, Math.floor((W - 6 - start) / Math.max(1, shown))),
  );
  for (let i = 0; i < shown; i += 1) {
    const on = lit[i]!;
    const x = start + i * gap;
    if (on) {
      dither(g, "rgba(255,209,102,.5)", x - 3, 5, x + 8, 12);
      R(BULB, x - 2, 12, 9, 1);
    }
    R(WOOD_DARK, x, 9, 5, 2);
    R(BRASS, x + 1, 9, 3, 1);
    R(BRASS, x + 2, 5, 1, 4);
    R("#1f3a26", x - 1, 1, 7, 4);
    R(on ? "#4fa35f" : "#2f6b3c", x, 1, 5, 3);
    R(on ? "#7fd08c" : "#3f8a4e", x, 1, 5, 1);
    R(BRASS_LIGHT, x - 1, 4, 7, 1);
    if (on) {
      R(BULB, x, 5, 5, 1);
      R(LAMP, x + 1, 6, 3, 1);
    }
  }
  if (lit.length > shown)
    for (let k = 0; k < 3; k += 1)
      R(BRASS_LIGHT, start + shown * gap + k * 2, 8);
}

const BOOK_COVERS = ["#7a3b2e", "#2f4f6f", "#4d5f2e", "#6b4a7a"];

/** A bust's pixels: 20 × 20 colours (null is clear), before its outline. */
export function libraryBustPixels(
  look: TownLook,
  key: string,
  past: boolean,
): (string | null)[][] {
  const W = 20;
  const H = 20;
  const grid: (string | null)[][] = [];
  for (let y = 0; y < H; y += 1) grid.push(Array<string | null>(W).fill(null));
  const s = (x: number, y: number, c: string | null) => {
    if (x >= 0 && y >= 0 && x < W && y < H) grid[y]![x] = c;
  };
  const r = (x: number, y: number, w: number, h: number, c: string | null) => {
    for (let j = 0; j < h; j += 1)
      for (let i = 0; i < w; i += 1) s(x + i, y + j, c);
  };
  const hair = look.hair;
  const hs = townShade(hair, -0.3);
  const sk = look.skin;
  const skd = townShade(sk, -0.14);
  const out = look.shirt;
  const outd = townShade(out, -0.3);
  const cover = BOOK_COVERS[townHash(key) % BOOK_COVERS.length]!;
  // 0 short, 1 long, 2 cap, 3 bun, 4 shaved.
  const style = look.style;
  if (style === 1) {
    r(4, 6, 3, 9, hs);
    r(13, 6, 3, 9, hs);
  }
  r(3, 14, 14, 6, out);
  r(3, 14, 1, 6, outd);
  r(16, 14, 1, 6, outd);
  r(4, 14, 12, 1, townShade(out, 0.12));
  r(9, 13, 2, 1, sk);
  s(9, 14, sk);
  s(10, 14, sk);
  r(6, 4, 8, 9, sk);
  s(6, 4, null);
  s(13, 4, null);
  s(6, 12, null);
  s(13, 12, null);
  s(5, 8, sk);
  s(14, 8, sk);
  r(6, 12, 8, 1, null);
  r(7, 12, 6, 1, skd);
  // Eyes cast down to the book.
  s(8, 9, "#231a14");
  s(11, 9, "#231a14");
  for (const x of [7, 8, 11, 12]) s(x, 8, hs);
  s(7, 10, mix(sk, "#e86a5a", 0.45));
  s(12, 10, mix(sk, "#e86a5a", 0.45));
  s(9, 11, "#9c4a3c");
  s(10, 11, "#9c4a3c");
  s(10, 10, skd);
  if (style === 2) {
    r(6, 2, 8, 3, outd);
    r(5, 5, 9, 1, townShade(outd, -0.2));
    s(6, 2, null);
    s(13, 2, null);
    r(13, 5, 1, 2, hair);
  } else if (style !== 4) {
    r(6, 2, 8, 3, hair);
    s(6, 2, null);
    s(13, 2, null);
    r(7, 1, 6, 1, hair);
    r(6, 5, 1, 2, hair);
    r(13, 5, 1, 2, hair);
    r(7, 5, 3, 1, hair);
    if (style === 1) {
      r(5, 5, 2, 7, hair);
      r(13, 5, 2, 7, hair);
      r(7, 5, 6, 1, hair);
    }
    if (style === 3) {
      r(8, 0, 4, 2, hair);
      s(8, 0, null);
      s(11, 0, null);
      r(9, 1, 2, 1, hs);
    }
    r(7, 2, 3, 1, townShade(hair, 0.18));
  } else {
    // Shaved: a shadow of hair over the scalp.
    r(6, 3, 8, 2, mix(sk, hair, 0.35));
    s(6, 3, null);
    s(13, 3, null);
  }
  const accessory = look.accessory ?? "none";
  if (accessory === "glasses") {
    for (const x of [7, 9, 10, 12]) s(x, 9, "#2a2a33");
    s(8, 9, "#231a14");
    s(11, 9, "#231a14");
    r(7, 8, 2, 1, "#2a2a33");
    r(11, 8, 2, 1, "#2a2a33");
  } else if (accessory === "scarf") {
    r(6, 13, 8, 2, "#d9644a");
    r(7, 15, 2, 2, "#d9644a");
  } else if (accessory !== "none" && style !== 2) {
    // A band: a headset, badge or pencil reads as one gold band at this size.
    r(6, 4, 8, 1, "#f5e27a");
  }
  // The open book held in both hands.
  r(5, 15, 10, 5, cover);
  r(6, 15, 4, 3, "#f4ecd8");
  r(10, 15, 4, 3, "#eadfc2");
  r(9, 15, 1, 4, townShade(cover, -0.35));
  for (const [x, y] of [
    [7, 16],
    [8, 16],
    [11, 16],
    [12, 16],
    [7, 17],
    [11, 17],
  ] as const)
    s(x, y, "#b9ab8a");
  r(4, 16, 2, 2, sk);
  r(14, 16, 2, 2, sk);
  if (past)
    for (const row of grid)
      for (let x = 0; x < W; x += 1) {
        const c = row[x];
        if (c) row[x] = grey(c);
      }
  return grid;
}

function grey(hex: string) {
  const n = Number.parseInt(hex.slice(1), 16);
  const v = Math.round(
    ((n >> 16) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11) * 0.85 + 30,
  );
  const c = Math.min(255, v).toString(16).padStart(2, "0");
  return `#${c}${c}${c}`;
}

/** Paint a bust with its 1 px outline. */
export function paintBust(g: Paint, grid: (string | null)[][]) {
  g.imageSmoothingEnabled = false;
  for (let y = 0; y < grid.length; y += 1)
    for (let x = 0; x < grid[y]!.length; x += 1) {
      const c = grid[y]![x];
      if (c) {
        g.fillStyle = c;
        g.fillRect(x, y, 1, 1);
        continue;
      }
      const edge = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ].some(([dx, dy]) => grid[y + dy!]?.[x + dx!]);
      if (edge) {
        g.fillStyle = OUTLINE;
        g.fillRect(x, y, 1, 1);
      }
    }
}
