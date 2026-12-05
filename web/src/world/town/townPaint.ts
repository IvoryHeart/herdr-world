/**
 * Baked town layers: ground, building interiors, façades and roofs. Each is
 * painted once per layout into a canvas that the renderer uploads as one
 * texture, so per-frame work is limited to desks, agents and effects.
 */

import {
  TOWN_GROUND_LAND,
  type TownGroundPlan,
  townGroundPlan,
} from "./townGroundPlan";
import { TOWN_LAND_PERIOD, TownLand } from "./townLandscape";
import { paintTownLandObjects, townLandTile } from "./townLandscapePaint";
import {
  TOWN_TILE as T,
  TownGround,
  townDeskSlots,
  townDeskTable,
  type TownBuilding,
  type TownCell,
  type TownLayout,
} from "./townLayout";
import { TERMINAL_COLOR_HEX, type TerminalColor } from "../terminalColor";
import { townCanvas, townShade, type TownCanvas } from "./townSprites";
import { townHash, townRandom } from "../spatial/look";

export type TownHostTheme = {
  roof: string;
  wall: string;
  floor: string;
  brick: string;
};

export const TOWN_HOST_THEMES: readonly TownHostTheme[] = [
  { roof: "#55669a", wall: "#ebe0ca", floor: "#b98a5b", brick: "#a65a44" },
  { roof: "#9a5a4c", wall: "#dde3e4", floor: "#a18766", brick: "#6f6a86" },
  { roof: "#5b7a55", wall: "#e6dccb", floor: "#a98b6a", brick: "#8a6248" },
  { roof: "#7a5a92", wall: "#e9e2d4", floor: "#b4875f", brick: "#5f7a86" },
  { roof: "#a07a3c", wall: "#e3e0d2", floor: "#9c8466", brick: "#8a4e4e" },
  { roof: "#3d7c88", wall: "#ece4cf", floor: "#b08a60", brick: "#7d6a52" },
];

export const TOWN_CARPETS = [
  "#3d7c77",
  "#7a4f80",
  "#4e5e95",
  "#80693c",
  "#8b4e4e",
  "#4d7f56",
  "#6b5a8f",
  "#5c7a8c",
] as const;

export const townCarpetFor = (roomKey: string) =>
  TOWN_CARPETS[townHash(roomKey) % TOWN_CARPETS.length]!;

/** A room's chosen colour as its carpet: darkened to sit under the tables. */
export const townCarpetOf = (hex: string) => townShade(hex, -0.38);
/** A host's chosen colour as its building's roof. */
export const townRoofOf = (hex: string) => townShade(hex, -0.15);

/**
 * A host's building theme: its skin's (else its key's hash), with its chosen
 * colour as the roof; walls and floors keep the theme.
 */
export function townHostTheme(
  hostKey: string,
  themeIndex: number | undefined,
  chosen: TerminalColor | undefined,
): TownHostTheme {
  const theme =
    TOWN_HOST_THEMES[
      (themeIndex ?? townHash(hostKey)) % TOWN_HOST_THEMES.length
    ]!;
  return chosen
    ? { ...theme, roof: townRoofOf(TERMINAL_COLOR_HEX[chosen]) }
    : theme;
}

/** A room's carpet from its chosen colour; none keeps the room's default. */
export const townChosenCarpet = (chosen: TerminalColor | undefined) =>
  chosen ? townCarpetOf(TERMINAL_COLOR_HEX[chosen]) : undefined;

export type TownRegion = { x: number; y: number; w: number; h: number };

const prepared = new Map<string, TownCanvas>();
/** Draw a small reusable canvas once per key. */
function preparedCanvas(
  key: string,
  w: number,
  h: number,
  draw: (g: CanvasRenderingContext2D) => void,
) {
  let canvas = prepared.get(key);
  if (!canvas) {
    const [created, g] = townCanvas(w, h);
    draw(g);
    prepared.set(key, (canvas = created));
  }
  return canvas;
}

