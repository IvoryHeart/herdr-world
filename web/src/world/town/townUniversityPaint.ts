/**
 * The University's exterior (openspec agent-university D13), in today's Town
 * style and palette: a red-brick hall under a slate mansard roof with dormer
 * windows, a pale stone clock tower rising from its middle, tall arched
 * windows and double doors, and in front a forecourt with a stone path and an
 * iron gate on the street. The art paints no counts or states, which are the
 * DOM sign's (TownUniversity.tsx). Painted once and shared; the renderer
 * places the hall (with its tower) and the forecourt as two outdoor sprites.
 */

import { TOWN_TILE as T } from "./townLayout";
import {
  TOWN_UNIVERSITY_HOUSE_ROWS,
  TOWN_UNIVERSITY_TOWER_ROWS,
  TOWN_UNIVERSITY_TOWER_WIDTH,
  TOWN_UNIVERSITY_WIDTH,
  TOWN_UNIVERSITY_YARD_ROWS,
} from "./townUniversityLot";
import {
  TOWN_OUTLINE,
  townCanvas,
  townShade,
  type TownCanvas,
} from "./townSprites";

const BRICK = "#b4553f";
const BRICK_DARK = "#7f3426";
const STONE = "#efe3c8";
const STONE_SHADE = "#cdbb96";
const SLATE = "#4a5574";
const SLATE_DARK = "#323a52";
const GLASS = "#ffe0a0";
const GLASS_DARK = "#2c3550";
const DOOR = "#5a2a22";
const GOLD = "#e8c75a";
const GRASS = "#6fae5a";
const PAVING = "#ddd2bb";
const IRON = "#2a2e36";
const BANNER = "#7a2633";

let house: TownCanvas | null = null;
let yard: TownCanvas | null = null;

function painter(W: number, H: number) {
  const [canvas, g] = townCanvas(W, H);
  const rect = (x: number, y: number, w: number, h: number, color: string) => {
    g.fillStyle = color;
    g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  };
  const disc = (cx: number, cy: number, r: number, color: string) => {
    g.fillStyle = color;
    for (let y = -r; y <= r; y += 1) {
      const w = Math.round(Math.sqrt(Math.max(0, r * r - y * y)));
      g.fillRect(cx - w, cy + y, w * 2, 1);
    }
  };
  return { canvas, rect, disc };
}

/**
 * The hall with its clock tower: TOWN_UNIVERSITY_WIDTH tiles wide and the
 * tower's and the building's rows tall, the doors on its bottom row.
 */
export function paintTownUniversityHouse(): TownCanvas {
  if (!house)
    house = paintHouse(
      TOWN_UNIVERSITY_WIDTH * T,
      (TOWN_UNIVERSITY_TOWER_ROWS + TOWN_UNIVERSITY_HOUSE_ROWS) * T,
    );
  return house;
}

/** The forecourt in front of the doors, its gate on the street. */
export function paintTownUniversityYard(): TownCanvas {
  if (!yard)
    yard = paintYard(TOWN_UNIVERSITY_WIDTH * T, TOWN_UNIVERSITY_YARD_ROWS * T);
  return yard;
}

