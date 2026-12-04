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
    for (let i = 0; i < 3; i++)
      b.add(
        box(2.4 - i * 0.2, 0.08, 0.4),
        STONE,
        0,
        0.04 + i * 0.08,
        1.2 - i * 0.12,
      );
    b.add(box(2.6, 0.25, 2.2), STONE, 0, 0.125, -0.1);
    b.add(box(2.2, 1.15, 1.6), CREAM, 0, 0.82, -0.4);
    for (const x of [-0.9, -0.3, 0.3, 0.9])
      b.add(new CylinderGeometry(0.09, 0.1, 1.15, 8), CREAM, x, 0.82, 0.7);
    b.add(box(2.4, 0.18, 2.3), CREAM_DARK, 0, 1.49, -0.05);
    b.add(gable(2.4, 0.55, 2.3), SLATE, 0, 1.58, -0.05);
    b.add(box(0.42, 0.75, 0.05), DOOR, 0, 0.63, 0.41);
    for (const x of [-0.6, 0.6]) b.window(0.26, 0.5, x, 0.9, 0.41);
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
    b.add(box(1.9, 0.44, 0.06), 0x2f4a3a, 0, 1.05, z + 0.78);
    b.add(box(1.6, 0.2, 0.07), CREAM_DARK, 0, 1.05, z + 0.79);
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
    b.add(box(2.8, 2.2, 1.8), BRICK, 0, 1.1, -0.3);
    for (const y of [0.75, 1.48])
      b.add(box(2.9, 0.08, 1.9), BRICK_DARK, 0, y, -0.3);
    b.add(box(2.9, 0.12, 1.9), CREAM_DARK, 0, 2.26, -0.3);
    for (const x of [-0.9, 0, 0.9]) {
      for (const y of [0.78, 1.51]) {
        b.add(box(0.62, 0.06, 0.35), STONE, x, y, 0.78);
        b.add(box(0.62, 0.22, 0.04), CREAM_DARK, x, y + 0.13, 0.94);
      }
      for (const y of [0.42, 1.12, 1.85])
        if (x !== 0 || y > 0.5) b.window(0.4, 0.42, x, y, 0.61);
    }
    b.add(box(0.42, 0.65, 0.05), DOOR, 0, 0.33, 0.61);
    for (const x of [-0.8, 0.7]) b.add(box(0.5, 0.2, 0.4), LEAF, x, 2.42, -0.5);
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
