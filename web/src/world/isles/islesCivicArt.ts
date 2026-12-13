import {
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  IcosahedronGeometry,
  type Object3D,
  RingGeometry,
  SphereGeometry,
  TorusGeometry,
} from "three";
import { harnessColour } from "../../../../shared/harnessLabels";
import {
  ISLES_BUS_DEPOT,
  ISLES_TOWN_HALL,
  type IslandPlot,
} from "../spatial/islands";
import type { IslesDressing } from "./islesDressing";
import {
  gableGeo,
  glass,
  type IslesKit,
  IslesKit as Kit,
  lit,
} from "./islesKit";
import { ISLES_GROUND } from "./islesPlaces";
import {
  ISLES_SIGN_ROWS,
  type IslesSignFace,
  islesSignGrid,
  islesSignRects,
} from "./islesSignType";

/**
 * The civic places' buildings outside (world-view design D5, D8), ported
 * from the prototype's (docs/design/world-view/prototype.html: the Town
 * hall and Bus depot at `landmark('hall')` and `landmark('busdepot')`, the
 * square and its fountain, and each place's exterior beside its
 * `definePlace`) through the prototype kit (islesKit.ts), at half scale on
 * the home town's footprints (spatial/islands.ts `ISLES_HOME_TOWN`).
 *
 * Each place's building is a base that stays and a shell that opens: the
 * island draws both while the place is closed, and an open place's drawing
 * keeps the base and fades the shell (islesInPlaceMeshes.ts), as the
 * prototype's `shell` does. Windows are glow parts, glass by day and lit at
 * night. Lettered signs are block letters (`letters`), not textures, so a
 * building joins its island's meshes.
 */

/** A window's light; dimmed to glass by day (islesGlow.ts). */
export const ISLES_WINDOW = 0xffd8ba;

const WIN = glass(ISLES_WINDOW);
const IRON = lit("#39424b");

/** Block letters, five rows high: enough for the places' signs. */
const GLYPHS: Record<string, readonly string[]> = {
  A: [".X.", "X.X", "XXX", "X.X", "X.X"],
  B: ["XX.", "X.X", "XX.", "X.X", "XX."],
  C: [".XX", "X..", "X..", "X..", ".XX"],
  E: ["XXX", "X..", "XX.", "X..", "XXX"],
  F: ["XXX", "X..", "XX.", "X..", "X.."],
  H: ["X.X", "X.X", "XXX", "X.X", "X.X"],
  I: ["XXX", ".X.", ".X.", ".X.", "XXX"],
  L: ["X..", "X..", "X..", "X..", "XXX"],
  M: ["X...X", "XX.XX", "X.X.X", "X...X", "X...X"],
  N: ["X..X", "XX.X", "X.XX", "X..X", "X..X"],
  O: ["XXX", "X.X", "X.X", "X.X", "XXX"],
  P: ["XX.", "X.X", "XX.", "X..", "X.."],
  R: ["XX.", "X.X", "XX.", "X.X", "X.X"],
  S: [".XX", "X..", ".X.", "..X", "XX."],
  T: ["XXX", ".X.", ".X.", ".X.", ".X."],
  U: ["X.X", "X.X", "X.X", "X.X", "XXX"],
  V: ["X.X", "X.X", "X.X", "X.X", ".X."],
  W: ["X...X", "X...X", "X.X.X", "X.X.X", ".X.X."],
  Y: ["X.X", "X.X", ".X.", ".X.", ".X."],
  " ": ["..", "..", "..", "..", ".."],
};

/** `text` in block letters of `cell` units, centred on (x, y), facing +z at z. */
export function letters(
  k: IslesKit,
  text: string,
  cell: number,
  x: number,
  y: number,
  z: number,
  paint: ReturnType<typeof lit>,
  parent?: Object3D,
  face?: IslesSignFace,
) {
  const glyphs = [...text].map((char) => GLYPHS[char] ?? GLYPHS[" "]!);
  const cells =
    glyphs.reduce((sum, glyph) => sum + glyph[0]!.length, 0) +
    glyphs.length -
    1;
  // In the prototype's face where a canvas can draw it: five cells high,
  // as the block letters stand, and no wider than they are (their board).
  const grid = face ? islesSignGrid(text, face) : null;
  if (grid) {
    const size = Math.min(
      (cell * 5) / ISLES_SIGN_ROWS,
      (cells * cell) / grid[0]!.length,
    );
    const left = x - (grid[0]!.length * size) / 2;
    const top = y + (grid.length * size) / 2;
    for (const rect of islesSignRects(grid))
      k.box(
        rect.w * size,
        rect.h * size,
        cell * 0.4,
        paint,
        left + (rect.x + rect.w / 2) * size,
        top - (rect.y + rect.h / 2) * size,
        z,
        parent,
      );
    return;
  }
  let left = x - (cells * cell) / 2;
  for (const glyph of glyphs) {
    glyph.forEach((row, n) => {
      for (const run of row.matchAll(/X+/g)) {
        const width = run[0].length * cell;
        k.box(
          width,
          cell,
          cell * 0.4,
          paint,
          left + run.index * cell + width / 2,
          y + (2 - n) * cell,
          z,
          parent,
        );
      }
    });
    left += (glyph[0]!.length + 1) * cell;
  }
}

/** A building part: the base stays when its place opens, the shell opens. */
export type IslesCivicPart = "base" | "shell";
type Art = (
  k: IslesKit,
  part: IslesCivicPart,
  harnesses: readonly string[],
) => void;