function paintHouse(W: number, H: number) {
  const { canvas, rect, disc } = painter(W, H);
  const mid = Math.round(W / 2);
  const top = TOWN_UNIVERSITY_TOWER_ROWS * T;
  const eave = top + 34;
  const plinth = H - 6;
  const towerW = TOWN_UNIVERSITY_TOWER_WIDTH * T;
  const tx = mid - towerW / 2;

  rect(8, H - 8, W - 16, 8, "rgba(0,0,0,.2)");
  // A slate mansard roof with dormers either side of the tower.
  for (let r = 0; r < eave - top - 4; r += 1) {
    const inset = Math.max(0, 10 - r);
    rect(
      4 + inset,
      top + 4 + r,
      W - 8 - inset * 2,
      1,
      townShade(SLATE, 0.12 - (r / (eave - top)) * 0.3),
    );
  }
  for (let y = top + 8; y < eave - 2; y += 4)
    for (let x = 8 + ((y / 4) % 2) * 3; x < W - 8; x += 6)
      rect(x, y, 1, 1, SLATE_DARK);
  rect(4, eave - 3, W - 8, 3, SLATE_DARK);
  for (const x of [24, 64, W - 88, W - 48]) {
    rect(x - 1, top + 12, 18, 16, STONE_SHADE);
    rect(x, top + 13, 16, 14, STONE);
    rect(x + 3, top + 16, 10, 9, GLASS_DARK);
    rect(x + 7, top + 16, 2, 9, STONE);
  }

  // The clock tower: pale stone, a lit arched window, the clock and a cap.
  rect(tx - 1, 6, towerW + 2, eave - 6, STONE_SHADE);
  rect(tx, 8, towerW, eave - 8, STONE);
  for (let y = 14; y < eave; y += 6) rect(tx, y, towerW, 1, STONE_SHADE);
  for (let i = 0; i < 6; i += 1) {
    const half = Math.round((i / 6) * (towerW / 2 + 2));
    rect(mid - half, i, half * 2, 1, SLATE_DARK);
  }
  rect(tx - 2, 6, towerW + 4, 2, SLATE_DARK);
  disc(mid, 26, 11, STONE_SHADE);
  disc(mid, 26, 10, "#fbf6e8");
  for (let i = 0; i < 12; i += 1) {
    const a = (i / 12) * Math.PI * 2;
    rect(
      mid + Math.round(Math.sin(a) * 8),
      26 - Math.round(Math.cos(a) * 8),
      1,
      1,
      IRON,
    );
  }
  rect(mid, 19, 1, 8, IRON);
  rect(mid, 26, 5, 1, IRON);
  rect(mid - 5, 44, 10, 18, GLASS_DARK);
  disc(mid, 44, 5, GLASS_DARK);
  rect(mid - 4, 46, 8, 15, GLASS);
  disc(mid, 45, 4, GLASS);
  rect(mid, 40, 1, 21, STONE_SHADE);

  // Brick walls between a stone cornice and a plinth.
  rect(4, eave, W - 8, plinth - eave, BRICK);
  for (let y = eave + 4, row = 0; y < plinth; y += 4, row += 1) {
    rect(4, y, W - 8, 1, BRICK_DARK);
    for (let x = 4 + (row % 2) * 4; x < W - 4; x += 8)
      rect(x, y - 3, 1, 3, BRICK_DARK);
  }
  rect(2, eave, W - 4, 4, STONE);
  rect(2, eave + 3, W - 4, 1, STONE_SHADE);
  rect(2, plinth, W - 4, 6, STONE_SHADE);
  rect(2, plinth, W - 4, 1, STONE);
  // Stone quoins at the corners and either side of the entrance.
  for (const x of [4, W - 12, mid - 30, mid + 22])
    for (let y = eave + 4; y < plinth; y += 8) {
      rect(x, y, 8, 4, STONE);
      rect(x + 2, y + 4, 6, 4, STONE_SHADE);
    }

  // Tall arched windows, warm, in two bays either side.
  for (const x of [22, 62, W - 84, W - 44]) {
    const wy = eave + 10;
    rect(x - 2, wy + 2, 24, 40, STONE);
    disc(x + 10, wy + 4, 12, STONE);
    rect(x, wy + 4, 20, 36, GLASS_DARK);
    disc(x + 10, wy + 4, 10, GLASS_DARK);
    rect(x + 2, wy + 6, 16, 32, GLASS);
    disc(x + 10, wy + 5, 8, GLASS);
    rect(x + 9, wy - 4, 2, 42, STONE_SHADE);
    rect(x + 2, wy + 22, 16, 2, STONE_SHADE);
  }

  // Double doors under a stone arch, a banner either side.
  const doorY = eave + 26;
  rect(mid - 18, doorY - 10, 36, plinth - doorY + 10, STONE);
  disc(mid, doorY - 4, 16, STONE);
  rect(mid - 13, doorY - 2, 26, plinth - doorY + 2, DOOR);
  disc(mid, doorY - 2, 13, DOOR);
  disc(mid, doorY - 4, 9, GLASS);
  rect(mid - 9, doorY - 4, 18, 3, DOOR);
  rect(mid - 1, doorY - 2, 2, plinth - doorY + 2, TOWN_OUTLINE);
  for (const x of [mid - 10, mid + 2])
    for (const y of [doorY + 4, doorY + 18]) {
      rect(x, y, 8, 11, townShade(DOOR, 0.2));
      rect(x, y, 8, 1, townShade(DOOR, 0.38));
    }
  rect(mid - 5, doorY + 16, 2, 2, GOLD);
  rect(mid + 3, doorY + 16, 2, 2, GOLD);
  for (const x of [mid - 34, mid + 28]) {
    rect(x, eave + 6, 6, 28, BANNER);
    rect(x + 2, eave + 12, 2, 6, GOLD);
    rect(x, eave + 34, 2, 3, BANNER);
    rect(x + 4, eave + 34, 2, 3, BANNER);
  }
  // Steps down onto the forecourt.
  rect(mid - 20, H - 6, 40, 3, STONE);
  rect(mid - 24, H - 3, 48, 3, STONE_SHADE);
  return canvas;
}

function paintYard(W: number, H: number) {
  const { canvas, rect, disc } = painter(W, H);
  const mid = Math.round(W / 2);
  // Lawns either side of a paved path from the doors to the gate.
  rect(2, 0, W - 4, H - 6, GRASS);
  for (let x = 3; x < W - 4; x += 5)
    rect(x, 4 + (x % 5), 1, 2, townShade(GRASS, -0.18));
  rect(mid - 16, 0, 32, H - 4, PAVING);
  for (let y = 4; y < H - 4; y += 8) rect(mid - 16, y, 32, 1, STONE_SHADE);
  for (let y = 0; y < H - 4; y += 8)
    for (let x = mid - 16 + ((y / 8) % 2) * 8; x < mid + 16; x += 16)
      rect(x, y, 1, 4, STONE_SHADE);
  // Two round beds, clipped.
  for (const cx of [26, W - 26]) {
    disc(cx, 22, 11, townShade(GRASS, -0.32));
    disc(cx, 22, 9, townShade(GRASS, -0.12));
    for (let i = 0; i < 6; i += 1)
      rect(
        cx - 6 + i * 2,
        18 + ((i * 3) % 7),
        1,
        1,
        ["#e8607a", "#f2d24b", "#f6f2e6"][i % 3]!,
      );
  }
  // Iron railings along the street with the gate's posts and arch.
  rect(2, H - 8, W - 4, 2, IRON);
  for (let x = 4; x < W - 4; x += 4)
    if (x < mid - 20 || x > mid + 18) rect(x, H - 16, 1, 10, IRON);
  for (const x of [mid - 22, mid + 18]) {
    rect(x, H - 26, 6, 22, STONE_SHADE);
    rect(x - 1, H - 28, 8, 3, STONE);
    disc(x + 3, H - 31, 3, GOLD);
  }
  rect(mid - 16, H - 30, 32, 2, IRON);
  for (let x = mid - 14; x < mid + 16; x += 4) rect(x, H - 28, 1, 3, IRON);
  return canvas;
}
