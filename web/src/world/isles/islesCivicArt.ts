import { type BufferGeometry, CylinderGeometry, SphereGeometry } from "three";
import type { IslandPlot } from "../spatial/islands";
import { ISLES_PALETTE } from "./islesPalette";
import { box, part } from "./islesParts";
import type { IslesDressing } from "./islesDressing";

/**
 * The civic places' buildings outside (world-view design D5, D8), each with
 * the prototype's silhouette so it reads without its label
 * (docs/design/world-view/prototype.html): the domed Observatory, the
 * columned Library, the University's clock tower, the brick Warehouse with
 * its sign, the Post office with its envelope, the long Apartments block and
 * the Town centre's plaza and fountain. Low-poly, at this view's scale, on
 * the plot's footprint (`civicBuilding`); windows are glow parts, glass by
 * day and lit at night.
 */

const CREAM = 0xefe6d2;
const CREAM_DARK = 0xddd0b6;
const STONE = 0xd8cfbf;
const SLATE = 0x4f5f86;
const TEAL = 0x6fb8a6;
const GOLD = 0xd8a94c;
const BRICK = 0xb8674e;
const BRICK_DARK = 0x9c5541;
const DOOR = 0x3f4f73;
const RED = 0xc24b3a;
const ROOF_RED = 0xa94f3c;
const ENVELOPE = 0xfaf6ee;
const WATER = 0x6fb3c8;
const LEAF = 0x5e8a4a;
/** The Library's teal shingles (the prototype's #1f5a5c, lifted to read in daylight). */
const SHINGLE = 0x2f7472;
const SHINGLE_DARK = 0x2b6466;
const SAND = 0xe6d6b4;
const ROOF_GREY = 0x8f8f94;
/** Each Apartments block's band, as the prototype's harness colours. */
const BANDS = [0xd98c5f, 0x6f8fc9, 0x7fb07a];
const STOREYS = 4;
const STOREY = 0.8;
/**
 * The Apartments' long block over its two plots (spatial/islands.ts): four
 * storeys, the longest building in town as in the prototype.
 */
export const ISLES_APARTMENTS_BLOCK = { w: 6.8, h: 3.2, d: 2.4, dz: -0.2 };
const APARTMENTS = ISLES_APARTMENTS_BLOCK;
/** A window's light; dimmed to glass by day (islesGlow.ts). */
export const ISLES_WINDOW = 0xffd9a0;

/** A ridge along z: its triangular ends face front and back. */
function gable(width: number, height: number, length: number) {
  const g = new CylinderGeometry(1, 1, length, 3, 1);
  g.rotateX(-Math.PI / 2);
  g.scale(width / Math.sqrt(3), height / 1.5, 1);
  g.translate(0, height / 3, 0);
  return g;
}

/** A four-sided spire, square to the walls. */
function spire(width: number, height: number) {
  const g = new CylinderGeometry(0, width / Math.SQRT2, height, 4, 1);
  g.rotateY(Math.PI / 4);
  return g;
}

type Builder = {
  /** A lit part at (x, y, z) from the plot's centre and the floor. */
  add(
    geometry: BufferGeometry,
    colour: number,
    x: number,
    y: number,
    z: number,
    turn?: number,
  ): void;
  /** A window on a wall facing +z, its centre at (x, y, z). */
  window(w: number, h: number, x: number, y: number, z: number): void;
};

/**
 * Block letters five cells tall, each row's runs of "X" a box: a sign that
 * reads as lettering from the view's distance and merges into the town's
 * one mesh.
 */
const GLYPHS: Record<string, readonly string[]> = {
  W: ["X...X", "X...X", "X.X.X", "X.X.X", ".X.X."],
  A: [".X.", "X.X", "XXX", "X.X", "X.X"],
  R: ["XX.", "X.X", "XX.", "X.X", "X.X"],
  E: ["XXX", "X..", "XX.", "X..", "XXX"],
  H: ["X.X", "X.X", "XXX", "X.X", "X.X"],
  O: ["XXX", "X.X", "X.X", "X.X", "XXX"],
  U: ["X.X", "X.X", "X.X", "X.X", "XXX"],
  S: ["XXX", "X..", "XXX", "..X", "XXX"],
};