/** The prototype's Library (`lbBase`, `lbShell`): a columned portico under a pediment. */
function library(k: IslesKit, part: IslesCivicPart) {
  const FL = 0.33;
  const WALL = 3.92;
  const stone = lit("#e9e1d0");
  const trim = lit("#f4ecd9");
  const teal = lit("#2b6466");
  const shingle = lit("#2f7472");
  if (part === "base") {
    k.box(10, 0.33, 6.5, lit("#d3c7af"), 0, 0.165, 0);
    k.box(9.4, 0.06, 4.8, lit("#b98a5e"), 0, 0.33, -0.5);
    for (let i = 0; i < 3; i++)
      k.box(
        4.8 - i * 0.3,
        0.11,
        0.4,
        trim,
        0,
        0.055 + i * 0.11,
        3.35 - i * 0.33,
      );
    for (const s of [-1, 1]) {
      k.cyl(0.05, 0.05, 1.3, 6, IRON, s * 2.75, 0.98, 3.0);
      k.sphere(0.14, glass("#ffe2a0"), s * 2.75, 1.7, 3.0);
      k.box(1.9, 0.42, 0.5, lit("#4f7a4a"), s * 3.9, 0.54, 2.75);
    }
    return;
  }
  k.box(9.4, 3.6, 4.8, stone, 0, FL + 1.8, -0.5);
  // The prototype's stone blocks on the front, behind its windows and door.
  k.courses(9.4, 3.4, 0, FL + 0.2, 1.904, undefined, "#cbbd9f", {
    course: 0.34,
    block: 0.94,
  });
  k.box(9.8, 0.26, 5.2, trim, 0, WALL + 0.13, -0.5);
  k.box(9.6, 0.2, 5, trim, 0, FL + 0.1, -0.5);
  const rh = 1.5;
  const half = 2.75;
  const ang = Math.atan2(rh, half);
  const len = Math.hypot(rh, half) + 0.1;
  k.mesh(gableGeo(9.6, 5.4, rh), stone, 0, WALL + 0.26, -0.5);
  for (const s of [-1, 1]) {
    const slope = k.grp(0, WALL + 0.26 + rh / 2 + 0.07, -0.5 + (s * half) / 2);
    slope.rotation.x = s * ang;
    k.box(10.1, 0.14, len, shingle, 0, 0, 0, slope);
    shingles(k, slope, 10.1, len, 0.07);
  }
  k.box(10.2, 0.16, 0.2, teal, 0, WALL + 0.28 + rh + 0.05, -0.5);
  for (let i = 0; i < 4; i++) {
    const x = -1.8 + i * 1.2;
    k.cyl(0.16, 0.19, 3.3, 14, trim, x, FL + 1.65, 2.45);
    k.box(0.48, 0.14, 0.48, trim, x, FL + 0.07, 2.45);
    k.box(0.46, 0.14, 0.46, trim, x, FL + 3.3, 2.45);
  }
  k.box(4.9, 0.5, 1.3, trim, 0, WALL + 0.05, 2.3);
  k.box(3.4, 0.34, 0.02, lit("#f7f2e6"), 0, WALL + 0.05, 2.96);
  letters(k, "LIBRARY", 0.05, 0, WALL + 0.05, 2.98, teal, undefined, "serif");
  k.mesh(gableGeo(1.3, 5.1, 1.1), trim, 0, WALL + 0.3, 2.3).rotation.y =
    Math.PI / 2;
  const em = k.grp(0, WALL + 0.72, 2.97);
  k.mesh(new CircleGeometry(0.34, 16), lit("#f7f2e6"), 0, 0, 0, em);
  k.mesh(new TorusGeometry(0.34, 0.05, 6, 16), teal, 0, 0, 0.01, em);
  k.box(0.3, 0.2, 0.03, lit("#b8473b"), -0.08, 0, 0.02, em);
  k.box(0.3, 0.2, 0.03, teal, 0.08, 0, 0.025, em);
  k.box(1.2, 2.1, 0.08, lit("#24494b"), 0, FL + 1.05, 1.92);
  k.box(1.2, 0.36, 0.06, WIN, 0, FL + 2.35, 1.93);
  for (const x of [-3.55, 3.55]) {
    k.box(1.0, 1.9, 0.06, WIN, x, FL + 1.65, 1.93);
    k.mesh(new CircleGeometry(0.5, 10, 0, Math.PI), WIN, x, FL + 2.6, 1.935);
    k.box(1.25, 0.12, 0.16, trim, x, FL + 0.66, 1.97);
    k.box(0.06, 2.3, 0.07, trim, x, FL + 1.8, 1.97);
  }
  for (const sx of [-1, 1])
    for (const z of [-2.0, -0.2])
      k.box(0.06, 1.7, 0.9, WIN, sx * 4.71, FL + 1.7, z);
}

/**
 * The prototype's teal shingles (`lbShingle`) on a roof slope `w` by `len`,
 * its face at `top` in the slope's frame: courses of tiles in turn light
 * and dark, each tile's joint offset by half a tile from the course above.
 */
function shingles(
  k: IslesKit,
  slope: Object3D,
  w: number,
  len: number,
  top: number,
) {
  const row = len / Math.round(len / 0.24);
  const tile = 0.42;
  const gap = lit("#1f5a5c");
  for (let r = 0; r * row < len - 0.01; r++) {
    const z = -len / 2 + row * (r + 0.5);
    k.box(
      w,
      0.012,
      row - 0.035,
      lit(r % 2 ? "#2a6b6b" : "#33797a"),
      0,
      top + 0.006,
      z,
      slope,
    );
    for (
      let x = -w / 2 + (r % 2 ? tile / 2 : tile);
      x < w / 2 - 0.05;
      x += tile
    )
      k.box(0.03, 0.016, row - 0.035, gap, x, top + 0.008, z, slope);
  }
}

