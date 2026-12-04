/**
 * Generated pixel art for the Office town.
 *
 * Every sprite is drawn from a compact definition into a canvas with a dark
 * one-pixel outline. There are no binary assets: appearance is a pure function
 * of identity and the definitions below.
 */

import {
  TERMINAL_COLOR_HEX,
  TERMINAL_COLORS,
  type TerminalColor,
} from "../terminalColor";

export type TownCanvas = HTMLCanvasElement;
type Rect = (x: number, y: number, w: number, h: number, color: string) => void;
type Disc = (cx: number, cy: number, r: number, color: string) => void;

export const TOWN_OUTLINE = "#1c1722";

export function townHash(value: string) {
  let h = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function townRandom(seed: number) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function rgb(hex: string) {
  const n = Number.parseInt(hex.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255] as const;
}

export function townShade(hex: string, amount: number) {
  let [r, g, b] = rgb(hex);
  if (amount < 0) {
    r *= 1 + amount;
    g *= 1 + amount;
    b *= 1 + amount;
  } else {
    r += (255 - r) * amount;
    g += (255 - g) * amount;
    b += (255 - b) * amount;
  }
  const n =
    (1 << 24) | (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(b);
  return `#${n.toString(16).slice(1)}`;
}

export function townCanvas(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  // CPU-backed: these canvases are painted once and uploaded to WebGL, and a
  // GPU-backed canvas would force a synchronous readback on every upload.
  const context = canvas.getContext("2d", { willReadFrequently: true })!;
  context.imageSmoothingEnabled = false;
  return [canvas, context] as const;
}

/**
 * Add a one-pixel outline by stamping the sprite's silhouette at four offsets
 * beneath it. Pure compositing: no pixel readback from the canvas. Buildings
 * (the town center, the post office) outline their painted layer the same
 * way, so they stand in the agents' and desks' style.
 */
export function townOutline(canvas: TownCanvas, color = TOWN_OUTLINE) {
  const [silhouette, s] = townCanvas(canvas.width, canvas.height);
  s.drawImage(canvas, 0, 0);
  s.globalCompositeOperation = "source-in";
  s.fillStyle = color;
  s.fillRect(0, 0, canvas.width, canvas.height);
  const [result, r] = townCanvas(canvas.width, canvas.height);
  for (const [dx, dy] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ] as const)
    r.drawImage(silhouette, dx, dy);
  r.drawImage(canvas, 0, 0);
  return result;
}

/** Draw a sprite with a one-pixel border reserved for its outline. */
export function townSprite(
  width: number,
  height: number,
  draw: (rect: Rect, disc: Disc) => void,
  outlineColor: string | null = TOWN_OUTLINE,
) {
  const [canvas, context] = townCanvas(width + 2, height + 2);
  const rect: Rect = (x, y, w, h, color) => {
    context.fillStyle = color;
    context.fillRect(x + 1, y + 1, w, h);
  };
  const disc: Disc = (cx, cy, r, color) => {
    context.fillStyle = color;
    for (let y = -r; y <= r; y += 1)
      for (let x = -r; x <= r; x += 1)
        if (x * x + y * y <= r * r + r * 0.6)
          context.fillRect(cx + x + 1, cy + y + 1, 1, 1);
  };
  draw(rect, disc);
  return outlineColor ? townOutline(canvas, outlineColor) : canvas;
}

export function townFlip(source: TownCanvas) {
  const [canvas, context] = townCanvas(source.width, source.height);
  context.translate(source.width, 0);
  context.scale(-1, 1);
  context.drawImage(source, 0, 0);
  return canvas;
}

/* ---------- characters ---------- */

const SKINS = ["#f2c9a0", "#e3ad80", "#c68a5c", "#8d5a3b", "#f7d9bb"];
const HAIRS = [
  "#2b2026",
  "#5a3825",
  "#a0522d",
  "#e8c26a",
  "#c94f4f",
  "#3d4f8f",
  "#ece4da",
  "#1f3b2c",
];
const SHIRTS = [
  "#4f7cc9",
  "#d9644a",
  "#59a86b",
  "#9b6ad6",
  "#e0b33c",
  "#3fa7a3",
  "#d65c8e",
  "#6b7a8f",
];
const PANTS = ["#2e3447", "#4a3b2f", "#30404a", "#3b3247"];

export type TownOutfit = "shirt" | "hoodie" | "coat" | "dress" | "captain";
export type TownAccessory =
  | "none"
  | "glasses"
  | "headset"
  | "scarf"
  | "badge"
  | "pencil";

/**
 * A character's appearance. `style` is the hair: 0 short, 1 long, 2 cap,
 * 3 bun, 4 shaved. An agent without a profile gets a look derived from its
 * identity (shirt, no accessory); a profile pins every field.
 */
export type TownLook = {
  skin: string;
  hair: string;
  shirt: string;
  pants: string;
  style: 0 | 1 | 2 | 3 | 4;
  outfit?: TownOutfit;
  accessory?: TownAccessory;
};

/** Deterministic appearance for an identity. */
export function townLookFor(identity: string): TownLook {
  const random = townRandom(townHash(identity) * 7 + 1);
  const pick = <T>(values: readonly T[]) =>
    values[Math.floor(random() * values.length)]!;
  return {
    skin: pick(SKINS),
    hair: pick(HAIRS),
    shirt: pick(SHIRTS),
    pants: pick(PANTS),
    style: Math.floor(random() * 3) as 0 | 1 | 2,
  };
}

export type TownDirection = "down" | "up" | "left" | "right";
/**
 * `scratch`: seated, scratching its head with one hand (confused).
 * `slump`: seated with its head sunk into its shoulders and its arms hanging
 * (out of fuel: stopped on its usage limit).
 */
export type TownPose = "stand" | "sit" | "scratch" | "carry" | "slump";

const NAVY = "#1f2a44";
const NAVY_DARK = "#141c30";
const GOLD = "#ffd166";
const FRAME = "#2a2a2a";
const LENS = "#9fd3ff";
const HEADSET = "#30343c";
const SCARF = "#d9644a";

function drawCharacter(
  paint: Rect,
  look: TownLook,
  dir: TownDirection,
  frame: number,
  pose: TownPose,
  blink: boolean,
) {
  // Slumped, the head (every row above the neck) sinks two rows.
  const R: Rect =
    pose === "slump"
      ? (x, y, w, h, color) => paint(x, y < 7 ? y + 2 : y, w, h, color)
      : paint;
  const { skin, hair, shirt, pants, style } = look;
  const outfit = look.outfit ?? "shirt";
  const accessory = look.accessory ?? "none";
  // A coat or a captain's jacket covers the shirt; the shirt shows inside.
  const top =
    outfit === "coat" ? "#eef0ea" : outfit === "captain" ? NAVY : shirt;
  const sd = townShade(top, -0.28);
  const sl = townShade(top, 0.25);
  const hl = townShade(hair, 0.3);
  const hd = townShade(hair, -0.25);
  const sk2 = townShade(skin, -0.18);
  const shoe = "#2b2433";
  const eye = "#231d2b";
  const cap = townShade(shirt, -0.42);
  const seated = pose === "sit" || pose === "scratch" || pose === "slump";
  if (dir !== "right") {
    if (outfit === "dress") {
      R(2, 12, 8, 3, top);
      R(2, 14, 8, 1, sd);
      if (!seated) {
        R(3, 15, 2, 1, skin);
        R(7, 15, 2, 1, skin);
        R(3, 16, 2, 1, shoe);
        R(7, 16, 2, 1, shoe);
      }
    } else if (!seated) {
      const lUp = frame === 1;
      const rUp = frame === 3;
      R(3, 13, 6, 1, pants);
      R(3, 14, 2, lUp ? 1 : 2, pants);
      R(7, 14, 2, rUp ? 1 : 2, pants);
      R(5, 14, 2, 1, townShade(pants, -0.2));
      R(3, lUp ? 15 : 16, 2, 1, shoe);
      R(7, rUp ? 15 : 16, 2, 1, shoe);
    }
    R(2, 8, 8, 5, top);
    R(9, 8, 1, 5, sd);
    R(2, 12, 8, 1, sd);
    if (dir === "down") {
      if (outfit === "coat") {
        R(5, 8, 2, 5, shirt);
        R(4, 8, 1, 5, "#cfd3c8");
      } else if (outfit === "hoodie") {
        R(4, 8, 4, 1, sl);
        R(5, 10, 2, 2, sd);
      } else if (outfit === "captain") {
        R(5, 8, 2, 5, GOLD);
        R(2, 8, 1, 1, GOLD);
        R(9, 8, 1, 1, GOLD);
      } else R(5, 8, 2, 2, sl);
    }
    if (pose === "scratch") {
      R(1, 8, 1, 2, top);
      R(2, 10, 1, 1, skin);
      R(10, 4, 1, 5, sd);
      R(10, 2, 2, 2, skin);
    } else if (pose === "slump") {
      R(1, 8, 1, 4, top);
      R(10, 8, 1, 4, sd);
      R(1, 12, 1, 1, skin);
      R(10, 12, 1, 1, skin);
    } else if (pose === "sit") {
      R(1, 8, 1, 2, top);
      R(10, 8, 1, 2, sd);
      R(2, frame ? 9 : 10, 1, 1, skin);
      R(9, frame ? 10 : 9, 1, 1, skin);
    } else if (pose === "carry") {
      R(1, 4, 1, 5, top);
      R(10, 4, 1, 5, sd);
      R(1, 3, 1, 1, skin);
      R(10, 3, 1, 1, skin);
    } else {
      const lh = frame === 3 ? 12 : 11;
      const rh = frame === 1 ? 12 : 11;
      R(1, 8, 1, lh - 8, top);
      R(10, 8, 1, rh - 8, sd);
      R(1, lh, 1, 1, skin);
      R(10, rh, 1, 1, skin);
    }
    R(5, 7, 2, 1, sk2);
    if (dir === "down") {
      R(3, 3, 6, 3, skin);
      R(4, 6, 4, 1, skin);
      R(4, 4, 1, 1, blink ? sk2 : eye);
      R(7, 4, 1, 1, blink ? sk2 : eye);
      R(3, 5, 1, 1, "#e9a3a0");
      R(8, 5, 1, 1, "#e9a3a0");
      if (style === 2) {
        R(3, 0, 6, 1, cap);
        R(2, 1, 8, 2, cap);
        R(2, 3, 9, 1, townShade(cap, -0.25));
        R(4, 1, 2, 1, townShade(cap, 0.25));
      } else if (style === 4) {
        R(3, 1, 6, 2, skin);
        R(3, 2, 6, 1, townShade(hair, 0.1));
      } else {
        R(3, 0, 6, 1, hair);
        R(2, 1, 8, 2, hair);
        R(2, 3, 1, 1, hair);
        R(9, 3, 1, 1, hair);
        R(3, 3, 3, 1, hair);
        R(4, 1, 2, 1, hl);
        if (style === 1) {
          R(2, 4, 1, 4, hair);
          R(9, 4, 1, 4, hair);
        }
        if (style === 3) R(9, 0, 2, 2, hair);
      }
      if (outfit === "captain") {
        R(2, 0, 8, 2, NAVY);
        R(1, 2, 10, 1, NAVY_DARK);
        R(5, 0, 2, 1, GOLD);
      }
      if (accessory === "glasses") {
        R(3, 4, 6, 1, FRAME);
        R(3, 4, 1, 1, LENS);
        R(8, 4, 1, 1, LENS);
      } else if (accessory === "headset") {
        R(2, 1, 8, 1, HEADSET);
        R(1, 3, 2, 3, HEADSET);
        R(9, 3, 2, 3, HEADSET);
        R(9, 6, 1, 1, "#ff7a6b");
      } else if (accessory === "scarf") {
        R(2, 7, 8, 2, SCARF);
        R(3, 9, 2, 2, townShade(SCARF, -0.2));
      } else if (accessory === "badge") {
        R(3, 9, 2, 2, GOLD);
        R(3, 9, 1, 1, "#fff3c4");
      } else if (accessory === "pencil") {
        R(9, 0, 1, 4, "#e0b33c");
        R(9, 0, 1, 1, "#ff9fb0");
      }
    } else {
      if (style === 4) R(3, 1, 6, 5, townShade(skin, -0.05));
      else {
        R(3, 0, 6, 1, hair);
        R(2, 1, 8, 5, hair);
        R(3, 6, 6, 1, hd);
        R(4, 1, 2, 1, hl);
        if (style === 1) R(2, 6, 8, 2, hair);
        if (style === 3) R(4, 0, 4, 2, hd);
      }
      if (style === 2) {
        R(3, 0, 6, 1, cap);
        R(2, 1, 8, 2, cap);
      }
      if (outfit === "captain") {
        R(2, 0, 8, 2, NAVY);
        R(1, 2, 10, 1, NAVY_DARK);
      }
      if (accessory === "headset") R(2, 1, 8, 1, HEADSET);
      if (accessory === "scarf") R(2, 7, 8, 2, SCARF);
    }
    return;
  }
  if (outfit === "dress") {
    R(3, 12, 6, 3, top);
    if (!seated) {
      R(4, 15, 2, 1, skin);
      R(4, 16, 3, 1, shoe);
    }
  } else if (!seated) {
    if (frame % 2 === 0) {
      R(4, 13, 4, 3, pants);
      R(4, 16, 5, 1, shoe);
    } else {
      R(3, 13, 2, 2, townShade(pants, -0.2));
      R(2, 15, 3, 1, shoe);
      R(6, 13, 2, 3, pants);
      R(6, 16, 3, 1, shoe);
    }
  }
  R(3, 8, 6, 5, top);
  R(3, 12, 6, 1, sd);
  R(8, 8, 1, 4, sd);
  if (pose === "carry") {
    R(6, 3, 2, 6, sd);
    R(7, 3, 1, 1, skin);
  } else if (frame === 1) {
    R(6, 8, 2, 3, sd);
    R(7, 11, 1, 1, skin);
  } else if (frame === 3) {
    R(4, 8, 2, 3, sd);
    R(3, 11, 1, 1, skin);
  } else {
    R(5, 8, 2, 4, sd);
    R(5, 12, 2, 1, skin);
  }
  R(5, 7, 2, 1, sk2);
  R(4, 3, 5, 4, skin);
  R(9, 4, 1, 1, skin);
  R(5, 4, 1, 1, sk2);
  R(7, 4, 1, 1, blink ? sk2 : eye);
  if (style === 2) {
    R(4, 0, 5, 1, cap);
    R(3, 1, 7, 2, cap);
    R(8, 3, 3, 1, townShade(cap, -0.25));
    R(3, 3, 2, 2, hair);
  } else if (style === 4) {
    R(4, 1, 5, 2, skin);
  } else {
    R(4, 0, 5, 1, hair);
    R(3, 1, 7, 2, hair);
    R(3, 3, 2, 3, hair);
    R(6, 3, 2, 1, hair);
    R(5, 1, 2, 1, hl);
    if (style === 1) R(3, 6, 2, 2, hair);
    if (style === 3) R(2, 0, 2, 2, hair);
  }
  if (outfit === "captain") {
    R(3, 0, 7, 2, NAVY);
    R(3, 2, 8, 1, NAVY_DARK);
  }
  if (accessory === "glasses") {
    R(6, 4, 3, 1, FRAME);
    R(7, 4, 1, 1, LENS);
  } else if (accessory === "headset") {
    R(4, 1, 1, 4, HEADSET);
    R(3, 3, 2, 2, HEADSET);
    R(5, 6, 3, 1, HEADSET);
  } else if (accessory === "scarf") R(3, 7, 6, 2, SCARF);
  else if (accessory === "pencil") R(8, 0, 1, 3, "#e0b33c");
}

const characterCache = new Map<string, TownCanvas>();

export function townLookKey(look: TownLook) {
  return `${look.skin}${look.hair}${look.shirt}${look.pants}${look.style}${look.outfit ?? ""}${look.accessory ?? ""}`;
}

/** A 14x20 character frame, cached by appearance. */
export function townCharacter(
  look: TownLook,
  dir: TownDirection,
  frame: number,
  pose: TownPose,
  blink: boolean,
): TownCanvas {
  const key = `${townLookKey(look)}|${dir}|${frame}|${pose}|${blink ? 1 : 0}`;
  let canvas = characterCache.get(key);
  if (canvas) return canvas;
  canvas =
    dir === "left"
      ? townFlip(townCharacter(look, "right", frame, pose, blink))
      : townSprite(12, 18, (R) =>
          drawCharacter(R, look, dir, frame, pose, blink),
        );
  characterCache.set(key, canvas);
  return canvas;
}

/* ---------- furniture and scenery ---------- */

const WOOD = "#b07a4a";

/** A desk is its terminal's colour, kept warm by a little of the wood. */
export const TOWN_DESK_COLORS = Object.fromEntries(
  TERMINAL_COLORS.map((color) => {
    const [r, g, b] = rgb(TERMINAL_COLOR_HEX[color]);
    const [wr, wg, wb] = rgb(WOOD);
    const mix = (a: number, w: number) => Math.round(a * 0.7 + w * 0.3);
    const n = (1 << 24) | (mix(r, wr) << 16) | (mix(g, wg) << 8) | mix(b, wb);
    return [color, `#${n.toString(16).slice(1)}`];
  }),
) as Record<TerminalColor, string>;
export const TOWN_KIND_LOGOS: Record<string, string> = {
  claude: "#e0835f",
  codex: "#f0f0f0",
  gemini: "#7aa5ff",
} /* world-read-allow harness_display: Brand logo paint */;

/** Every status bubble, over the head or (`side`) beside it. */
function townBubbles(side: boolean) {
  const bubble = (draw: (R: Rect) => void, width?: number) =>
    townBubble(draw, width, side);
  return {
    // An exclamation mark is urgent lifecycle blocking.
    blocked: bubble((R) => {
      R(5, 1, 2, 5, "#e8820c");
      R(5, 8, 2, 1, "#e8820c");
    }),
    // A quieter question mark belongs to an open ledger ask.
    ask: bubble((R) => {
      const c = "#4f7cc9";
      R(4, 1, 3, 1, c);
      R(3, 2, 1, 2, c);
      R(7, 2, 1, 2, c);
      R(6, 4, 1, 1, c);
      R(5, 5, 1, 2, c);
      R(5, 8, 1, 1, c);
    }),
    // A distinct, purple pair of question marks: the state is unknown.
    confused: bubble((R) => {
      const c = "#8e5cc2";
      R(2, 1, 3, 1, c);
      R(1, 2, 1, 2, c);
      R(5, 2, 1, 2, c);
      R(4, 4, 1, 1, c);
      R(3, 5, 1, 2, c);
      R(3, 8, 1, 1, c);
      R(7, 3, 2, 1, c);
      R(9, 4, 1, 1, c);
      R(8, 5, 1, 1, c);
      R(8, 6, 1, 1, c);
      R(8, 8, 1, 1, c);
    }),
    // Cursing in the reception overflow crowd: #@! in a wider bubble.
    curse: bubble((R) => {
      const c = "#c43d3d";
      R(1, 2, 1, 5, c);
      R(3, 2, 1, 5, c);
      R(0, 3, 5, 1, c);
      R(0, 5, 5, 1, c);
      R(7, 2, 3, 1, c);
      R(6, 3, 1, 3, c);
      R(10, 3, 1, 2, c);
      R(8, 4, 3, 1, c);
      R(7, 6, 4, 1, c);
      R(12, 2, 2, 3, c);
      R(12, 6, 2, 1, c);
    }, 15),
    // Asleep at the desk or on the lobby floor.
    sleep: bubble((R) => {
      const c = "#6b7a8f";
      R(3, 2, 4, 1, c);
      R(5, 3, 1, 1, c);
      R(4, 4, 1, 1, c);
      R(3, 5, 4, 1, c);
      R(7, 6, 2, 1, c);
      R(8, 7, 1, 1, c);
      R(7, 8, 2, 1, c);
    }),
    // Typing dots, one frame per lit dot.
    typing0: bubble((R) => {
      R(2, 5, 1, 1, "#4f7cc9");
      R(5, 5, 1, 1, "#b9c3d1");
      R(8, 5, 1, 1, "#b9c3d1");
    }),
    typing1: bubble((R) => {
      R(2, 5, 1, 1, "#b9c3d1");
      R(5, 5, 1, 1, "#4f7cc9");
      R(8, 5, 1, 1, "#b9c3d1");
    }),
    typing2: bubble((R) => {
      R(2, 5, 1, 1, "#b9c3d1");
      R(5, 5, 1, 1, "#b9c3d1");
      R(8, 5, 1, 1, "#4f7cc9");
    }),
    done: bubble((R) => {
      for (const [x, y] of [
        [2, 5],
        [3, 6],
        [4, 7],
        [5, 6],
        [6, 5],
        [7, 4],
        [8, 3],
      ] as const)
        R(x, y, 1, 2, "#2f9e55");
    }),
    fuel: bubble(townFuelPaint, TOWN_FUEL_BUBBLE_WIDTH),
    quiet: bubble(townQuietPaint),
    idle: bubble((R) => {
      R(3, 4, 5, 4, "#8a5a3c");
      R(8, 5, 1, 2, "#8a5a3c");
      R(4, 4, 3, 1, "#c9925f");
      R(4, 2, 1, 1, "#b9b9b9");
      R(6, 1, 1, 1, "#b9b9b9");
    }),
  };
}

export type TownStaticSprites = ReturnType<typeof buildTownSprites>;

/** Build every non-character sprite once. */
const tree = (c1: string, c2: string, c3: string, c4: string) =>
  townSprite(
    32,
    42,
    (R, D) => {
      R(13, 28, 6, 13, "#6b4a2f");
      R(13, 28, 2, 13, "#86603e");
      D(16, 17, 13, c1);
      D(10, 19, 8, c2);
      D(22, 20, 8, c2);
      D(15, 12, 9, c3);
      D(11, 9, 5, c4);
      D(21, 12, 4, c3);
      R(9, 7, 2, 1, townShade(c4, 0.3));
      R(19, 9, 1, 1, townShade(c4, 0.3));
    },
    "#1b2a1f",
  );

let trees: readonly TownCanvas[] | null = null;
/** The town's broadleaf trees (two greens and a blossom), drawn once. */
export function townTrees() {
  trees ??= [
    tree("#2e6a39", "#357a40", "#428f48", "#5aa857"),
    tree("#2a5f3a", "#2f6e44", "#3a8150", "#4f9a5c"),
    tree("#8a4a6a", "#a5587c", "#c7739a", "#e7a2bf"),
  ];
  return trees;
}

/**
 * A status bubble over an agent's head, its tail pointing down; or, `side`,
 * beside the head on its left, its tail pointing right (townSeatBubble.ts).
 */
export const townBubble = (draw: (R: Rect) => void, width = 11, side = false) =>
  townSprite(side ? width + 2 : width, side ? 10 : 12, (R) => {
    const w = "#fffaf0";
    const tail = (width - 1) / 2;
    R(1, 0, width - 2, 10, w);
    R(0, 1, width, 8, w);
    if (side) {
      R(width, 3, 1, 3, w);
      R(width + 1, 4, 1, 1, w);
    } else {
      R(tail - 1, 10, 3, 1, w);
      R(tail, 11, 1, 1, w);
    }
    R(1, 9, width - 2, 1, "#e3dac8");
    draw(R);
  });

/** Out of fuel: an empty red fuel can beside a small clock. */
export const TOWN_FUEL_BUBBLE_WIDTH = 15;
export function townFuelPaint(R: Rect) {
  const can = "#c43d3d";
  R(1, 3, 5, 6, can);
  R(2, 2, 2, 1, can);
  R(4, 1, 2, 1, "#6b7a8f");
  R(2, 4, 3, 3, "#f3d9c8");
  R(2, 7, 3, 1, "#7d2424");
  const clock = "#4f6a8f";
  R(9, 2, 3, 1, clock);
  R(8, 3, 1, 3, clock);
  R(12, 3, 1, 3, clock);
  R(9, 6, 3, 1, clock);
  R(10, 3, 1, 2, clock);
  R(11, 4, 1, 1, clock);
}

/**
 * Working, but the session has not moved (#1130): an hourglass whose sand
 * has run down. It stays still under calm or reduced motion too.
 */
export function townQuietPaint(R: Rect) {
  const wood = "#8a5a3c";
  const glass = "#8fa3b8";
  const sand = "#d9a441";
  R(3, 1, 5, 1, wood);
  R(3, 8, 5, 1, wood);
  R(3, 2, 1, 1, glass);
  R(7, 2, 1, 1, glass);
  R(4, 2, 3, 1, sand);
  R(4, 3, 1, 1, glass);
  R(6, 3, 1, 1, glass);
  R(5, 3, 1, 1, sand);
  R(5, 4, 1, 1, glass);
  R(4, 5, 1, 1, glass);
  R(6, 5, 1, 1, glass);
  R(3, 6, 1, 2, glass);
  R(7, 6, 1, 2, glass);
  R(5, 6, 1, 1, sand);
  R(4, 7, 3, 1, sand);
}

/** A bus stop sign's size in world pixels, without its outline. */
export const TOWN_BUS_STOP_SIGN = { width: 24, height: 62 } as const;

/**
 * A London bus stop sign: a dark pole under a flag with the red roundel (a
 * ring crossed by a bar). While agents wait the flag is red and the roundel
 * white. The pole's foot is at the sign's bottom, 11 px from its left.
 */
function townBusStopSign(waiting: boolean) {
  const { width, height } = TOWN_BUS_STOP_SIGN;
  const pole = "#3b3b3b";
  const flag = waiting ? "#d4252b" : "#f6f2e6";
  const mark = waiting ? "#ffffff" : "#d4252b";
  return townSprite(width, height, (R, D) => {
    R(10, 20, 3, height - 20, pole);
    R(0, 0, width, 20, pole);
    R(1, 1, width - 2, 18, flag);
    D(12, 10, 7, mark);
    D(12, 10, 4, flag);
    R(1, 9, width - 2, 3, mark);
  });
}

/**
 * Apartments' bus stop, where every bus ends: the stop sign's pole under a
 * green flag with a white house, the colour of Apartments' front door.
 */
function townBusTerminusSign() {
  const { width, height } = TOWN_BUS_STOP_SIGN;
  const pole = "#3b3b3b";
  const flag = "#2f7d4f";
  const mark = "#ffffff";
  return townSprite(width, height, (R) => {
    R(10, 20, 3, height - 20, pole);
    R(0, 0, width, 20, pole);
    R(1, 1, width - 2, 18, flag);
    // A house: roof stepped up to a ridge, walls, and a door in them.
    R(11, 3, 2, 1, mark);
    R(9, 4, 6, 1, mark);
    R(7, 5, 10, 1, mark);
    R(5, 6, 14, 1, mark);
    R(7, 7, 10, 9, mark);
    R(11, 11, 2, 5, flag);
  });
}

export function buildTownSprites() {
  const tableOf = (W: number, w: string) =>
    townSprite(W, 32, (R) => {
      R(0, 0, W, 24, w);
      R(0, 0, W, 1, townShade(w, 0.28));
      R(0, 11, W, 2, townShade(w, -0.16));
      R(0, 13, W, 1, townShade(w, 0.12));
      R(0, 23, W, 1, townShade(w, -0.1));
      R(0, 24, W, 6, townShade(w, -0.24));
      R(0, 24, W, 1, townShade(w, -0.42));
      R(2, 30, 3, 2, townShade(w, -0.55));
      R(W - 5, 30, 3, 2, townShade(w, -0.55));
      if (W > 40) R(W / 2 - 2, 30, 4, 2, townShade(w, -0.55));
    });
  const table = Object.fromEntries(
    TERMINAL_COLORS.map((c) => [c, tableOf(64, TOWN_DESK_COLORS[c])]),
  ) as Record<TerminalColor, TownCanvas>;
  /** The small table of a solo or face-to-face desk. */
  const tableSmall = Object.fromEntries(
    TERMINAL_COLORS.map((c) => [c, tableOf(36, TOWN_DESK_COLORS[c])]),
  ) as Record<TerminalColor, TownCanvas>;
  const lid = (logo: string) =>
    townSprite(14, 7, (R) => {
      R(0, 0, 14, 5, "#5d6574");
      R(0, 0, 14, 1, "#7d8697");
      R(6, 2, 2, 2, logo);
      R(1, 5, 12, 2, "#3a404b");
    });
  return {
    table,
    tableSmall,
    chair: townSprite(14, 11, (R) => {
      R(1, 0, 12, 8, "#3b4354");
      R(2, 1, 10, 1, "#56617b");
      R(0, 5, 2, 5, "#2a303d");
      R(12, 5, 2, 5, "#2a303d");
      R(1, 8, 12, 2, "#30374a");
    }),
    chairBack: townSprite(14, 10, (R) => {
      R(1, 0, 12, 7, "#343b4b");
      R(2, 1, 10, 1, "#4c566d");
      R(5, 7, 4, 3, "#262c38");
    }),
    lid: Object.fromEntries(
      Object.entries(TOWN_KIND_LOGOS).map(([kind, logo]) => [kind, lid(logo)]),
    ) as Record<string, TownCanvas>,
    lidOff: lid("#6a707b"),
    /** Finished work waiting on the desk: a stack of pages with a green tab. */
    papers: townSprite(11, 9, (R) => {
      R(1, 3, 9, 6, "#c9c0ad");
      R(0, 1, 9, 6, "#e8e1d0");
      R(1, 0, 9, 6, "#fffaf0");
      R(2, 2, 6, 1, "#9aa3ad");
      R(2, 4, 5, 1, "#9aa3ad");
      R(8, 0, 2, 3, "#5fcf7a");
    }),
    /** A plain terminal's lid: dark, with a green prompt instead of a logo. */
    lidShell: townSprite(14, 7, (R) => {
      R(0, 0, 14, 5, "#2b3340");
      R(0, 0, 14, 1, "#3d4757");
      R(4, 1, 1, 1, "#7fbf7a");
      R(5, 2, 1, 1, "#7fbf7a");
      R(4, 3, 1, 1, "#7fbf7a");
      R(7, 3, 3, 1, "#7fbf7a");
      R(1, 5, 12, 2, "#232934");
    }),
    counter: townSprite(80, 30, (R) => {
      const w = "#6d4a8e";
      R(0, 0, 80, 10, "#d9c7a6");
      R(0, 0, 80, 1, "#efe2c9");
      R(0, 10, 80, 16, w);
      R(0, 10, 80, 1, townShade(w, -0.35));
      for (let x = 6; x < 80; x += 12) R(x, 13, 6, 10, townShade(w, 0.12));
      R(30, 14, 20, 7, "#ffd166");
      R(31, 15, 18, 5, "#e3aa3a");
      R(60, 0, 5, 1, "#e9c75a");
      R(0, 26, 80, 2, townShade(w, -0.4));
    }),
    mug: townSprite(3, 4, (R) => {
      R(0, 0, 3, 4, "#f1ece2");
      R(1, 0, 1, 1, "#7a4a2c");
    }),
    cactus: townSprite(5, 7, (R) => {
      R(1, 0, 3, 4, "#5aa857");
      R(0, 1, 1, 2, "#5aa857");
      R(2, 1, 1, 1, "#86cc72");
      R(0, 4, 5, 3, "#b5623d");
    }),
    plant: townSprite(14, 22, (R, D) => {
      D(7, 6, 5, "#2f7a3c");
      D(4, 9, 4, "#3e8f45");
      D(10, 9, 4, "#3e8f45");
      D(7, 4, 3, "#5aae55");
      R(6, 12, 2, 3, "#2f6b3a");
      R(2, 15, 10, 2, "#c97a52");
      R(3, 17, 8, 5, "#b5623d");
      R(3, 17, 8, 1, "#93492b");
    }),
    sofa: townSprite(48, 21, (R) => {
      const c = "#5d6fae";
      R(0, 1, 48, 9, c);
      R(0, 1, 48, 1, townShade(c, 0.25));
      R(4, 9, 40, 7, townShade(c, 0.12));
      R(4, 9, 40, 1, townShade(c, 0.32));
      R(24, 9, 1, 7, townShade(c, -0.15));
      R(0, 4, 5, 13, townShade(c, -0.18));
      R(43, 4, 5, 13, townShade(c, -0.18));
      R(0, 16, 48, 2, townShade(c, -0.35));
      R(2, 18, 3, 3, "#3a2b22");
      R(43, 18, 3, 3, "#3a2b22");
    }),
    coffee: townSprite(14, 24, (R) => {
      R(0, 0, 14, 24, "#414857");
      R(0, 0, 14, 2, "#5a6274");
      R(2, 3, 10, 6, "#1f232c");
      R(3, 4, 3, 1, "#ff6b5b");
      R(7, 4, 4, 1, "#6fc3ff");
      R(5, 11, 4, 3, "#2a2f3a");
      R(4, 17, 6, 4, "#f1ece2");
      R(1, 21, 12, 2, "#30353f");
    }),
    cooler: townSprite(12, 26, (R) => {
      R(2, 0, 8, 10, "#9fd8f5");
      R(3, 1, 2, 7, "#d2efff");
      R(1, 10, 10, 16, "#e7ecef");
      R(1, 10, 10, 1, "#ffffff");
      R(3, 13, 2, 2, "#4f7cc9");
      R(7, 13, 2, 2, "#d9644a");
      R(1, 24, 10, 2, "#b9c0c6");
    }),
    bush: townSprite(
      18,
      12,
      (R, D) => {
        D(5, 7, 5, "#3a8044");
        D(12, 7, 5, "#3a8044");
        D(9, 5, 5, "#4b9a4d");
        R(7, 3, 2, 1, "#6fbd62");
        R(4, 6, 1, 1, "#f5e27a");
        R(13, 5, 1, 1, "#f2a5c4");
      },
      "#1b2a1f",
    ),
    lamp: townSprite(6, 30, (R) => {
      R(2, 6, 2, 22, "#2d333d");
      R(0, 0, 6, 6, "#2d333d");
      R(1, 1, 4, 4, "#ffe7a3");
      R(1, 28, 4, 2, "#2d333d");
    }),
    busStop: townBusStopSign(false),
    busStopWaiting: townBusStopSign(true),
    busTerminus: townBusTerminusSign(),
    bench: townSprite(24, 12, (R) => {
      R(0, 0, 24, 3, "#8a5a3c");
      R(0, 4, 24, 3, "#a06a45");
      R(0, 4, 24, 1, "#b98256");
      R(2, 7, 2, 5, "#3a332e");
      R(20, 7, 2, 5, "#3a332e");
    }),
    board: townSprite(30, 30, (R) => {
      R(2, 8, 2, 22, "#5a3d28");
      R(26, 8, 2, 22, "#5a3d28");
      R(0, 0, 30, 18, "#7a5536");
      R(1, 1, 28, 16, "#c9a06a");
      R(3, 3, 8, 6, "#fffaf0");
      R(13, 3, 7, 8, "#ffe79a");
      R(22, 4, 6, 5, "#bfe3ff");
      R(4, 11, 9, 4, "#ffd0d0");
      R(16, 12, 10, 3, "#fffaf0");
    }),
    bubble: townBubbles(false),
    /** Beside a top seat's head at the desk level (townSeatBubble.ts). */
    bubbleSide: townBubbles(true),
  };
}

/** Laptop facing the viewer (14x9), showing a status screen. */
export function townScreen(state: string, frame: number) {
  return townSprite(
    14,
    9,
    (R) => {
      R(0, 0, 14, 9, "#1c1722");
      R(1, 7, 12, 2, "#3a404b");
      R(
        1,
        1,
        12,
        6,
        state === "shell" ? "#102016" : state === "off" ? "#11161d" : "#0f1a26",
      );
      if (state === "working") {
        for (let i = 0; i < 3; i += 1)
          R(2, 2 + i * 2, 3 + ((frame + i * 3) % 7), 1, "#6fc3ff");
      } else if (state === "blocked") {
        R(6, 2, 2, 3, frame % 2 ? "#ffb547" : "#c98a2c");
        R(6, 6, 2, 1, frame % 2 ? "#ffb547" : "#c98a2c");
      } else if (state === "done") {
        for (const [x, y] of [
          [4, 4],
          [5, 5],
          [6, 4],
          [7, 3],
          [8, 2],
        ] as const)
          R(x, y, 1, 1, "#7be08f");
      } else if (state === "idle" || state === "unknown") {
        // A slow screensaver dot: the agent is not doing anything.
        R(2 + (frame % 9), 2 + ((frame >> 1) % 4), 1, 1, "#33465c");
      } else if (state === "shell") {
        R(2, 2, 2, 1, "#7fbf7a");
        R(5, 2, 5, 1, "#7fbf7a");
        R(2, 4, 6, 1, "#7fbf7a");
        if (frame % 2) R(2, 5, 2, 1, "#7fbf7a");
      }
    },
    null,
  );
}
