/**
 * Close-up agents: the detailed character Town shows when an agent is seen
 * up close (the desk level, portraits, the insides of places). It is drawn
 * from the same `TownLook` as today's 14 × 20 character (townSprites.ts) at
 * four art pixels per character pixel, so a frame is 56 × 80 art pixels with
 * the same footprint and feet anchor; drawn at `TOWN_AGENT_SCALE /
 * TOWN_CLOSEUP_ART` it covers exactly today's character.
 *
 * Three pieces, reused by every place that draws agents up close:
 * - `townCloseup` paints a frame (look, direction, frame, pose, blink, size,
 *   and the envelope and blanket colours of the read/letter/sleep poses);
 * - `townCrispZoom` finds the zoom at which art pixels land on whole canvas
 *   pixels;
 * - `createTownFrameCache` bounds the frames a view keeps, generating them
 *   only for agents on screen and evicting those no longer shown.
 */

import { townStubble } from "./townCloseupStubble";
import { TOWN_AGENT_SCALE } from "./townSprites";
import {
  townCanvas,
  townCharacter,
  townFlip,
  townLookKey,
  townOutline,
  townShade,
  type TownCanvas,
  type TownDirection,
  type TownPose,
} from "./townSprites";
import { type TownLook } from "../spatial/look";

/** Art pixels per pixel of today's character. */
export const TOWN_CLOSEUP_ART = 4;
/** @internal A standing close-up frame's size in art pixels (today's 14 × 20, × 4). */
export const TOWN_CLOSEUP_SIZE = { width: 56, height: 80 } as const;

/**
 * Today's poses, and three for the insides of places: `read` (seated with an
 * open book), `letter` (standing, holding an envelope) and `sleep` (lying
 * under a blanket with its eyes closed; an 80 × 56 frame, head to the left).
 */
export type TownCloseupPose = TownPose | "read" | "letter" | "sleep";

export type TownCloseupOptions = {
  /** Canvas pixels per art pixel, a whole number (default 1). */
  size?: number;
  /** The `letter` pose's envelope colour. */
  envelope?: string;
  /** The `sleep` pose's blanket colour. */
  blanket?: string;
};

type Rect = (x: number, y: number, w: number, h: number, color: string) => void;

const NAVY = "#1f2a44";
const NAVY_DARK = "#141c30";
const GOLD = "#ffd166";
const FRAME = "#2a2a2a";
const LENS = "#9fd3ff";
const HEADSET = "#30343c";
const SCARF = "#d9644a";
const PENCIL = "#e0b33c";
const COAT = "#eef0ea";
const LAPEL = "#cfd3c8";
const EYE = "#231d2b";
const WHITE = "#ffffff";
const MOUTH = "#a8524c";
const CHEEK = "#e9a3a0";
const SHOE = "#2b2433";
const PAGE = "#f6f1e2";
const BOOK = "#8a4b3a";
const SEAL = "#d9463e";
const PILLOW = "#f4f1ea";
const ENVELOPE = "#f4efe2";
const BLANKET = "#4a63c8";

type Palette = ReturnType<typeof palette>;

function palette(look: TownLook) {
  const outfit = look.outfit ?? "shirt";
  // A coat or a captain's jacket covers the shirt; the shirt shows inside.
  const top =
    outfit === "coat" ? COAT : outfit === "captain" ? NAVY : look.shirt;
  const cap = townShade(look.shirt, -0.42);
  const sd = townShade(top, -0.28);
  const sl = townShade(top, 0.25);
  return {
    ...look,
    outfit,
    accessory: look.accessory ?? "none",
    top,
    sd,
    sl,
    // Seen from the side, a carrying arm is raised across the jacket, so it
    // takes whichever sleeve tone stands out from it: the shade on most
    // tops, the lit tone on a dark one (the captain's navy).
    carried: contrast(sd, top) >= contrast(sl, top) ? sd : sl,
    hl: townShade(look.hair, 0.3),
    hd: townShade(look.hair, -0.25),
    brow: townShade(look.hair, -0.35),
    sk2: townShade(look.skin, -0.18),
    sk3: townShade(look.skin, -0.35),
    skl: townShade(look.skin, 0.12),
    pd: townShade(look.pants, -0.2),
    pl: townShade(look.pants, 0.12),
    cap,
    capd: townShade(cap, -0.25),
    capl: townShade(cap, 0.25),
  };
}