/** The prototype's Observatory: a green dome with its slit on a stone drum over a hall. */
function observatory(k: IslesKit, part: IslesCivicPart) {
  const FL = 0.27;
  const CEIL = 3.35;
  const TB = CEIL + 0.12;
  const TT = 6.75;
  const cream = lit("#efe6d2");
  const creamD = lit("#ddd0b6");
  const slate = lit("#4f5f86");
  const teal = lit("#6fb8a6");
  const gold = lit("#d8a94c");
  if (part === "base") {
    k.box(10, 0.27, 6.4, lit("#d8cfbf"), 0, 0.135, 0);
    for (let i = 0; i < 3; i++)
      k.box(
        2.2 - i * 0.3,
        0.12,
        0.5,
        lit("#d3c9b5"),
        0,
        0.2 + i * 0.1,
        3.2 - i * 0.2,
      );
    return;
  }
  k.box(9.4, CEIL - 0.1, 4.8, cream, 0, FL + (CEIL - 0.1) / 2 - 0.1, -0.2);
  for (const x of [-4.6, 4.6])
    k.box(0.32, CEIL, 5, creamD, x, FL + CEIL / 2 - 0.15, -0.2);
  k.box(9.8, 0.2, 5.2, creamD, 0, CEIL + 0.08, -0.2);
  for (const s of [-1, 1])
    k.mesh(gableGeo(3.3, 5.2, 0.9), slate, s * 3.25, CEIL + 0.18, -0.2);
  k.box(3.4, TT - TB, 3.2, cream, 0, TB + (TT - TB) / 2, -0.4);
  k.box(3.7, 0.2, 3.5, creamD, 0, TT, -0.4);
  const dome = k.grp(0, TT + 0.08, -0.4);
  k.mesh(
    new SphereGeometry(1.62, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2),
    teal,
    0,
    0,
    0,
    dome,
  );
  k.mesh(
    new SphereGeometry(1.64, 4, 8, Math.PI / 2 - 0.16, 0.32, 0, Math.PI / 2),
    lit("#0d1636"),
    0,
    0,
    0,
    dome,
  );
  k.mesh(
    new TorusGeometry(1.66, 0.07, 6, 16),
    gold,
    0,
    0.02,
    0,
    dome,
  ).rotation.x = Math.PI / 2;
  k.cyl(0.05, 0.05, 0.4, 6, gold, 0, 1.62 + 0.15, 0, dome);
  k.box(1, 1.9, 0.1, lit("#3f4f73"), 0, FL + 0.95, 2.22);
  k.box(1.4, 0.14, 0.5, creamD, 0, FL + 1.98, 2.3);
  for (const x of [-3.3, -2, 2, 3.3])
    k.box(0.7, 1.3, 0.08, WIN, x, FL + 1.6, 2.23);
  for (const y of [4.2, 5.4]) k.box(0.45, 0.7, 0.08, WIN, 0, y, 1.23);
}

/** The prototype's University: a clock tower over a long hall with arched windows. */
function university(k: IslesKit, part: IslesCivicPart) {
  const CEIL = 3.6;
  const stone = lit("#efe3c8");
  const stoneD = lit("#dccdab");
  const slate = lit("#4a5878");
  const gold = lit("#d4a142");
  const crimson = lit("#7a2633");
  const win = glass("#ffd9a0");
  if (part === "base") {
    k.box(16.3, 0.27, 6.3, lit("#d8cfbf"), 0, 0.135, 0);
    for (let i = 0; i < 3; i++)
      k.box(
        5.2 - i * 0.3,
        0.12,
        0.45,
        lit("#d3c9b5"),
        0,
        0.06 + i * 0.12,
        3.75 - i * 0.3,
      );
    return;
  }
  k.box(15, CEIL - 0.1, 4.6, stone, 0, (CEIL + 0.17) / 2, -0.3);
  for (const x of [-7.4, -2.5, 2.5, 7.4])
    k.box(0.45, CEIL + 0.1, 4.8, stoneD, x, (CEIL + 0.37) / 2, -0.3);
  k.box(15.6, 0.25, 5, stoneD, 0, CEIL + 0.1, -0.3);
  k.mesh(gableGeo(15.4, 5, 1.5), slate, 0, CEIL + 0.2, -0.3);
  for (const x of [-5.6, -4, 4, 5.6]) {
    k.box(0.8, 1.5, 0.08, win, x, 1.8, 1.96);
    k.mesh(new CircleGeometry(0.4, 8, 0, Math.PI), win, x, 2.55, 1.965);
  }
  k.box(5, 0.3, 1.6, stoneD, 0, 0.42, 2.5);
  for (let i = 0; i < 4; i++)
    k.cyl(0.17, 0.19, 2.9, 12, lit("#f6f1e8"), -1.65 + i * 1.1, 2.0, 2.9);
  k.box(5.2, 0.3, 1.4, stoneD, 0, 3.5, 2.7);
  k.mesh(gableGeo(5.4, 1.5, 0.8), lit("#f3ede2"), 0, 3.65, 2.7);
  k.box(1.4, 2.1, 0.1, lit("#4a3426"), 0, 1.3, 1.97);
  for (const x of [-3.2, 3.2]) {
    k.box(0.6, 1.6, 0.04, crimson, x, 2.2, 1.98);
    k.box(0.3, 0.3, 0.03, gold, x, 2.4, 2.0);
  }
  // The clock tower.
  const t = k.grp(0, CEIL + 0.2, -0.6);
  k.box(2.6, 3.8, 2.2, stone, 0, 1.9, 0, t);
  k.box(2.9, 0.22, 2.5, stoneD, 0, 3.85, 0, t);
  k.mesh(new CircleGeometry(0.72, 16), glass("#ffe7b0"), 0, 2.55, 1.11, t);
  k.mesh(new TorusGeometry(0.74, 0.06, 6, 16), gold, 0, 2.55, 1.12, t);
  k.box(0.06, 0.4, 0.02, lit("#2e3439"), 0, 2.72, 1.15, t);
  k.box(0.04, 0.58, 0.02, lit("#2e3439"), 0.12, 2.6, 1.16, t).rotation.z = -1.2;
  for (const x of [-0.55, 0.55]) k.box(0.36, 1.0, 0.06, win, x, 0.9, 1.11, t);
  k.box(0.5, 1.2, 0.06, win, 0, 1.0, 1.11, t);
  k.box(2.0, 1.2, 1.7, stone, 0, 4.55, 0, t);
  for (const x of [-0.6, 0.6])
    k.box(0.38, 0.8, 0.06, lit("#2a2f3a"), x, 4.55, 0.86, t);
  k.mesh(new ConeGeometry(1.35, 1.8, 4), slate, 0, 6.05, 0, t).rotation.y =
    Math.PI / 4;
  k.cyl(0.03, 0.03, 1.1, 5, IRON, 0, 7.4, 0, t);
  k.box(0.5, 0.3, 0.02, crimson, 0.26, 7.75, 0, t);
}