/** `text` in block letters of `cell` metres, centred at (0, y) on z. */
function letter(
  b: Builder,
  text: string,
  cell: number,
  y: number,
  z: number,
  colour: number,
) {
  const glyphs = [...text].map((char) => GLYPHS[char]!);
  const cells =
    glyphs.reduce((sum, glyph) => sum + glyph[0]!.length, 0) +
    glyphs.length -
    1;
  let left = (-cells * cell) / 2;
  for (const glyph of glyphs) {
    glyph.forEach((row, n) => {
      for (const run of row.matchAll(/X+/g)) {
        const width = run[0].length * cell;
        b.add(
          box(width, cell, 0.02),
          colour,
          left + run.index * cell + width / 2,
          y + (2 - n) * cell,
          z,
        );
      }
    });
    left += (glyph[0]!.length + 1) * cell;
  }
}

const BUILDINGS: Record<string, (b: Builder) => void> = {
  observatory(b) {
    b.add(box(2.6, 1.1, 2.2), CREAM, 0, 0.55, -0.1);
    b.add(box(2.75, 0.1, 2.35), CREAM_DARK, 0, 1.15, -0.1);
    b.add(new CylinderGeometry(0.8, 0.8, 0.5, 12), CREAM, 0, 1.45, -0.25);
    b.add(
      new SphereGeometry(0.82, 12, 5, 0, Math.PI * 2, 0, Math.PI / 2),
      TEAL,
      0,
      1.7,
      -0.25,
    );
    b.add(new CylinderGeometry(0.86, 0.86, 0.06, 12), GOLD, 0, 1.72, -0.25);
    b.add(new CylinderGeometry(0.03, 0.03, 0.32, 6), GOLD, 0, 2.66, -0.25);
    b.add(box(0.42, 0.75, 0.06), DOOR, 0, 0.38, 1.0);
    b.add(box(0.8, 0.08, 0.3), STONE, 0, 0.04, 1.2);
    for (const x of [-1.0, -0.55, 0.55, 1.0]) b.window(0.3, 0.45, x, 0.65, 1.0);
  },
  library(b) {
    // The prototype's Library: a stone hall under teal shingles, its
    // portico standing out in front under its own pediment.
    b.add(box(2.7, 0.2, 2.5), STONE, 0, 0.1, -0.05);
    for (let i = 0; i < 3; i++)
      b.add(
        box(1.9 - i * 0.12, 0.07, 0.28),
        STONE,
        0,
        0.035 + i * 0.07,
        1.32 - i * 0.14,
      );
    b.add(box(2.5, 1.15, 1.45), CREAM, 0, 0.77, -0.55);
    b.add(box(2.6, 0.1, 1.55), CREAM_DARK, 0, 1.39, -0.55);
    b.add(gable(1.65, 0.55, 2.7), SHINGLE, 0, 1.44, -0.55, Math.PI / 2);
    b.add(box(2.75, 0.07, 0.08), SHINGLE_DARK, 0, 2.0, -0.55);
    for (const x of [-0.72, -0.24, 0.24, 0.72]) {
      b.add(new CylinderGeometry(0.075, 0.09, 1.1, 8), CREAM, x, 0.75, 0.82);
      b.add(box(0.2, 0.06, 0.2), CREAM_DARK, x, 0.23, 0.82);
    }
    b.add(box(1.85, 0.16, 0.85), CREAM_DARK, 0, 1.38, 0.55);
    b.add(gable(1.85, 0.38, 0.85), CREAM, 0, 1.46, 0.55);
    const seal = new CylinderGeometry(0.12, 0.12, 0.03, 12);
    seal.rotateX(Math.PI / 2);
    b.add(seal, SHINGLE_DARK, 0, 1.6, 0.99);
    b.add(box(0.42, 0.78, 0.05), DOOR, 0, 0.6, 0.18);
    for (const x of [-1.05, 1.05]) b.window(0.26, 0.55, x, 0.85, 0.18);
  },
  university(b) {
    b.add(box(2.6, 1.05, 1.7), BRICK, 0, 0.525, -0.45);
    b.add(gable(1.8, 0.6, 2.7), SLATE, 0, 1.05, -0.45, Math.PI / 2);
    b.add(box(0.8, 2.2, 0.8), STONE, 0, 1.1, 0.5);
    b.add(box(0.9, 0.1, 0.9), CREAM_DARK, 0, 2.25, 0.5);
    b.add(spire(0.85, 0.8), SLATE, 0, 2.7, 0.5);
    const face = new CylinderGeometry(0.24, 0.24, 0.04, 12);
    face.rotateX(Math.PI / 2);
    b.add(face, ENVELOPE, 0, 1.85, 0.91);
    b.add(box(0.03, 0.17, 0.02), DOOR, 0, 1.91, 0.94);
    b.add(box(0.13, 0.03, 0.02), DOOR, 0.05, 1.85, 0.94);
    b.add(box(0.4, 0.7, 0.05), DOOR, 0, 0.35, 0.91);
    for (const x of [-0.95, 0.95]) b.window(0.3, 0.45, x, 0.6, 0.41);
    b.window(0.22, 0.35, 0, 1.35, 0.91);
  },
  warehouse(b) {
    // Its building stands at the back; the front of the plot is its yard.
    const z = -0.65;
    b.add(box(2.8, 1.3, 1.5), BRICK, 0, 0.65, z);
    b.add(gable(1.6, 0.5, 2.9), 0x6b6f73, 0, 1.3, z, Math.PI / 2);
    // The prototype's plate: WAREHOUSE in cream on navy.
    b.add(box(1.9, 0.36, 0.06), 0x243040, 0, 1.05, z + 0.78);
    letter(b, "WAREHOUSE", 0.042, 1.05, z + 0.815, ENVELOPE);
    b.add(box(1.96, 0.05, 0.08), GOLD, 0, 0.82, z + 0.78);
    b.add(box(1.1, 0.72, 0.05), 0x8a8f94, 0, 0.36, z + 0.77);
    for (const x of [-1.1, 1.1]) b.window(0.3, 0.3, x, 0.55, z + 0.77);
  },
  "post-office"(b) {
    b.add(box(2.3, 0.12, 1.9), RED, 0, 0.06, -0.1);
    b.add(box(2.2, 1.1, 1.8), CREAM, 0, 0.67, -0.1);
    b.add(gable(1.95, 0.65, 2.4), ROOF_RED, 0, 1.22, -0.1, Math.PI / 2);
    b.add(box(0.62, 0.42, 0.05), ENVELOPE, 0.3, 1.0, 0.83);
    const flap = box(0.3, 0.3, 0.04);
    flap.rotateZ(Math.PI / 4);
    b.add(flap, RED, 0.3, 1.2, 0.85);
    b.add(box(0.45, 0.75, 0.05), 0x4f7a5a, -0.45, 0.5, 0.83);
    b.add(new CylinderGeometry(0.12, 0.12, 0.45, 8), RED, 0.95, 0.22, 1.1);
    b.add(
      new SphereGeometry(0.12, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2),
      RED,
      0.95,
      0.45,
      1.1,
    );
    b.window(0.4, 0.38, 0.75, 0.6, 0.83);
  },
  apartments(b) {
    // The prototype's long Apartments: three sandstone blocks of four
    // storeys across two plots, a band of colour under each grey roof, a
    // navy door in the middle and a hedge along the front.
    const front = APARTMENTS.dz + APARTMENTS.d / 2;
    const top = APARTMENTS.h;
    b.add(
      box(APARTMENTS.w + 0.2, 0.12, APARTMENTS.d + 0.2),
      STONE,
      0,
      0.06,
      APARTMENTS.dz,
    );
    [-1, 0, 1].forEach((k, n) => {
      const x = k * 2.27;
      b.add(
        box(2.2, top, APARTMENTS.d),
        SAND,
        x,
        top / 2 + 0.06,
        APARTMENTS.dz,
      );
      for (let f = 1; f < STOREYS; f++)
        b.add(
          box(2.24, 0.06, APARTMENTS.d + 0.04),
          CREAM_DARK,
          x,
          0.06 + f * STOREY,
          APARTMENTS.dz,
        );
      b.add(
        box(2.32, 0.14, APARTMENTS.d + 0.12),
        ROOF_GREY,
        x,
        top + 0.13,
        APARTMENTS.dz,
      );
      b.add(box(2.2, 0.12, 0.05), BANDS[n]!, x, top - 0.06, front + 0.02);
      b.add(
        box(0.3, 0.38, 0.3),
        BRICK_DARK,
        x + 0.6,
        top + 0.39,
        APARTMENTS.dz - 0.5,
      );
      for (let f = 0; f < STOREYS; f++)
        for (const dx of [-0.66, 0, 0.66])
          if (k !== 0 || f > 0 || dx !== 0)
            b.window(0.36, 0.42, x + dx, 0.06 + f * STOREY + 0.42, front);
    });
    b.add(box(0.5, 0.62, 0.05), DOOR, 0, 0.37, front + 0.01);
    b.add(box(0.66, 0.08, 0.12), CREAM_DARK, 0, 0.72, front + 0.05);
    for (let i = 0; i < 7; i++) {
      const leaf = new SphereGeometry(0.2 + (i % 3) * 0.03, 6, 4);
      b.add(leaf, LEAF, -3 + i, 0.17, front + 0.35);
    }
  },
  "town-centre"(b) {
    b.add(new CylinderGeometry(1.5, 1.5, 0.04, 16), CREAM_DARK, 0, 0.02, 0);
    b.add(new CylinderGeometry(1.42, 1.42, 0.06, 16), STONE, 0, 0.05, 0);
    b.add(new CylinderGeometry(0.62, 0.66, 0.24, 12), STONE, 0, 0.2, 0);
    b.add(new CylinderGeometry(0.54, 0.54, 0.05, 12), WATER, 0, 0.3, 0);
    b.add(new CylinderGeometry(0.1, 0.12, 0.5, 8), STONE, 0, 0.55, 0);
    b.add(new CylinderGeometry(0.3, 0.12, 0.1, 10), STONE, 0, 0.83, 0);
    b.add(new CylinderGeometry(0.25, 0.25, 0.03, 10), WATER, 0, 0.88, 0);
    for (let k = 0; k < 4; k++) {
      const angle = Math.PI / 4 + (k * Math.PI) / 2;
      const x = Math.cos(angle) * 1.1;
      const z = Math.sin(angle) * 1.1;
      b.add(
        box(0.6, 0.06, 0.22),
        ISLES_PALETTE.bench,
        x,
        0.24,
        z,
        Math.PI / 2 - angle,
      );
    }
  },
};

/**
 * A civic place's building on its plot, standing on `y` (the floor of
 * `civicBuilding`). An unknown key stands as plain massing.
 */
export function islesCivicArt(
  plot: IslandPlot,
  y: number,
  massing: { w: number; h: number; d: number; dz: number },
): IslesDressing {
  const out: IslesDressing = { lit: [], glow: [] };
  const build = BUILDINGS[plot.key];
  if (!build) {
    out.lit.push(
      part(
        box(massing.w, massing.h, massing.d),
        ISLES_PALETTE.civicMassing,
        plot.x,
        y + massing.h / 2,
        plot.z + massing.dz,
      ),
    );
    return out;
  }
  build({
    add(geometry, colour, x, dy, z, turn = 0) {
      out.lit.push(
        part(geometry, colour, plot.x + x, y + dy, plot.z + z, false, turn),
      );
    },
    window(w, h, x, dy, z) {
      out.glow.push(
        part(
          box(w, h, 0.04),
          ISLES_WINDOW,
          plot.x + x,
          y + dy,
          plot.z + z + 0.01,
        ),
      );
    },
  });
  return out;
}