const GRASS_VARIANTS = 8;
function grassTile(variant: number) {
  return preparedCanvas(`grass:${variant}`, T, T, (g) => {
    const random = townRandom(variant * 7919 + 13);
    g.fillStyle = "#5c9a48";
    g.fillRect(0, 0, T, T);
    for (let i = 0; i < 7; i += 1) {
      g.fillStyle = random() < 0.5 ? "#538e41" : "#69a855";
      g.fillRect((random() * T) | 0, (random() * T) | 0, 1, 1);
    }
    if (variant % 3 === 0) {
      g.fillStyle = "#4a8239";
      const gx = (random() * 13) | 0;
      const gy = (random() * 12) | 0;
      g.fillRect(gx, gy, 1, 3);
      g.fillRect(gx + 2, gy + 1, 1, 2);
    }
    if (variant === 5 || variant === 7) {
      const colors = ["#fff5d6", "#f5e27a", "#f2a5c4", "#b9d4ff"];
      g.fillStyle = colors[variant % colors.length]!;
      const fx = 3 + ((random() * 8) | 0);
      const fy = 3 + ((random() * 8) | 0);
      g.fillRect(fx, fy, 1, 1);
      g.fillRect(fx + 3, fy + 2, 1, 1);
      g.fillRect(fx + 1, fy + 4, 1, 1);
    }
  });
}

function roadTile(variant: number) {
  return preparedCanvas(`road:${variant}`, T, T, (g) => {
    const random = townRandom(variant * 104729 + 7);
    g.fillStyle = "#4d5059";
    g.fillRect(0, 0, T, T);
    for (let i = 0; i < 6; i += 1) {
      g.fillStyle = random() < 0.5 ? "#575a63" : "#44474f";
      g.fillRect((random() * T) | 0, (random() * T) | 0, 1, 1);
    }
  });
}

const walkTile = () =>
  preparedCanvas("walk", T, T, (g) => {
    g.fillStyle = "#c9c0ab";
    g.fillRect(0, 0, T, T);
    g.fillStyle = "#b4aa93";
    g.fillRect(T - 1, 0, 1, T);
    g.fillRect(0, T - 1, T, 1);
    g.fillStyle = "#d6cfbc";
    g.fillRect(0, 0, T - 1, 1);
  });

const plazaTile = (odd: number) =>
  preparedCanvas(`plaza:${odd}`, T, T, (g) => {
    g.fillStyle = "#d5c8a9";
    g.fillRect(0, 0, T, T);
    g.fillStyle = "#c0b393";
    for (let yy = 0; yy < T; yy += 8) {
      g.fillRect(0, yy + 7, T, 1);
      const offset = ((odd * 2 + yy / 8) % 2) * 4;
      for (let xx = offset; xx < T; xx += 8) g.fillRect(xx, yy, 1, 7);
    }
  });

const tileHash = (tx: number, ty: number) =>
  (Math.imul(tx + 1, 73856093) ^ Math.imul(ty + 1, 19349663)) >>> 0;
const wrapTile = (t: number) =>
  ((t % TOWN_LAND_PERIOD) + TOWN_LAND_PERIOD) % TOWN_LAND_PERIOD;

/**
 * Paint one rectangular region (in pixels) of the ground, on the town or
 * beyond it. Each tile seeds its own randomness and the landscape is a pure
 * function of position, so regions paint identically in any order or size.
 */
export function paintTownGround(
  layout: TownLayout,
  region: TownRegion = {
    x: 0,
    y: 0,
    w: layout.width * T,
    h: layout.height * T,
  },
) {
  return paintTownGroundPlan(townGroundPlan(layout, region));
}

/**
 * Paint a ground plan; it reads nothing else. Fixed opaque land periods can
 * copy cached tile pixels and upload once instead of issuing a draw per tile.
 * Other plans retain native drawing, including clipping and road edge shadows.
 */