/**
 * The prototype's envelope clock (its `clockTex`): a cream disc of radius
 * `r` with a brown rim and a red envelope drawn on it, facing +z at `y`,
 * `z` in `parent`. The Post office's gable and its inside wall carry it.
 */
export function envelopeClock(
  k: IslesKit,
  y: number,
  z: number,
  r: number,
  parent?: Object3D,
) {
  const px = r / 64;
  const at = k.grp(0, y, z, parent);
  k.mesh(new CircleGeometry(r, 24), lit("#f7f1e2"), 0, 0, 0, at);
  k.mesh(
    new RingGeometry(56 * px, 62 * px, 24),
    lit("#6e4a30"),
    0,
    0,
    0.004,
    at,
  );
  const red = lit("#7a2633");
  const line = 5 * px;
  for (const y of [22, -22])
    k.box(68 * px + line, line, 0.008, red, 0, y * px, 0.006, at);
  for (const x of [-34, 34])
    k.box(line, 44 * px, 0.008, red, x * px, 0, 0.006, at);
  // The flap: from the top corners to a point below the middle.
  const run = Math.hypot(34, 28) * px;
  for (const side of [-1, 1])
    k.box(run, line, 0.008, red, side * 17 * px, 8 * px, 0.007, at).rotation.z =
      side * Math.atan2(28, 34);
  return at;
}

/** The prototype's Post office: a brick front lettered POST OFFICE, its envelope sign and post box. */
function postOffice(k: IslesKit, part: IslesCivicPart) {
  const FL = 0.27;
  const WH = 3.4;
  const BZ = -3.0;
  const FZ = 0.9;
  const cream = lit("#f3ead6");
  const red = lit("#c8322a");
  if (part === "base") {
    k.box(9.4, 0.24, 6.6, lit("#d9c9a8"), 0, 0.12, 0);
    // The red post box by the door, and letters waiting on the step.
    k.cyl(0.24, 0.24, 1.0, 12, red, 3.5, 0.5, FZ + 1.4);
    k.mesh(
      new SphereGeometry(0.24, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2),
      red,
      3.5,
      1.0,
      FZ + 1.4,
    );
    k.box(0.22, 0.04, 0.05, lit("#2a1a18"), 3.5, 0.78, FZ + 1.63);
    // A bicycle against the front.
    const bike = k.grp(-4.2, 0, FZ + 0.8);
    for (const x of [-0.45, 0.45])
      k.mesh(
        new TorusGeometry(0.3, 0.035, 4, 12),
        lit("#2b2f36"),
        x,
        0.32,
        0,
        bike,
      );
    k.box(0.9, 0.05, 0.05, lit("#2f6b8a"), 0, 0.5, 0, bike).rotation.z = 0.2;
    k.box(0.05, 0.4, 0.05, lit("#2f6b8a"), 0.25, 0.6, 0, bike);
    k.box(0.3, 0.06, 0.12, lit("#3a2a22"), -0.2, 0.72, 0, bike);
    return;
  }
  k.box(8.2, WH - 0.1, 3.9, lit("#b5583f"), 0, (WH + 0.3) / 2, BZ + 1.95);
  for (const x of [-4.1, 4.1])
    k.box(0.3, WH + 0.1, 4.1, lit("#9a3f2e"), x, (WH + 0.4) / 2, BZ + 1.95);
  // The front's brick courses, under its windows, door and sign.
  k.courses(8.2, WH - 0.1, 0, 0.3, FZ + 0.004);
  k.box(8.6, 0.3, 4.3, cream, 0, WH + 0.25, BZ + 1.95);
  k.mesh(gableGeo(8.6, 4.4, 1.6), lit("#4d5a6e"), 0, WH + 0.38, BZ + 1.95);
  // The prototype's green sign band, lettered in cream.
  k.box(8.0, 0.5, 0.1, lit("#2f6b45"), 0, WH - 0.15, FZ + 0.02);
  letters(
    k,
    "POST OFFICE",
    0.065,
    0,
    WH - 0.15,
    FZ + 0.08,
    lit("#f3ead6"),
    undefined,
    "caps",
  );
  k.box(1.2, 2.0, 0.1, lit("#2f6b45"), 0, FL + 1.0, FZ + 0.01);
  for (const x of [-2.75, 2.75]) {
    k.box(1.6, 1.6, 0.08, WIN, x, 1.75, FZ + 0.01);
    k.box(1.8, 0.1, 0.16, cream, x, 2.6, FZ + 0.05);
  }
  // The envelope clock in the gable.
  envelopeClock(k, WH + 0.95, BZ + 1.95 + 2.21, 0.5);
}