/** A colour's relative luminance (WCAG), 0 for black to 1 for white. */
function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const c = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** @internal The contrast ratio of two colours, 1 (the same) to 21. */
export function contrast(a: string, b: string) {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

const SEATED = new Set<TownCloseupPose>(["sit", "scratch", "slump", "read"]);

/**
 * A bun: a round knot of hair 12 art pixels across and 10 tall, its top-left
 * corner at (x, y), lit from the upper left and shaded where it sits on the
 * crown. Upright poses skip it under a captain's cap, which covers the
 * crown; asleep the cap is off, so the bun shows.
 */
function bun(R: Rect, p: Palette, x: number, y: number) {
  const rows = [6, 8, 10, 12, 12, 12, 12, 10, 8, 6];
  rows.forEach((w, i) => R(x + (12 - w) / 2, y + i, w, 1, p.hair));
  R(x + 3, y + 1, 3, 1, p.hl);
  R(x + 2, y + 2, 2, 2, p.hl);
  R(x + 1, y + 4, 1, 2, p.hl);
  R(x + 11, y + 3, 1, 4, p.hd);
  R(x + 10, y + 6, 1, 2, p.hd);
  R(x + 1, y + 7, 1, 1, p.hd);
  R(x + 2, y + 8, 2, 1, p.hd);
  R(x + 8, y + 8, 2, 1, p.hd);
  R(x + 3, y + 9, 6, 1, p.hd);
}

/** Legs and shoes, front or back; `frame` 1 and 3 lift a foot. */
function legs(R: Rect, p: Palette, pose: TownCloseupPose, frame: number) {
  const seated = SEATED.has(pose);
  const walk = pose === "stand";
  const lUp = walk && frame === 1;
  const rUp = walk && frame === 3;
  if (p.outfit === "dress") {
    R(8, 48, 32, 4, p.top);
    R(6, 52, 36, 4, p.top);
    if (!seated) {
      R(4, 56, 40, 4, p.top);
      R(4, 59, 40, 1, p.sd);
      R(38, 52, 4, 7, p.sd);
      R(15, 60, 4, lUp ? 2 : 4, p.skin);
      R(29, 60, 4, rUp ? 2 : 4, p.skin);
      R(14, lUp ? 61 : 64, 6, 4, SHOE);
      R(28, rUp ? 61 : 64, 6, 4, SHOE);
    } else R(6, 55, 36, 1, p.sd);
    return;
  }
  if (seated) return;
  R(12, 52, 24, 4, p.pants);
  R(20, 54, 8, 6, p.pd);
  R(12, 56, 8, lUp ? 4 : 8, p.pants);
  R(28, 56, 8, rUp ? 4 : 8, p.pants);
  R(12, 52, 2, lUp ? 8 : 12, p.pl);
  R(34, 52, 2, rUp ? 8 : 12, p.pd);
  R(11, lUp ? 60 : 64, 10, 4, SHOE);
  R(27, rUp ? 60 : 64, 10, 4, SHOE);
  R(12, lUp ? 60 : 64, 3, 1, townShade(SHOE, 0.3));
  R(28, rUp ? 60 : 64, 3, 1, townShade(SHOE, 0.3));
}

/** The torso and the outfit's details, front (`front`) or back. */
function torso(R: Rect, p: Palette, pose: TownCloseupPose, front: boolean) {
  const seated = SEATED.has(pose);
  R(20, 28, 8, 4, p.sk2);
  R(10, 32, 28, 2, p.top);
  R(8, 34, 32, 18, p.top);
  R(8, 34, 2, 16, p.sl);
  R(36, 34, 4, 18, p.sd);
  R(8, 50, 32, 2, p.sd);
  if (p.outfit === "coat" && !seated) {
    // The coat's long hem over the trousers, split at the back.
    R(8, 52, 32, 6, p.top);
    R(36, 52, 4, 6, p.sd);
    R(23, 52, 2, 6, LAPEL);
  }
  if (p.outfit === "dress") R(8, 44, 32, 2, p.sd);
  if (p.outfit === "captain") {
    R(4, 32, 10, 2, GOLD);
    R(34, 32, 10, 2, GOLD);
    R(4, 34, 10, 1, townShade(GOLD, -0.25));
    R(34, 34, 10, 1, townShade(GOLD, -0.25));
    R(8, 48, 32, 2, NAVY_DARK);
    if (front) R(22, 48, 4, 2, GOLD);
  }
  if (!front) {
    if (p.outfit === "hoodie") {
      R(12, 30, 24, 6, p.sl);
      R(14, 35, 20, 1, p.sd);
    } else R(18, 32, 12, 2, p.sd);
    return;
  }
  switch (p.outfit) {
    case "shirt":
      R(22, 32, 4, 3, p.sk2);
      R(18, 32, 4, 3, p.sl);
      R(26, 32, 4, 3, p.sl);
      R(23, 37, 2, 1, p.sd);
      R(23, 42, 2, 1, p.sd);
      R(28, 38, 6, 5, townShade(p.top, -0.12));
      R(28, 38, 6, 1, p.sd);
      break;
    case "hoodie":
      R(14, 32, 20, 3, p.sl);
      R(20, 32, 8, 2, p.sd);
      R(20, 35, 1, 7, p.sl);
      R(27, 35, 1, 7, p.sl);
      R(16, 42, 16, 7, p.sd);
      R(16, 42, 16, 1, townShade(p.top, -0.4));
      break;
    case "coat":
      R(20, 32, 8, 14, p.shirt);
      R(16, 32, 4, 12, LAPEL);
      R(28, 32, 4, 12, LAPEL);
      R(31, 44, 2, 2, "#9aa09a");
      R(31, 50, 2, 2, "#9aa09a");
      R(11, 46, 6, 1, LAPEL);
      break;
    case "dress":
      R(18, 32, 12, 2, p.sl);
      R(22, 32, 4, 2, p.sk2);
      break;
    case "captain":
      R(20, 32, 8, 5, "#f4f4f0");
      R(23, 34, 2, 4, NAVY_DARK);
      for (const y of [37, 41, 45]) {
        R(15, y, 2, 2, GOLD);
        R(31, y, 2, 2, GOLD);
      }
      break;
  }
}

/** Arms and hands, front or back, per pose. */
function arms(
  R: Rect,
  p: Palette,
  pose: TownCloseupPose,
  frame: number,
  options: TownCloseupOptions,
) {
  const left = p.top;
  const right = p.sd;
  switch (pose) {
    case "sit": {
      const typing = frame % 2 === 1;
      R(4, 33, 4, 7, left);
      R(40, 33, 4, 7, right);
      R(8, 37, 4, 3, left);
      R(36, 37, 4, 3, right);
      R(8, typing ? 36 : 40, 4, 4, p.skin);
      R(36, typing ? 40 : 36, 4, 4, p.skin);
      return;
    }
    case "scratch":
      R(4, 33, 4, 7, left);
      R(8, 40, 4, 4, p.skin);
      R(40, 16, 4, 20, right);
      R(40, 8, 6, 8, p.skin);
      R(44, 8, 2, 2, p.sk2);
      return;
    case "slump":
      R(4, 33, 4, 15, left);
      R(40, 33, 4, 15, right);
      R(4, 48, 4, 4, p.skin);
      R(40, 48, 4, 4, p.skin);
      return;
    case "carry":
      R(4, 16, 4, 20, left);
      R(40, 16, 4, 20, right);
      R(4, 12, 4, 4, p.skin);
      R(40, 12, 4, 4, p.skin);
      return;
    case "read":
      R(4, 33, 4, 9, left);
      R(40, 33, 4, 9, right);
      R(12, 40, 24, 10, BOOK);
      R(13, 40, 10, 9, PAGE);
      R(25, 40, 10, 9, PAGE);
      R(23, 40, 2, 10, townShade(BOOK, -0.3));
      for (const y of [42, 44, 46]) {
        R(15, y, 6, 1, "#b8ae98");
        R(27, y, 6, 1, "#b8ae98");
      }
      R(8, 44, 4, 4, p.skin);
      R(36, 44, 4, 4, p.skin);
      return;
    case "letter": {
      const envelope = options.envelope ?? ENVELOPE;
      R(4, 33, 4, 11, left);
      R(4, 44, 4, 4, p.skin);
      R(40, 33, 4, 8, right);
      R(24, 36, 16, 11, envelope);
      R(24, 46, 16, 1, townShade(envelope, -0.25));
      for (let i = 0; i < 4; i += 1) {
        R(25 + i * 2, 37 + i, 2, 1, townShade(envelope, -0.18));
        R(37 - i * 2, 37 + i, 2, 1, townShade(envelope, -0.18));
      }
      R(30, 40, 4, 3, SEAL);
      R(38, 41, 4, 4, p.skin);
      return;
    }
    default: {
      // Standing and walking: the arms swing with the stride.
      const lh = frame === 3 ? 48 : 44;
      const rh = frame === 1 ? 48 : 44;
      R(4, 33, 4, lh - 33, left);
      R(40, 33, 4, rh - 33, right);
      R(4, lh, 4, 4, p.skin);
      R(40, rh, 4, 4, p.skin);
    }
  }
}

/** The front of the head: face, hair, headgear and accessories. */
function headFront(R: Rect, p: Palette, blink: boolean) {
  // Ears, face and chin.
  R(10, 17, 3, 6, p.skin);
  R(35, 17, 3, 6, p.skin);
  R(11, 19, 1, 2, p.sk2);
  R(36, 19, 1, 2, p.sk2);
  R(12, 10, 24, 16, p.skin);
  R(14, 26, 20, 2, p.skin);
  R(33, 12, 3, 14, townShade(p.skin, -0.08));
  R(16, 26, 16, 1, p.sk2);
  // Brows, eyes, nose, cheeks and mouth.
  R(16, 14, 4, 1, p.brow);
  R(28, 14, 4, 1, p.brow);
  if (blink) {
    R(16, 19, 4, 1, p.sk3);
    R(28, 19, 4, 1, p.sk3);
  } else {
    R(17, 17, 3, 3, EYE);
    R(28, 17, 3, 3, EYE);
    R(17, 17, 1, 1, WHITE);
    R(28, 17, 1, 1, WHITE);
  }
  R(23, 20, 2, 2, p.sk2);
  R(14, 21, 3, 2, CHEEK);
  R(31, 21, 3, 2, CHEEK);
  R(21, 24, 6, 1, MOUTH);
  R(20, 23, 1, 1, MOUTH);
  R(27, 23, 1, 1, MOUTH);
  // Hair.
  if (p.style === 4) {
    // Down to a hairline above the brows, and over the temples to the ears.
    townStubble(
      R,
      p,
      [
        [16, 4, 16, 2],
        [13, 6, 22, 2],
        [12, 8, 24, 3],
        [12, 11, 2, 3],
        [34, 11, 2, 3],
      ],
      [
        [17, 4, 6, 1],
        [14, 6, 4, 1],
        [13, 7, 2, 2],
        [14, 10, 20, 1],
      ],
    );
  } else if (p.style === 2) {
    R(11, 12, 2, 6, p.hair);
    R(35, 12, 2, 6, p.hair);
    R(14, 2, 20, 2, p.cap);
    R(12, 4, 24, 7, p.cap);
    R(16, 4, 6, 2, p.capl);
    R(23, 1, 2, 1, p.capl);
    R(10, 11, 28, 3, p.capd);
  } else {
    if (p.style === 1) {
      R(8, 12, 4, 26, p.hair);
      R(36, 12, 4, 26, p.hair);
      R(11, 16, 1, 20, p.hd);
      R(36, 16, 1, 20, p.hd);
      R(8, 36, 4, 2, p.hd);
      R(36, 36, 4, 2, p.hd);
    }
    R(16, 2, 16, 2, p.hair);
    R(13, 4, 22, 2, p.hair);
    R(11, 6, 26, 6, p.hair);
    R(12, 12, 12, 2, p.hair);
    R(11, 12, 3, 6, p.hair);
    R(34, 12, 3, 6, p.hair);
    R(16, 4, 6, 2, p.hl);
    R(13, 7, 4, 1, p.hl);
    R(29, 8, 6, 3, p.hd);
    R(24, 11, 10, 1, p.hd);
    // The bun sits on the crown, seen a little from above.
    if (p.style === 3 && p.outfit !== "captain") bun(R, p, 18, -3);
  }
  if (p.outfit === "captain") {
    R(14, 0, 20, 2, NAVY);
    R(12, 2, 24, 6, NAVY);
    R(12, 7, 24, 1, GOLD);
    R(10, 8, 28, 2, NAVY_DARK);
    R(12, 10, 24, 2, "#0d1322");
    R(22, 3, 4, 3, GOLD);
  }
  switch (p.accessory) {
    case "glasses":
      for (const x of [15, 26]) {
        R(x, 16, 7, 1, FRAME);
        R(x, 21, 7, 1, FRAME);
        R(x, 16, 1, 6, FRAME);
        R(x + 6, 16, 1, 6, FRAME);
        R(x + 5, 17, 1, 2, LENS);
      }
      R(22, 17, 4, 1, FRAME);
      R(12, 17, 3, 1, FRAME);
      R(33, 17, 3, 1, FRAME);
      break;
    case "headset":
      R(12, 3, 24, 2, HEADSET);
      R(10, 5, 2, 10, HEADSET);
      R(36, 5, 2, 10, HEADSET);
      R(7, 15, 5, 8, HEADSET);
      R(36, 15, 5, 8, HEADSET);
      R(8, 16, 1, 4, townShade(HEADSET, 0.3));
      R(11, 22, 2, 2, HEADSET);
      R(13, 24, 5, 1, HEADSET);
      R(18, 23, 2, 2, "#ff7a6b");
      break;
    case "scarf":
      R(12, 27, 24, 6, SCARF);
      R(12, 29, 24, 1, townShade(SCARF, 0.2));
      R(14, 33, 6, 3, townShade(SCARF, -0.2));
      R(15, 36, 4, 8, townShade(SCARF, -0.2));
      R(15, 44, 1, 1, SCARF);
      R(17, 44, 1, 1, SCARF);
      break;
    case "badge":
      R(12, 38, 5, 6, GOLD);
      R(12, 38, 2, 2, "#fff3c4");
      R(16, 39, 1, 5, townShade(GOLD, -0.3));
      break;
    case "pencil":
      R(37, 3, 2, 1, "#ff9fb0");
      R(37, 4, 2, 12, PENCIL);
      R(38, 4, 1, 12, townShade(PENCIL, -0.2));
      R(37, 16, 2, 2, "#3a3a3a");
      break;
  }
}

/** The back of the head. */
function headBack(R: Rect, p: Palette) {
  R(10, 17, 3, 5, p.skin);
  R(35, 17, 3, 5, p.skin);
  R(12, 10, 24, 16, p.skin);
  R(14, 26, 20, 2, p.sk2);
  if (p.style === 4) {
    // The whole back of the head, down to a hairline at the nape.
    townStubble(
      R,
      p,
      [
        [16, 4, 16, 2],
        [13, 6, 22, 2],
        [12, 8, 24, 15],
        [14, 23, 20, 1],
      ],
      [
        [17, 4, 6, 1],
        [14, 6, 4, 1],
        [13, 7, 2, 4],
        [14, 23, 20, 1],
      ],
    );
  } else {
    R(16, 2, 16, 2, p.hair);
    R(13, 4, 22, 2, p.hair);
    R(11, 6, 26, 18, p.hair);
    R(13, 24, 22, 2, p.hd);
    R(16, 4, 8, 2, p.hl);
    R(14, 8, 3, 10, p.hl);
    if (p.style === 1) {
      R(10, 24, 28, 12, p.hair);
      R(12, 36, 24, 2, p.hd);
    }
    if (p.style === 3 && p.outfit !== "captain") bun(R, p, 18, -3);
    if (p.style === 2) {
      R(14, 2, 20, 2, p.cap);
      R(12, 4, 24, 8, p.cap);
      R(18, 12, 12, 1, p.capd);
    }
  }
  if (p.outfit === "captain") {
    R(14, 0, 20, 2, NAVY);
    R(12, 2, 24, 6, NAVY);
    R(10, 8, 28, 2, NAVY_DARK);
  }
  if (p.accessory === "headset") {
    R(12, 3, 24, 2, HEADSET);
    R(7, 15, 5, 8, HEADSET);
    R(36, 15, 5, 8, HEADSET);
  }
  if (p.accessory === "scarf") R(12, 27, 24, 6, SCARF);
  if (p.accessory === "pencil") R(37, 4, 2, 12, PENCIL);
}

/** The right side view; the left frame mirrors it. */
function side(
  R: Rect,
  p: Palette,
  pose: TownCloseupPose,
  frame: number,
  blink: boolean,
  options: TownCloseupOptions,
) {
  const seated = SEATED.has(pose);
  if (p.outfit === "dress") {
    R(12, 48, 24, 4, p.top);
    R(10, 52, 28, seated ? 4 : 8, p.top);
    if (!seated) {
      R(10, 59, 28, 1, p.sd);
      R(18, 60, 6, 4, p.skin);
      R(18, 64, 12, 4, SHOE);
    }
  } else if (!seated) {
    if (frame % 2 === 0) {
      R(16, 52, 16, 12, p.pants);
      R(16, 52, 3, 12, p.pd);
      R(16, 64, 20, 4, SHOE);
    } else {
      R(12, 52, 8, 8, p.pd);
      R(8, 60, 12, 4, SHOE);
      R(24, 52, 8, 12, p.pants);
      R(24, 64, 12, 4, SHOE);
    }
  }
  R(20, 28, 8, 4, p.sk2);
  R(12, 32, 24, 20, p.top);
  R(12, 32, 3, 18, p.sd);
  R(12, 50, 24, 2, p.sd);
  if (p.outfit === "coat" && !seated) {
    R(12, 52, 24, 6, p.top);
    R(12, 52, 3, 6, p.sd);
  }
  if (p.outfit === "coat") R(30, 32, 3, 12, LAPEL);
  if (p.outfit === "hoodie") R(10, 30, 6, 8, p.sl);
  if (p.outfit === "shirt") R(26, 32, 6, 2, p.sl);
  if (p.outfit === "dress") R(12, 44, 24, 2, p.sd);
  if (p.outfit === "captain") {
    R(16, 32, 10, 2, GOLD);
    R(33, 38, 2, 2, GOLD);
    R(33, 44, 2, 2, GOLD);
    R(12, 48, 24, 2, NAVY_DARK);
  }
  if (p.accessory === "badge") R(30, 38, 4, 5, GOLD);
  // The near arm.
  if (pose === "carry") {
    R(24, 12, 8, 24, p.carried);
    R(28, 12, 4, 4, p.skin);
  } else if (pose === "scratch") {
    R(24, 10, 6, 24, p.sd);
    R(26, 4, 6, 6, p.skin);
  } else if (pose === "read") {
    R(20, 34, 16, 6, p.sd);
    R(32, 34, 10, 9, BOOK);
    R(33, 34, 8, 7, PAGE);
    R(36, 38, 4, 4, p.skin);
  } else if (pose === "letter") {
    const envelope = options.envelope ?? ENVELOPE;
    R(20, 34, 14, 6, p.sd);
    R(32, 32, 10, 9, envelope);
    R(35, 35, 3, 2, SEAL);
    R(32, 38, 4, 4, p.skin);
  } else if (seated) {
    const typing = pose === "sit" && frame % 2 === 1;
    R(20, 34, 16, 6, p.sd);
    R(36, typing ? 34 : 36, 4, 4, p.skin);
  } else if (frame === 1) {
    R(24, 32, 8, 12, p.sd);
    R(28, 44, 4, 4, p.skin);
  } else if (frame === 3) {
    R(16, 32, 8, 12, p.sd);
    R(12, 44, 4, 4, p.skin);
  } else {
    R(20, 32, 8, 16, p.sd);
    R(20, 48, 8, 4, p.skin);
  }
  // The head in profile.
  R(16, 12, 20, 14, p.skin);
  R(18, 26, 16, 2, p.skin);
  R(36, 16, 4, 4, p.skin);
  R(38, 19, 2, 1, p.sk2);
  R(28, 14, 5, 1, p.brow);
  if (blink) R(28, 19, 4, 1, p.sk3);
  else {
    R(29, 17, 3, 3, EYE);
    R(29, 17, 1, 1, WHITE);
  }
  R(30, 21, 3, 2, CHEEK);
  R(32, 24, 3, 1, MOUTH);
  if (p.style === 4) {
    // The crown, back to above the ear, forward to a hairline over the brow.
    R(16, 5, 18, 7, p.skin);
    townStubble(
      R,
      p,
      [
        [18, 4, 14, 1],
        [16, 5, 18, 5],
        [16, 10, 12, 1],
        [16, 11, 4, 5],
      ],
      [
        [20, 4, 6, 1],
        [18, 5, 4, 1],
        [30, 9, 4, 1],
        [24, 10, 4, 1],
      ],
    );
  } else if (p.style === 2) {
    R(12, 10, 6, 8, p.hair);
    R(16, 2, 18, 2, p.cap);
    R(12, 4, 24, 6, p.cap);
    R(18, 4, 6, 2, p.capl);
    R(32, 10, 12, 3, p.capd);
  } else {
    if (p.style === 1) R(12, 20, 8, 14, p.hair);
    R(18, 2, 14, 2, p.hair);
    R(14, 4, 22, 6, p.hair);
    R(12, 8, 8, 14, p.hair);
    R(24, 10, 10, 3, p.hair);
    R(20, 4, 8, 2, p.hl);
    R(14, 16, 4, 6, p.hd);
    // The bun sits on the back of the crown.
    if (p.style === 3 && p.outfit !== "captain") bun(R, p, 11, -3);
  }
  R(20, 16, 4, 6, p.sk2);
  R(21, 18, 2, 2, p.sk3);
  if (p.outfit === "captain") {
    R(14, 0, 22, 2, NAVY);
    R(14, 2, 22, 6, NAVY);
    R(12, 8, 26, 2, NAVY_DARK);
    R(32, 9, 10, 2, NAVY_DARK);
    R(30, 3, 3, 3, GOLD);
  }
  switch (p.accessory) {
    case "glasses":
      R(22, 17, 6, 1, FRAME);
      R(27, 16, 1, 5, FRAME);
      R(33, 16, 1, 5, FRAME);
      R(27, 16, 7, 1, FRAME);
      R(27, 20, 7, 1, FRAME);
      R(32, 17, 1, 1, LENS);
      break;
    case "headset":
      R(18, 2, 4, 14, HEADSET);
      R(17, 15, 7, 8, HEADSET);
      R(24, 22, 8, 1, HEADSET);
      R(32, 22, 2, 2, "#ff7a6b");
      break;
    case "scarf":
      R(14, 27, 20, 6, SCARF);
      R(12, 33, 4, 8, townShade(SCARF, -0.2));
      break;
    case "pencil":
      R(24, 3, 2, 12, PENCIL);
      break;
  }
}

/** Lying under a blanket, head to the left, eyes closed (80 × 56). */
function sleeping(R: Rect, p: Palette, options: TownCloseupOptions) {
  const blanket = options.blanket ?? BLANKET;
  R(2, 22, 24, 20, PILLOW);
  R(2, 40, 24, 2, townShade(PILLOW, -0.15));
  if (p.style === 2) {
    R(6, 12, 20, 10, p.cap);
    R(6, 12, 6, 3, p.capl);
  } else if (p.style === 4) {
    R(8, 15, 16, 7, p.skin);
    townStubble(
      R,
      p,
      [
        [10, 14, 12, 1],
        [8, 15, 16, 5],
      ],
      [
        [10, 15, 4, 1],
        [9, 19, 14, 1],
      ],
    );
  } else {
    R(6, 14, 20, 10, p.hair);
    R(8, 12, 16, 2, p.hair);
    R(9, 14, 6, 2, p.hl);
    if (p.style === 1) R(2, 20, 6, 18, p.hair);
    if (p.style === 3) bun(R, p, 10, 3);
  }
  R(8, 22, 16, 14, p.skin);
  R(10, 36, 12, 2, p.skin);
  R(10, 28, 4, 1, p.sk3);
  R(18, 28, 4, 1, p.sk3);
  R(9, 30, 3, 2, CHEEK);
  R(20, 30, 3, 2, CHEEK);
  R(15, 33, 2, 2, MOUTH);
  if (p.accessory === "glasses") R(9, 27, 14, 1, FRAME);
  R(24, 26, 52, 22, blanket);
  R(24, 26, 52, 3, townShade(blanket, 0.2));
  for (const x of [37, 50, 63]) R(x, 29, 1, 19, townShade(blanket, -0.15));
  R(24, 46, 52, 2, townShade(blanket, -0.3));
  R(70, 22, 6, 4, blanket);
}

/** Margin, in art pixels, around the body grid (room for the outline). */
const MARGIN = 4;

/**
 * Paint a close-up frame into a new canvas: 56 × 80 art pixels (80 × 56 for
 * `sleep`), times `size`. Same footprint and feet anchor as `townCharacter`.
 * `sleep` ignores the frame and the blink and always has its eyes closed.
 */
export function townCloseup(
  look: TownLook,
  dir: TownDirection,
  frame: number,
  pose: TownCloseupPose,
  blink: boolean,
  options: TownCloseupOptions = {},
): TownCanvas {
  const size = Math.max(1, Math.round(options.size ?? 1));
  if (dir === "left" && pose !== "sleep")
    return townFlip(townCloseup(look, "right", frame, pose, blink, options));
  const sleep = pose === "sleep";
  const width = sleep ? TOWN_CLOSEUP_SIZE.height : TOWN_CLOSEUP_SIZE.width;
  const height = sleep ? TOWN_CLOSEUP_SIZE.width : TOWN_CLOSEUP_SIZE.height;
  const [canvas, context] = townCanvas(width, height);
  const paint: Rect = (x, y, w, h, color) => {
    context.fillStyle = color;
    context.fillRect(x + MARGIN, y + MARGIN, w, h);
  };
  const p = palette(look);
  if (sleep) {
    const R: Rect = (x, y, w, h, color) => paint(x - 2, y - 2, w, h, color);
    sleeping(R, p, options);
  } else {
    // Slumped, the head (every row above the neck) sinks two character
    // pixels, as today's character's does.
    const R: Rect =
      pose === "slump"
        ? (x, y, w, h, color) => paint(x, y < 28 ? y + 8 : y, w, h, color)
        : paint;
    if (dir === "right") side(R, p, pose, frame, blink, options);
    else {
      legs(R, p, pose, frame);
      torso(R, p, pose, dir === "down");
      arms(R, p, pose, frame, options);
      if (dir === "down") headFront(R, p, blink);
      else headBack(R, p);
    }
  }
  const outlined = townOutline(canvas);
  if (size === 1) return outlined;
  const [scaled, s] = townCanvas(width * size, height * size);
  s.drawImage(outlined, 0, 0, width * size, height * size);
  return scaled;
}

/** The cache key of a close-up frame. */
export function townCloseupKey(
  look: TownLook,
  dir: TownDirection,
  frame: number,
  pose: TownCloseupPose,
  blink: boolean,
  options: TownCloseupOptions = {},
) {
  return `${townLookKey(look)}|${dir}|${frame}|${pose}|${blink ? 1 : 0}|${options.size ?? 1}|${options.envelope ?? ""}|${options.blanket ?? ""}`;
}

/**
 * A bounded frame cache. `get` generates a frame on first use (callers ask
 * only for agents on screen); `tick` marks one drawn frame and evicts the
 * frames not asked for during the last `keep` ticks; past `limit` frames the
 * least recently used one is evicted at once. `evict` releases a frame (a
 * texture's GPU copy).
 */
export function createTownFrameCache<T>(options: {
  limit: number;
  keep?: number;
  evict?: (value: T) => void;
}) {
  const { limit, keep = Number.POSITIVE_INFINITY, evict } = options;
  const entries = new Map<string, { value: T; used: number }>();
  let now = 0;
  const drop = (key: string) => {
    const entry = entries.get(key);
    if (!entry) return;
    entries.delete(key);
    evict?.(entry.value);
  };
  return {
    get(key: string, make: () => T): T {
      const entry = entries.get(key);
      if (entry) {
        // Most recently used last, so the first entry is the oldest.
        entries.delete(key);
        entry.used = now;
        entries.set(key, entry);
        return entry.value;
      }
      while (entries.size >= limit) drop(entries.keys().next().value!);
      const value = make();
      entries.set(key, { value, used: now });
      return value;
    },
    tick() {
      now += 1;
      for (const [key, entry] of entries) {
        if (now - entry.used <= keep) break;
        drop(key);
      }
    },
    clear() {
      for (const key of [...entries.keys()]) drop(key);
    },
    forEach(visit: (value: T) => void) {
      for (const entry of entries.values()) visit(entry.value);
    },
    get size() {
      return entries.size;
    },
  };
}

/** Close-up frames for pages and portraits (canvases, least recently used out). */
const frames = createTownFrameCache<TownCanvas>({ limit: 256 });

/** A close-up frame from the shared bounded cache. */
export function townCloseupFrame(
  look: TownLook,
  dir: TownDirection,
  frame: number,
  pose: TownCloseupPose,
  blink: boolean,
  options: TownCloseupOptions = {},
) {
  return frames.get(
    townCloseupKey(look, dir, frame, pose, blink, options),
    () => townCloseup(look, dir, frame, pose, blink, options),
  );
}

/**
 * Whether a portrait shown at `scale` CSS pixels per pixel of today's
 * character shows its close-up on a screen of `ratio` device pixels per CSS
 * pixel. It uses Town's own switch: 2 canvas pixels per Town pixel at
 * `TOWN_AGENT_SCALE`, where one close-up art pixel covers 0.7 device pixels.
 * Smaller, the close-up would drop art pixels (a 1x screen's 28 × 40
 * reception face loses its eyes), so the portrait shows today's character,
 * crisp.
 */
export function townPortraitIsCloseup(
  scale: number,
  ratio = (typeof window === "undefined" ? 1 : window.devicePixelRatio) || 1,
) {
  return scale * ratio >= 2 * TOWN_AGENT_SCALE;
}

const portraits = createTownFrameCache<string>({ limit: 128 });
/**
 * A portrait of `look` as an image URL, standing and facing front, the same
 * character Town draws at its desk: its close-up when `closeup` (pages show it
 * smoothed), else today's character (shown pixelated).
 */
export function townPortraitOf(look: TownLook, closeup = true) {
  return portraits.get(
    `${closeup ? "closeup" : "today"}|${townLookKey(look)}`,
    () =>
      (closeup
        ? townCloseupFrame(look, "down", 0, "stand", false)
        : townCharacter(look, "down", 0, "stand", false)
      ).toDataURL(),
  );
}

/**
 * The zoom nearest `zoom` at which one art pixel (`artPixel` Town pixels at
 * zoom 1) covers a whole number of canvas pixels at the renderer's
 * `resolution`, or null when that zoom lies outside [`min`, `max`]. Generic
 * over the art: any art drawn at `artPixel` Town pixels per art pixel.
 */
export function townCrispZoom(
  artPixel: number,
  resolution: number,
  zoom: number,
  min: number,
  max: number,
): number | null {
  const unit = artPixel * resolution;
  if (!(unit > 0) || !(zoom > 0)) return null;
  const whole = Math.max(1, Math.round(zoom * unit));
  let best = whole / unit;
  for (const n of [whole - 1, whole + 1])
    if (n >= 1 && Math.abs(n / unit - zoom) < Math.abs(best - zoom))
      best = n / unit;
  return best >= min - 1e-9 && best <= max + 1e-9 ? best : null;
}

/**
 * Whether art covering `pixels` canvas pixels per art pixel is sampled
 * nearest (sharp edges) rather than smoothed: at 2 or more canvas pixels, or
 * exactly a whole number. Only art shrinking below 2 canvas pixels between
 * whole numbers is smoothed; nearest there draws uneven pixels.
 */
export function townArtSharp(pixels: number) {
  return (
    pixels >= 2 - 1e-3 ||
    (Math.abs(pixels - Math.round(pixels)) < 1e-3 && pixels >= 1 - 1e-3)
  );
}