export function paintTownGroundPlan(plan: TownGroundPlan, copyTiles = false) {
  const { region, tx0, ty0, cols, rows, tiles } = plan;
  const [canvas, g] = townCanvas(Math.max(1, region.w), Math.max(1, region.h));
  g.translate(-region.x, -region.y);
  const frame =
    copyTiles &&
    region.x === 0 &&
    region.y === 0 &&
    region.w % T === 0 &&
    region.h % T === 0 &&
    tiles.every((type) => type >= TOWN_GROUND_LAND)
      ? g.createImageData(region.w, region.h)
      : undefined;
  const pixels = frame && new Uint32Array(frame.data.buffer);
  const cached = new Map<TownCanvas, Uint32Array>();
  const at = (tx: number, ty: number) => tiles[(ty - ty0) * cols + tx - tx0]!;
  for (let ty = ty0 + 1; ty < ty0 + rows - 1; ty += 1)
    for (let tx = tx0 + 1; tx < tx0 + cols - 1; tx += 1) {
      const type = at(tx, ty);
      const x = tx * T;
      const y = ty * T;
      let hash = tileHash(tx, ty);
      let tile: TownCanvas;
      if (type >= TOWN_GROUND_LAND) {
        // The land's looks repeat with its period, like the land itself.
        hash = tileHash(wrapTile(tx), wrapTile(ty));
        const kind = type - TOWN_GROUND_LAND;
        const same =
          (at(tx, ty - 1) === type ? 1 : 0) |
          (at(tx + 1, ty) === type ? 2 : 0) |
          (at(tx, ty + 1) === type ? 4 : 0) |
          (at(tx - 1, ty) === type ? 8 : 0);
        tile =
          kind === TownLand.meadow
            ? grassTile(hash % GRASS_VARIANTS)
            : townLandTile(kind, kind === TownLand.lawn ? tx : hash, same);
      } else
        tile =
          type === TownGround.road
            ? roadTile(hash % 4)
            : type === TownGround.plaza
              ? plazaTile(ty % 2)
              : walkTile();
      if (pixels) {
        let source = cached.get(tile);
        if (!source) {
          source = new Uint32Array(
            tile.getContext("2d")!.getImageData(0, 0, T, T).data.buffer,
          );
          cached.set(tile, source);
        }
        for (let dy = 0; dy < T; dy++) {
          const target = (y + dy) * region.w + x;
          for (let dx = 0; dx < T; dx++)
            pixels[target + dx] = source[dy * T + dx]!;
        }
      } else g.drawImage(tile, x, y);
      if (type < TOWN_GROUND_LAND && at(tx, ty - 1) >= TOWN_GROUND_LAND) {
        g.fillStyle = "rgba(30,50,20,.35)";
        g.fillRect(x, y, T, 2);
      }
    }
  if (frame) g.putImageData(frame, 0, 0);
  for (const mark of plan.marks) {
    g.fillStyle = mark.fill;
    g.fillRect(mark.x, mark.y, mark.w, mark.h);
  }
  paintTownLandObjects(g, plan.objects);
  return canvas;
}

function paintWindow(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  g.fillStyle = "#5b4535";
  g.fillRect(x, y, w, h);
  const sky = ["#8fd0f2", "#a9dcf5", "#c8eaf9"];
  for (let i = 0; i < h - 4; i += 1) {
    g.fillStyle = sky[Math.min(2, Math.floor(i / ((h - 4) / 3)))]!;
    g.fillRect(x + 2, y + 2 + i, w - 4, 1);
  }
  g.fillStyle = "rgba(255,255,255,.6)";
  g.fillRect(x + 4, y + 3, 1, 3);
  g.fillStyle = "#5b4535";
  g.fillRect(x + (w >> 1), y, 1, h);
  g.fillStyle = "#7a6250";
  g.fillRect(x - 1, y + h, w + 2, 2);
}