/** The prototype's Apartments (`apBody`, `apShell`): a lobby and a block per harness. */
function apartments(
  k: IslesKit,
  part: IslesCivicPart,
  harnesses: readonly string[],
) {
  const GH = 1.8;
  const FH = 1.8;
  const BW = 4.3;
  const FW = 1.43;
  const ZB = 1.0;
  const ZF = 2.2;
  const LW = 3.4;
  const LX = -9.05;
  const bx = (b: number) => -5.0 + b * 4.5;
  const floorY = (f: number) => GH + f * FH + 0.06;
  const sand = lit("#e2cfa8");
  const trim = lit("#f3ead6");
  const roof = lit("#8f8f94");
  const roofD = lit("#6c6e74");
  const navy = lit("#243a63");
  const blocks = harnesses.length ? harnesses : [""];
  const top = GH + 2 * FH;
  if (part === "base") {
    k.box(21.8, 0.2, 4.9, lit("#cdbd9c"), -0.05, 0.1, 0);
    k.box(LW, 3.4, ZB + 2.2, sand, LX, 0.2 + 1.7, (ZB - 2.2) / 2);
    for (const s of [-1, 1])
      k.box(0.16, 3.4, 4.4, sand, LX + s * (LW / 2 - 0.08), 1.9, 0);
    k.box(LW + 0.2, 0.16, 4.6, trim, LX, 3.66, 0);
    k.mesh(gableGeo(4.6, LW + 0.5, 1.25), roof, LX, 3.74, 0).rotation.y =
      Math.PI / 2;
    k.mesh(gableGeo(0.1, LW - 0.1, 1.05), trim, LX, 3.76, 2.31).rotation.y =
      Math.PI / 2;
    k.box(2.6, 0.46, 0.06, lit("#2f6b45"), LX, 4.18, 2.36);
    letters(
      k,
      "APARTMENTS",
      0.045,
      LX,
      4.18,
      2.4,
      lit("#f6eed6"),
      undefined,
      "serif",
    );
    blocks.forEach((harness, b) => {
      const x = bx(b);
      const colour = lit(harness ? harnessColour(harness) : "#9aa0a6");
      k.box(
        BW,
        top - 0.2,
        ZB + 2.2,
        sand,
        x,
        0.2 + (top - 0.2) / 2,
        (ZB - 2.2) / 2,
      );
      for (const s of [-1, 1])
        k.box(
          0.16,
          top - 0.2,
          4.4,
          sand,
          x + s * (BW / 2 - 0.08),
          0.2 + (top - 0.2) / 2,
          0,
        );
      for (let f = 0; f < 2; f++) k.box(BW, 0.12, 4.4, trim, x, GH + f * FH, 0);
      const r = k.grp(x, top, 0);
      k.box(BW + 0.2, 0.22, 4.6, roof, 0, 0.11, 0, r);
      k.box(BW + 0.3, 0.12, 0.16, roofD, 0, 0.28, 2.25, r);
      k.box(0.5, 0.7, 0.5, lit("#8a5a44"), BW / 2 - 0.7, 0.55, -1.2, r);
      k.box(0.58, 0.08, 0.58, roofD, BW / 2 - 0.7, 0.92, -1.2, r);
      k.cyl(0.02, 0.02, 0.9, 5, IRON, -BW / 2 + 0.4, 0.65, 1.6, r);
      k.box(0.36, 0.22, 0.02, colour, -BW / 2 + 0.58, 0.98, 1.6, r);
    });
    for (let i = 0; i < 9; i++)
      k.mesh(
        new IcosahedronGeometry(0.32 + (i % 3) * 0.06, 0),
        lit("#5f8f55"),
        -10.4 + i * 2.5 + (i % 2) * 0.4,
        0.32,
        2.75,
      );
    return;
  }
  k.box(LW, 3.4, 0.1, sand, LX, 1.9, ZF + 0.05);
  sandstone(k, LW, 3.2, LX, 0.3, ZF + 0.104);
  k.box(1.0, 1.7, 0.06, navy, LX, 1.05, ZF + 0.11);
  k.box(1.2, 0.14, 0.08, trim, LX, 1.96, ZF + 0.12);
  for (const sx of [-1, 1]) {
    k.box(0.5, 0.8, 0.05, WIN, LX + sx * 1.05, 2.4, ZF + 0.11);
    k.box(0.6, 0.08, 0.1, trim, LX + sx * 1.05, 1.98, ZF + 0.13);
  }
  blocks.forEach((harness, b) => {
    const x = bx(b);
    const colour = harness ? harnessColour(harness) : "#9aa0a6";
    k.box(BW, top - 0.2, 0.1, sand, x, 0.2 + (top - 0.2) / 2, ZF + 0.05);
    sandstone(k, BW, top - 0.4, x, 0.3, ZF + 0.104);
    k.box(1.0, 1.25, 0.06, navy, x, 0.82, ZF + 0.11);
    k.box(1.2, 0.16, 0.08, lit(colour), x, 1.52, ZF + 0.12);
    for (let f = 0; f < 2; f++)
      for (let n = 0; n < 3; n++) {
        k.box(
          0.56,
          0.74,
          0.05,
          WIN,
          x + (n - 1) * FW,
          floorY(f) + 0.95,
          ZF + 0.11,
        );
        k.box(
          0.66,
          0.07,
          0.1,
          trim,
          x + (n - 1) * FW,
          floorY(f) + 0.55,
          ZF + 0.13,
        );
      }
    for (let f = 0; f < 2; f++)
      k.box(BW, 0.1, 0.14, trim, x, GH + f * FH, ZF + 0.1);
    k.box(BW, 0.18, 0.16, lit(colour), x, top - 0.12, ZF + 0.12);
    for (const sx of [-1, 1])
      k.box(
        0.14,
        top - 0.2,
        0.14,
        lit(tint(colour)),
        x + sx * (BW / 2 - 0.07),
        0.2 + (top - 0.2) / 2,
        ZF + 0.12,
      );
  });
}