function carpet(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
  stripes: boolean,
) {
  // A woven rug: a soft shadow under it, a fine weave, a darker bound edge
  // with an inlaid line inside it, and tassels on its short ends.
  g.fillStyle = "rgba(12,8,20,.16)";
  g.fillRect(x + 1, y + 2, w + 1, h + 1);
  g.fillStyle = color;
  g.fillRect(x, y, w, h);
  const weave = preparedCanvas(`weave:${color}`, 4, 4, (p) => {
    p.fillStyle = townShade(color, 0.06);
    p.fillRect(0, 0, 1, 1);
    p.fillRect(2, 2, 1, 1);
    p.fillStyle = townShade(color, -0.08);
    p.fillRect(1, 3, 1, 1);
    p.fillRect(3, 1, 1, 1);
  });
  g.save();
  g.translate(x, y);
  g.fillStyle = g.createPattern(weave, "repeat")!;
  g.fillRect(0, 0, w, h);
  g.restore();
  const frame = (inset: number, width: number) => {
    g.fillRect(x + inset, y + inset, w - inset * 2, width);
    g.fillRect(x + inset, y + h - inset - width, w - inset * 2, width);
    g.fillRect(x + inset, y + inset, width, h - inset * 2);
    g.fillRect(x + w - inset - width, y + inset, width, h - inset * 2);
  };
  g.fillStyle = townShade(color, -0.3);
  frame(0, 3);
  g.fillStyle = townShade(color, 0.26);
  frame(5, 1);
  g.fillStyle = townShade(color, -0.42);
  g.fillRect(x, y + h - 1, w, 1);
  g.fillStyle = townShade(color, 0.42);
  for (let xx = x + 2; xx < x + w - 2; xx += 3) {
    g.fillRect(xx, y - 1, 1, 1);
    g.fillRect(xx, y + h, 1, 1);
  }
  g.clearRect(x, y, 1, 1);
  g.clearRect(x + w - 1, y, 1, 1);
  g.clearRect(x, y + h - 1, 1, 1);
  g.clearRect(x + w - 1, y + h - 1, 1, 1);
  if (stripes) {
    g.fillStyle = townShade(color, 0.1);
    for (let yy = 12; yy < h - 10; yy += 8)
      g.fillRect(x + 8, y + yy, w - 16, 2);
  }
}

/** Floor, back wall, carpets, lounge rug and reception lobby. */
export type TownFurniture = {
  table: Record<string, TownCanvas>;
  tableSmall: Record<string, TownCanvas>;
  chair: TownCanvas;
  chairBack: TownCanvas;
  /** The desk's terminal colour, which names its table. */
  colorFor: (deskKey: string) => string;
  /** A room's carpet when its workspace has a chosen colour. */
  carpetFor?: (roomKey: string) => string | undefined;
  /** Pinned desks: they take their room's first seats, on one shared rug. */
  pinned?: (deskKey: string) => boolean;
};

/** The pinned seats' rug: a light floor cue, never an attention colour. */
export const TOWN_PIN_RUG = { fill: "#e7dcc0", edge: "#8f7a5a" } as const;

/**
 * One rug under a room's pinned desks. Pinned desks take the first seats, so
 * their cells run on from the room's first: each cell's square meets its
 * pinned neighbours', and the rug's border runs only along the outside, so
 * a pinned row that wraps stays one rug. A room without pins has none.
 */
function paintPinnedRug(
  g: CanvasRenderingContext2D,
  building: TownBuilding,
  room: TownBuilding["rooms"][number],
  pinned: (deskKey: string) => boolean,
) {
  const cells = room.cells.filter(
    (cell) => cell.deskKey !== null && pinned(cell.deskKey),
  );
  if (!cells.length) return;
  const at = new Set(cells.map((cell) => `${cell.col},${cell.row}`));
  const has = (col: number, row: number) => at.has(`${col},${row}`);
  // A cell is its aisle column and its table: the square is centred on the
  // table, from half the aisle to half the next aisle, above the top chairs.
  const square = (cell: TownCell) => ({
    x: (cell.x - building.x) * T + 8,
    y: (cell.y - building.y) * T - 6,
    s: 5 * T,
  });
  g.fillStyle = "rgba(0,0,0,.18)";
  for (const cell of cells) {
    const { x, y, s } = square(cell);
    g.fillRect(x + 1, y + 2, s, s);
  }
  g.fillStyle = TOWN_PIN_RUG.edge;
  for (const cell of cells) {
    const { x, y, s } = square(cell);
    g.fillRect(x, y, s, s);
  }
  const inner = (cell: TownCell, by: number) => {
    const { x, y, s } = square(cell);
    const left = has(cell.col - 1, cell.row) ? 0 : by;
    const right = has(cell.col + 1, cell.row) ? 0 : by;
    const top = has(cell.col, cell.row - 1) ? 0 : by;
    const bottom = has(cell.col, cell.row + 1) ? 0 : by;
    return [x + left, y + top, s - left - right, s - top - bottom] as const;
  };
  g.fillStyle = TOWN_PIN_RUG.fill;
  for (const cell of cells) g.fillRect(...inner(cell, 2));
  // A stitched line inside the border, so it reads as a rug at any zoom.
  g.fillStyle = townShade(TOWN_PIN_RUG.fill, -0.16);
  for (const cell of cells) g.fillRect(...inner(cell, 5));
  g.fillStyle = TOWN_PIN_RUG.fill;
  for (const cell of cells) g.fillRect(...inner(cell, 6));
  // Where a wrapped row turns, close the border and stitch at the corner.
  for (const cell of cells) {
    const { x, y, s } = square(cell);
    for (const dx of [-1, 1])
      for (const dy of [-1, 1]) {
        if (
          !has(cell.col + dx, cell.row) ||
          !has(cell.col, cell.row + dy) ||
          has(cell.col + dx, cell.row + dy)
        )
          continue;
        const ex = dx > 0 ? x + s - 2 : x;
        const ey = dy > 0 ? y + s - 2 : y;
        const sx = dx > 0 ? x + s - 6 : x + 5;
        const sy = dy > 0 ? y + s - 6 : y + 5;
        g.fillStyle = TOWN_PIN_RUG.edge;
        g.fillRect(ex, ey, 2, 2);
        g.fillStyle = townShade(TOWN_PIN_RUG.fill, -0.16);
        g.fillRect(dx > 0 ? sx : x, sy, 6, 1);
        g.fillRect(sx, dy > 0 ? sy : y, 1, 6);
      }
  }
  // Fringe on the rug's outer ends.
  g.fillStyle = townShade(TOWN_PIN_RUG.fill, -0.08);
  for (const cell of cells) {
    const { x, y, s } = square(cell);
    for (let yy = y + 4; yy < y + s - 3; yy += 4) {
      if (!has(cell.col - 1, cell.row)) g.fillRect(x - 2, yy, 2, 1);
      if (!has(cell.col + 1, cell.row)) g.fillRect(x + s, yy, 2, 1);
    }
  }
}

export function paintTownInterior(
  building: TownBuilding,
  theme: TownHostTheme,
  furniture?: TownFurniture,
) {
  const Wp = building.w * T;
  const Hp = building.h * T;
  const [canvas, g] = townCanvas(Wp, Hp);
  const planks = preparedCanvas(`floor:${theme.floor}`, 78, 12, (p) => {
    const random = townRandom(townHash(theme.floor));
    for (let row = 0; row < 3; row += 1) {
      const y = row * 4;
      for (let x = -row * 9; x < 78; x += 26) {
        p.fillStyle = townShade(theme.floor, (random() - 0.5) * 0.09);
        p.fillRect(x, y, 26, 4);
        p.fillStyle = townShade(theme.floor, -0.24);
        p.fillRect(x, y, 1, 4);
      }
      p.fillStyle = townShade(theme.floor, -0.15);
      p.fillRect(0, y + 3, 78, 1);
    }
  });
  g.save();
  g.translate(0, 32);
  g.fillStyle = g.createPattern(planks, "repeat")!;
  g.fillRect(0, 0, Wp, Hp - 32);
  g.restore();
  g.fillStyle = theme.wall;
  g.fillRect(0, 0, Wp, 32);
  g.fillStyle = townShade(theme.wall, -0.045);
  for (let x = 0; x < Wp; x += 6) g.fillRect(x, 6, 2, 18);
  g.fillStyle = townShade(theme.wall, -0.45);
  g.fillRect(0, 24, Wp, 8);
  g.fillStyle = townShade(theme.wall, -0.28);
  g.fillRect(0, 24, Wp, 1);
  g.fillStyle = "#3a2f2b";
  g.fillRect(0, 0, Wp, 5);
  g.fillStyle = "#57483f";
  g.fillRect(0, 4, Wp, 1);
  let k = 0;
  for (let x = 26; x < Wp - 34; x += 54) {
    if (k % 3 === 1) {
      g.fillStyle = "#f4f6f7";
      g.fillRect(x, 8, 26, 13);
      g.fillStyle = "#9aa3ad";
      g.fillRect(x, 21, 26, 1);
      g.fillStyle = "#4f7cc9";
      g.fillRect(x + 3, 11, 9, 1);
      g.fillStyle = "#d9644a";
      g.fillRect(x + 3, 14, 14, 1);
      g.fillStyle = "#59a86b";
      g.fillRect(x + 3, 17, 7, 1);
    } else paintWindow(g, x, 8, 22, 14);
    k += 1;
  }
  g.fillStyle = "rgba(0,0,0,.18)";
  g.fillRect(0, 32, Wp, 3);
  const L = building.lounge;
  carpet(
    g,
    (L.x - building.x) * T + 3,
    (L.y - building.y) * T + 3,
    L.w * T - 6,
    L.h * T - 6,
    "#a35f46",
    true,
  );
  for (const room of building.rooms)
    carpet(
      g,
      (room.x - building.x) * T + 3,
      (room.y - building.y) * T + 3,
      room.w * T - 6,
      room.h * T - 6,
      furniture?.carpetFor?.(room.key) ?? townCarpetFor(room.key),
      false,
    );
  if (furniture?.pinned)
    for (const room of building.rooms)
      paintPinnedRug(g, building, room, furniture.pinned);
  // The reception lobby: a tiled floor under the back wall, above the rooms.
  const lobby = (building.lobbyY - building.y) * T;
  const lobbyBottom = lobby + LOBBY_ROWS * T;
  g.fillStyle = "#d8d2c4";
  g.fillRect(6, lobby, Wp - 12, lobbyBottom - lobby);
  g.fillStyle = "#cdc6b6";
  for (let y = lobby; y < lobbyBottom; y += 16)
    for (let x = 6 + ((y / 16) % 2) * 16; x < Wp - 6; x += 32)
      g.fillRect(x, y, 16, 16);
  g.fillStyle = "rgba(0,0,0,.15)";
  g.fillRect(6, lobbyBottom - 2, Wp - 12, 2);
  // The front door in the back wall, with a mat inside it.
  const ex = (building.entryX - building.x) * T;
  g.fillStyle = "#4a3a30";
  g.fillRect(ex - 2, 4, 20, 28);
  g.fillStyle = "#22180f";
  g.fillRect(ex + 1, 7, 14, 25);
  g.fillStyle = "#e3aa3a";
  g.fillRect(ex + 12, 19, 2, 2);
  g.fillStyle = "#6d5a4a";
  g.fillRect(ex - 1, 33, 18, 6);
  paintBar(g, building);
  const queueX = (building.doorX - building.x - 6) * T;
  const queueY = (building.lobbyY - building.y + 4) * T - 2;
  g.fillStyle = "#8a2f2f";
  g.fillRect(queueX, queueY, 12 * T, 18);
  g.fillStyle = "#b44a3f";
  g.fillRect(queueX + 2, queueY + 2, 12 * T - 4, 14);
  g.fillStyle = "#e3aa3a";
  for (let x = queueX + 6; x < queueX + 12 * T - 6; x += 8)
    g.fillRect(x, queueY + 8, 4, 2);
  // The back wall and both side walls shade the floor beneath them.
  const shade = (x0: number, y0: number, x1: number, y1: number) => {
    const gradient = g.createLinearGradient(x0, y0, x1, y1);
    gradient.addColorStop(0, "rgba(18,10,34,.32)");
    gradient.addColorStop(1, "rgba(18,10,34,0)");
    g.fillStyle = gradient;
    g.fillRect(
      Math.min(x0, x1),
      Math.min(y0, y1),
      Math.abs(x1 - x0) || Wp,
      Math.abs(y1 - y0) || Hp - 32,
    );
  };
  shade(0, 32, 0, 52);
  shade(6, 32, 20, 32);
  shade(Wp - 6, 32, Wp - 20, 32);
  if (furniture)
    for (const room of building.rooms)
      for (const cell of room.cells) {
        if (!cell.deskKey) continue;
        const X = (cell.x + 1 - building.x) * T;
        const Y = (cell.y - building.y) * T;
        const slots = townDeskSlots(cell.seats);
        const place = townDeskTable(cell.seats);
        g.fillStyle = "rgba(0,0,0,.2)";
        g.fillRect(X + place.x + 4, Y + 50, place.w - 2, 4);
        for (const slot of slots)
          if (slot.top) g.drawImage(furniture.chair, X + slot.chairX, Y + 2);
        const table = (
          cell.seats <= 2 ? furniture.tableSmall : furniture.table
        )[furniture.colorFor(cell.deskKey)];
        if (table) g.drawImage(table, X + place.x, Y + 17);
        for (const slot of slots)
          if (!slot.top)
            g.drawImage(furniture.chairBack, X + slot.chairX, Y + 45);
      }
  g.fillStyle = "#3a2f2b";
  g.fillRect(0, 0, 6, Hp);
  g.fillRect(Wp - 6, 0, 6, Hp);
  g.fillStyle = "#57483f";
  g.fillRect(5, 5, 1, Hp - 5);
  g.fillRect(Wp - 6, 5, 1, Hp - 5);
  return canvas;
}