/** The prototype's sandstone blocks (`apSand`) on a front, behind its windows. */
function sandstone(
  k: IslesKit,
  w: number,
  h: number,
  x: number,
  y0: number,
  z: number,
) {
  k.courses(w, h, x, y0, z, undefined, "#cdb68c", {
    course: 0.38,
    block: 0.86,
  });
}

/** A harness's pale tint (the prototype's `tint`): its colour toward cream. */
const tint = (colour: string) =>
  `#${new Color(colour).lerp(new Color("#f6efe2"), 0.7).getHexString()}`;

/** The prototype's Warehouse (`whExt`): a brick hall with roller doors and its lettered board. */
function warehouse(k: IslesKit, part: IslesCivicPart) {
  const H = 3.6;
  const TOP = 0.26 + H;
  const brick = lit("#b0573f");
  const trim = lit("#efe7da");
  const roofM = lit("#8f979e");
  const run = 3.35;
  const rise = 1.45;
  const a = Math.atan2(rise, run);
  const L = Math.hypot(run, rise) + 0.05;
  const win = glass("#ffe2a8");
  if (part === "base") {
    k.box(12.4, 0.26, 7, lit("#cfc5b4"), 0, 0.13, 0.2);
    k.box(11.6, H, 0.24, brick, 0, 0.26 + H / 2, -2.9);
    for (const s of [-1, 1])
      k.box(0.24, H, 5.8, brick, s * 5.68, 0.26 + H / 2, -0.1);
    k.box(11.2, 0.02, 5.5, lit("#9ea3a6"), 0, 0.27, -0.1);
    for (let i = 0; i < 6; i++) {
      const x = -4.83 + i * 1.933;
      k.box(1.05, 0.62, 0.06, win, x, 3.12, -2.76);
      k.box(1.15, 0.07, 0.12, trim, x, 2.78, -2.74);
    }
    k.cyl(0.24, 0.24, 0.9, 10, lit("#c0392b"), 6.25, 0.6, -1.6);
    k.mesh(
      new SphereGeometry(0.24, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2),
      lit("#c0392b"),
      6.25,
      1.05,
      -1.6,
    );
    return;
  }
  // The roof's back slope, gables, ridge and the WAREHOUSE board on it, in
  // the shell: an open Warehouse shows its floors from above, as the
  // prototype lifts its roof away.
  k.box(
    12.6,
    0.1,
    L,
    roofM,
    0,
    TOP + rise / 2 + 0.04,
    -0.1 - run / 2,
  ).rotation.x = -a;
  for (const s of [-1, 1])
    k.mesh(gableGeo(0.24, 5.8, rise), brick, s * 5.68, TOP, -0.1);
  k.box(12.7, 0.14, 0.22, lit("#6c757c"), 0, TOP + rise + 0.04, -0.1);
  k.box(5.4, 1.05, 0.16, lit("#1c2531"), 0, TOP + rise + 0.62, -0.1);
  for (const s of [-1, 1])
    k.box(0.12, 0.5, 0.12, IRON, s * 2.2, TOP + rise + 0.1, -0.1);
  letters(
    k,
    "WAREHOUSE",
    0.13,
    0,
    TOP + rise + 0.62,
    0.0,
    lit("#f3ecdf"),
    undefined,
    "sans",
  );
  k.box(0.8, 0.5, 0.8, lit("#7d868e"), 3.6, TOP + rise - 0.15, -1.4);
  k.box(11.6, H, 0.24, brick, 0, 0.26 + H / 2, 2.7);
  for (let i = 0; i < 6; i++) {
    const x = -4.83 + i * 1.933;
    k.box(1.05, 0.62, 0.06, win, x, 3.12, 2.84);
    k.box(1.15, 0.07, 0.12, trim, x, 2.78, 2.86);
  }
  for (const x of [-3.6, 0, 3.6]) {
    k.box(2.5, 2.2, 0.1, lit("#8b98a3"), x, 1.37, 2.86);
    for (let i = 0; i < 6; i++)
      k.box(2.5, 0.03, 0.12, lit("#6e7b86"), x, 0.45 + i * 0.36, 2.9);
    k.box(2.8, 0.14, 0.3, trim, x, 2.54, 2.92);
  }
  k.box(11.8, 0.12, 0.3, trim, 0, 2.66, 2.88);
  k.box(
    12.6,
    0.1,
    L,
    roofM,
    0,
    TOP + rise / 2 + 0.04,
    -0.1 + run / 2,
  ).rotation.x = a;
}

/**
 * The prototype's square (`SQ`) and fountain, its café tables (`tables`,
 * where the prototype's quiet agents sit) and benches where they leave room.
 * Dressing only: a figure stands for an agent, never for scenery.
 */