/** Lobby rows: from the lobby's top row to the first room. */
const LOBBY_ROWS = 7;

/** The bar counter along the bar strip, with a stool at each stool spot. */
function paintBar(g: CanvasRenderingContext2D, building: TownBuilding) {
  const bar = building.lounge.bar;
  if (bar.w <= 0) return;
  const x = (bar.x - building.x) * T;
  const y = (bar.y - building.y) * T;
  const w = bar.w * T;
  g.fillStyle = "rgba(0,0,0,.2)";
  g.fillRect(x + 2, y + 16, w, 4);
  g.fillStyle = "#7a4a2c";
  g.fillRect(x, y + 4, w, 14);
  g.fillStyle = townShade("#7a4a2c", -0.3);
  for (let bx = x + 8; bx < x + w - 4; bx += 16) g.fillRect(bx, y + 7, 1, 10);
  g.fillStyle = "#c89a64";
  g.fillRect(x - 1, y, w + 2, 5);
  g.fillStyle = "#e0b783";
  g.fillRect(x - 1, y, w + 2, 1);
  g.fillStyle = "#d4b25a";
  g.fillRect(x, y + 15, w, 1);
  const random = townRandom(townHash(building.hostKey) + 9);
  const glass = ["#9fd8f5", "#5aa857", "#d9644a", "#e3aa3a", "#f1ece2"];
  for (let bx = x + 5; bx < x + w - 6; bx += 7 + Math.floor(random() * 6)) {
    g.fillStyle = glass[Math.floor(random() * glass.length)]!;
    const tall = random() < 0.4;
    g.fillRect(bx, y - (tall ? 6 : 3), 3, tall ? 6 : 3);
  }
  for (const spot of building.lounge.spots) {
    if (spot.y !== bar.y + 1 || spot.x < bar.x) continue;
    const sx = (spot.x - building.x) * T;
    const sy = (spot.y - building.y) * T;
    g.fillStyle = "#3a2f2b";
    g.fillRect(sx + 7, sy + 6, 2, 8);
    g.fillRect(sx + 4, sy + 13, 8, 1);
    g.fillStyle = "#b44a3f";
    g.fillRect(sx + 3, sy + 3, 10, 4);
    g.fillStyle = "#d9644a";
    g.fillRect(sx + 3, sy + 3, 10, 1);
  }
}