function townCentre(k: IslesKit, part: IslesCivicPart) {
  if (part === "shell") return;
  const stone = lit("#d7cdbd");
  const edge = lit("#c9bfae");
  k.cyl(5.4, 5.55, 0.09, 32, lit("#e6ddce"), 0, 0.045, 0);
  for (const r of [5.4, 3.9, 2.4])
    k.mesh(
      new TorusGeometry(r, r === 5.4 ? 0.07 : 0.03, 4, 32),
      edge,
      0,
      0.095,
      0,
    ).rotation.x = Math.PI / 2;
  k.cyl(1.45, 1.55, 0.5, 16, stone, 0, 0.3, 0);
  k.cyl(1.28, 1.28, 0.05, 16, lit("#7cc3cf"), 0, 0.53, 0);
  k.cyl(0.22, 0.3, 1.1, 10, stone, 0, 0.9, 0);
  k.cyl(0.55, 0.2, 0.18, 12, stone, 0, 1.45, 0);
  k.sphere(0.16, lit("#d5f1f5"), 0, 1.62, 0);
  // The benches at the front and the back; the café and its tables take
  // the other places.
  for (const degrees of ISLES_SQUARE.benches) {
    const angle = (degrees * Math.PI) / 180;
    const bench = k.grp(
      Math.cos(angle) * ISLES_SQUARE.benchRing,
      0,
      Math.sin(angle) * ISLES_SQUARE.benchRing,
      undefined,
      // Facing the fountain, its back to the square's edge (item 11).
      -Math.PI / 2 - angle,
    );
    k.box(1.4, 0.08, 0.42, lit("#9a7451"), 0, 0.46, 0, bench);
    k.box(1.4, 0.36, 0.08, lit("#9a7451"), 0, 0.68, -0.2, bench);
    for (const x of [-0.6, 0.6])
      k.box(0.08, 0.44, 0.4, IRON, x, 0.22, 0, bench);
  }
  cafeTables(k);
  cafe(k);
}

/**
 * The prototype's café on the square's rear left (`landmark('cafe')`): a
 * cream kiosk with a teal roof, a teal-and-cream striped awning over its
 * counter and a lit window.
 */
function cafe(k: IslesKit) {
  const g = k.grp(
    ISLES_SQUARE.cafe.x,
    0,
    ISLES_SQUARE.cafe.z,
    undefined,
    Math.PI / 4,
  );
  k.box(2.6, 2.1, 1.8, lit("#f3ede3"), 0, 1.05, 0, g);
  k.box(2.9, 0.18, 2.1, lit("#2f5d61"), 0, 2.2, 0, g);
  for (let i = 0; i < 7; i++)
    k.box(
      0.42,
      0.06,
      1.1,
      lit(i % 2 ? "#f4efe6" : "#2c6b70"),
      -1.26 + i * 0.42,
      1.75,
      1.35,
      g,
    ).rotation.x = 0.38;
  k.box(2.2, 0.9, 0.3, lit("#c79a6a"), 0, 0.45, 1.05, g);
  k.box(1.8, 0.7, 0.05, WIN, 0, 1.3, 0.92, g);
}

/**
 * The square's furniture, in the prototype's units from its centre: its
 * café tables (`tables('studio', …)`, a stool either side, this far out),
 * its benches' angles and ring, the fountain's basin and the café. The
 * lounge seats World's quiet agents on them (islesLounge.ts).
 */
export const ISLES_SQUARE = {
  radius: 5.4,
  tables: [
    [-2.9, 3],
    [2.9, 3],
    [3.5, -1.8],
    [-3.9, 0.8],
  ],
  stool: 0.72,
  benches: [90, 270],
  benchRing: 4.3,
  basin: 1.55,
  cafe: { x: -3.5, z: -3.1 },
} as const;
const CAFE_TABLES = ISLES_SQUARE.tables;

/**
 * A café table's two stools, in the prototype's units from the square's
 * centre: side by side on its far side from the fountain, facing it across
 * the table (owner try 6, item 11), `face` the way they face.
 */
export function islesCafeStools(x: number, z: number) {
  const out = Math.hypot(x, z) || 1;
  const u = { x: x / out, z: z / out };
  const face = Math.atan2(-u.z, -u.x);
  return [-0.36, 0.36].map((t) => ({
    x: x + u.x * ISLES_SQUARE.stool - u.z * t,
    z: z + u.z * ISLES_SQUARE.stool + u.x * t,
    face,
  }));
}
const PARASOLS = ["#2c6b70", "#e6d7b2", "#b9654c", "#55698a"];

/** A round table under a parasol, its stools on its far side from the fountain. */
function cafeTables(k: IslesKit) {
  const top = lit("#f4efe6");
  const pole = lit("#3d4650");
  const stool = lit("#c9a57d");
  CAFE_TABLES.forEach(([x, z], i) => {
    const t = k.grp(x, 0, z);
    k.cyl(0.38, 0.38, 0.05, 16, top, 0, 0.62, 0, t);
    k.cyl(0.04, 0.06, 0.6, 6, pole, 0, 0.31, 0, t);
    k.cyl(0.02, 0.02, 1.9, 6, pole, 0, 1.1, 0, t);
    k.mesh(
      new ConeGeometry(1.05, 0.42, 8),
      lit(PARASOLS[i % PARASOLS.length] ?? "#2c6b70"),
      0,
      2.05,
      0,
      t,
    );
    for (const one of islesCafeStools(x, z))
      k.box(0.3, 0.3, 0.3, stool, one.x - x, 0.15, one.z - z, t);
  });
}