/** Front wall below the building footprint, 32 px tall. */
export function paintTownFacade(building: TownBuilding, theme: TownHostTheme) {
  const Wp = building.w * T;
  const [canvas, g] = townCanvas(Wp, 32);
  const random = townRandom(townHash(building.hostKey) + 5);
  g.fillStyle = theme.brick;
  g.fillRect(0, 0, Wp, 32);
  for (let y = 4; y < 29; y += 4) {
    for (let x = ((y / 4) % 2) * 4 - 8; x < Wp; x += 8) {
      g.fillStyle = townShade(theme.brick, (random() - 0.5) * 0.14);
      g.fillRect(x + 1, y - 3, 7, 3);
    }
    g.fillStyle = townShade(theme.brick, -0.28);
    g.fillRect(0, y, Wp, 1);
    for (let x = ((y / 4) % 2) * 4; x < Wp; x += 8) g.fillRect(x, y - 3, 1, 3);
  }
  g.fillStyle = townShade(theme.brick, -0.45);
  g.fillRect(0, 0, Wp, 3);
  g.fillStyle = townShade(theme.brick, 0.22);
  g.fillRect(0, 3, Wp, 1);
  g.fillStyle = "#857a6c";
  g.fillRect(0, 27, Wp, 5);
  g.fillStyle = "#9a8f80";
  g.fillRect(0, 27, Wp, 1);
  const dx = (building.barDoorX - building.x) * T;
  for (let x = 14; x < Wp - 20; x += 36) {
    if (Math.abs(x - dx) < 26) continue;
    g.fillStyle = "#4a3a30";
    g.fillRect(x - 1, 8, 18, 14);
    g.fillStyle = "#ffe39a";
    g.fillRect(x + 1, 10, 14, 10);
    g.fillStyle = "#f2c46a";
    g.fillRect(x + 1, 16, 14, 4);
    g.fillStyle = "#4a3a30";
    g.fillRect(x + 7, 10, 1, 10);
    g.fillStyle = "#6d5a4a";
    g.fillRect(x - 2, 22, 20, 2);
  }
  g.fillStyle = "#4a3a30";
  g.fillRect(dx - 2, 7, 20, 21);
  g.fillStyle = "#22180f";
  g.fillRect(dx + 1, 10, 14, 18);
  g.fillStyle = theme.roof;
  g.fillRect(dx - 5, 4, 26, 5);
  g.fillStyle = townShade(theme.roof, 0.3);
  for (let x = dx - 5; x < dx + 21; x += 4) g.fillRect(x, 4, 2, 5);
  g.fillStyle = townShade(theme.roof, -0.4);
  g.fillRect(dx - 5, 9, 26, 1);
  return canvas;
}