/** The prototype's Town hall: columns, a pediment, a clock and a copper dome. */
function townHall(k: IslesKit) {
  const plaster = lit("#f1ebe0");
  const slate = lit("#5d6875");
  k.box(10.4, 0.4, 6.8, lit("#d6ccba"), 0, 0.2, 0);
  k.box(9.4, 3.2, 5.4, plaster, 0, 2, -0.2);
  for (const x of [-4.3, 4.3])
    k.box(1.6, 3.8, 5.8, lit("#ebe3d6"), x, 2.3, -0.2);
  k.box(5.2, 0.3, 1.8, lit("#e3dacb"), 0, 0.55, 3.1);
  for (let i = 0; i < 6; i++)
    k.cyl(0.17, 0.19, 2.7, 12, lit("#f6f1e8"), -2.1 + i * 0.84, 2.05, 3.5);
  k.box(5.6, 0.32, 2.2, lit("#ece4d6"), 0, 3.56, 3.1);
  k.mesh(gableGeo(1.9, 5.8, 0.95), lit("#f3ede2"), 0, 3.72, 3.1).rotation.y =
    Math.PI / 2;
  for (let i = 0; i < 4; i++)
    k.box(
      5.6 - i * 0.2,
      0.14,
      0.45,
      lit("#d9cfbf"),
      0,
      0.07 + i * 0.14,
      4.6 + 0.45 * (3 - i) - 0.9,
    );
  k.box(9.8, 0.3, 5.8, slate, 0, 3.75, -0.2);
  k.box(2.4, 2.6, 2.4, plaster, 0, 5.2, -0.6);
  k.box(2.7, 0.25, 2.7, lit("#e3dacb"), 0, 6.55, -0.6);
  k.mesh(
    new SphereGeometry(1.15, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2),
    lit("#7fae9d"),
    0,
    6.65,
    -0.6,
  );
  k.cyl(0.04, 0.04, 0.9, 6, lit("#3d4650"), 0, 8.1, -0.6);
  k.mesh(new CircleGeometry(0.62, 16), glass("#ffe7b0"), 0, 5.35, 0.61);
  k.box(0.06, 0.34, 0.02, lit("#2e3439"), 0, 5.5, 0.63);
  k.box(0.04, 0.5, 0.02, lit("#2e3439"), 0.2, 5.4, 0.64).rotation.z = -1.3;
  for (const x of [-3.2, -1.6, 1.6, 3.2])
    k.box(0.6, 1.2, 0.08, WIN, x, 2.2, 2.52);
  for (const x of [-4.3, 4.3]) {
    k.cyl(0.04, 0.04, 2, 6, lit("#3d4650"), x, 5.2, 2.2);
    k.box(0.8, 0.5, 0.03, lit("#2c6b70"), x + 0.42, 5.9, 2.2);
  }
}

/** The prototype's Bus depot: a red shed with an arched roof, its roundel and the red bus. */
function busDepot(k: IslesKit) {
  k.box(7.6, 0.24, 6.4, lit("#cfc5b4"), 0, 0.12, 0);
  k.box(7, 3.4, 5.6, lit("#a8473b"), 0, 1.9, -0.1);
  const arch = k.mesh(
    new CylinderGeometry(3.6, 3.6, 5.8, 12, 1, false, -Math.PI / 2, Math.PI),
    lit("#4a5561"),
    0,
    3.55,
    -0.1,
  );
  arch.rotation.set(0, Math.PI / 2, Math.PI / 2);
  arch.scale.set(1, 1, 0.32);
  k.box(3.4, 2.6, 0.12, lit("#2f3439"), 0, 1.5, 2.75);
  k.box(4.2, 0.55, 0.1, lit("#f4efe6"), 0, 3.05, 2.76);
  letters(k, "BUS", 0.07, -0.4, 3.05, 2.82, lit("#1f3d8a"), undefined, "sans");
  const roundel = k.grp(2.9, 3.05, 2.82);
  k.mesh(
    new TorusGeometry(0.34, 0.09, 6, 16),
    lit("#c8322a"),
    0,
    0,
    0,
    roundel,
  );
  k.box(0.9, 0.18, 0.05, lit("#1f3d8a"), 0, 0, 0.04, roundel);
  // The bin bus itself parks along its front, in the bay at the door
  // (islesBus.ts DEPOT_BAY), so the art draws none.
}

/** Each place's art and where its prototype origin stands from its footprint's centre, in metres. */
const ART: Record<string, { art: Art; dz: number }> = {
  library: { art: library, dz: 0 },
  observatory: { art: observatory, dz: 0 },
  university: { art: university, dz: -0.05 },
  "post-office": { art: postOffice, dz: 0 },
  apartments: { art: apartments, dz: 0 },
  warehouse: { art: warehouse, dz: -1.05 },
  "town-centre": { art: townCentre, dz: 0 },
};

/**
 * A civic place's building on its plot (`parts`: the base, the shell or
 * both), in island metres, in `out`. `harnesses` are the Apartments'
 * blocks in World's published order (useApartmentCounts).
 */
export function islesCivicArt(
  plot: IslandPlot,
  out: IslesDressing,
  options: {
    grey?: boolean;
    harnesses?: readonly string[];
    parts?: readonly IslesCivicPart[];
    /** Where the plot's centre stands; the island's frame by default. */
    origin?: { x: number; y: number; z: number };
  } = {},
) {
  const entry = ART[plot.key];
  if (!entry) return out;
  const origin = options.origin ?? { x: plot.x, y: ISLES_GROUND, z: plot.z };
  for (const part of options.parts ?? (["base", "shell"] as const)) {
    const kit = new Kit();
    entry.art(kit, part, options.harnesses ?? []);
    kit.bake(
      out,
      { x: origin.x, y: origin.y, z: origin.z + entry.dz },
      { grey: options.grey ?? false },
    );
  }
  return out;
}

/** The home town's scenery: the Town hall behind the plaza and the bus depot beside Apartments. */
export function islesTownScenery(
  out: IslesDressing,
  grey: boolean,
  /** Scenery the cutaway cut (islesCutaway.ts): "town-hall", "bus-depot". */
  cut: readonly string[] = [],
) {
  for (const [key, footprint, art, dz] of [
    ["town-hall", ISLES_TOWN_HALL, townHall, -0.15],
    ["bus-depot", ISLES_BUS_DEPOT, busDepot, -0.25],
  ] as const) {
    if (cut.includes(key)) continue;
    const kit = new Kit();
    art(kit);
    kit.bake(
      out,
      { x: footprint.x, y: ISLES_GROUND, z: footprint.z + dz },
      { grey },
    );
  }
  return out;
}