/** Roof covering the footprint, with a 4 px overhang and 12 px ridge above. */
export function paintTownRoof(
  building: TownBuilding,
  theme: TownHostTheme,
  stale: boolean,
) {
  const Wp = building.w * T + 8;
  const Hp = building.h * T + 12;
  const [canvas, g] = townCanvas(Wp, Hp);
  const base = stale ? townShade(theme.roof, -0.35) : theme.roof;
  for (let y = 0; y < Hp; y += 6) {
    const row = townShade(base, 0.14 - (y / Hp) * 0.3);
    g.fillStyle = row;
    g.fillRect(0, y, Wp, 6);
    g.fillStyle = townShade(row, -0.24);
    g.fillRect(0, y + 5, Wp, 1);
  }
  // Shingle edges and a few lighter tiles, staggered on alternate rows.
  const shingles = preparedCanvas("shingles", 32, 12, (p) => {
    const random = townRandom(11);
    for (let row = 0; row < 2; row += 1)
      for (let x = row * 4; x < 32; x += 8) {
        p.fillStyle = "rgba(0,0,0,.16)";
        p.fillRect(x, row * 6, 1, 5);
        if (random() < 0.12) {
          p.fillStyle = "rgba(255,255,255,.08)";
          p.fillRect(x + 1, row * 6, 7, 5);
        }
      }
  });
  g.fillStyle = g.createPattern(shingles, "repeat")!;
  g.fillRect(0, 0, Wp, Hp);
  g.fillStyle = townShade(base, 0.3);
  g.fillRect(0, 0, Wp, 3);
  g.fillStyle = townShade(base, -0.4);
  g.fillRect(0, 0, 2, Hp);
  g.fillRect(Wp - 2, 0, 2, Hp);
  g.fillRect(0, Hp - 3, Wp, 3);
  const unit = (ax: number, ay: number) => {
    g.fillStyle = "rgba(0,0,0,.25)";
    g.fillRect(ax + 3, ay + 3, 26, 18);
    g.fillStyle = "#b8bec7";
    g.fillRect(ax, ay, 26, 18);
    g.fillStyle = "#d6dbe1";
    g.fillRect(ax, ay, 26, 3);
    g.fillStyle = "#8a919b";
    for (let i = 0; i < 4; i += 1) g.fillRect(ax + 3, ay + 6 + i * 3, 20, 1);
  };
  unit(Wp - 46, 20);
  unit(40, 24);
  for (let i = 0; i < Math.floor(Wp / 140); i += 1) {
    const sx = 30 + i * 140;
    const sy = Hp - 48;
    g.fillStyle = "rgba(0,0,0,.25)";
    g.fillRect(sx + 2, sy + 2, 30, 18);
    g.fillStyle = "#6b5a4a";
    g.fillRect(sx, sy, 30, 18);
    g.fillStyle = "#86c3e2";
    g.fillRect(sx + 2, sy + 2, 26, 14);
  }
  return canvas;
}
