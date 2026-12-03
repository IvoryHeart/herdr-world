/**
 * The University's inside pictures (openspec agent-university D1, D3, D4,
 * D13): the Hiring hall and the colleges' floors painted on the boxes
 * townUniversityInside.ts lays out. Pure: what each spot or floor shows comes
 * from TownUniversityInPlace.tsx.
 */

import { HARNESS_CHOICES } from "../../../../shared/agentProfile";
import {
  type CollegeHarness,
  HARNESS_ATTACH,
} from "../../../../shared/harnessColleges";
import { mix, TOWN_COLLEGE_COLOURS } from "./townCollegeColours";
import { townCloseupFrame } from "./townCloseup";
import { TOWN_IN_PLACE_DENSITY as D, type TownBox } from "./townInPlace";
import type { TownLook } from "./townSprites";
import {
  PLAN,
  PLAN_BENCHES,
  PLAN_CROWN,
  PLAN_LIFT,
  PLAN_ROOM_Y,
  PLAN_SEATS,
  type Plan,
  plan,
  snap,
  type TownUniversityFloorsBox,
  type TownUniversityHallBox,
  TOWN_UNIVERSITY_WALKER,
  townUniversitySeats,
} from "./townUniversityInside";

/**
 * What a college's blackboard teaches: the models or efforts World passes
 * for it, or that it keeps its own model and settings.
 */
function townUniversityChalk(harness: CollegeHarness): {
  key: "models" | "effort" | "own";
  tiers: readonly string[];
} {
  const choices = HARNESS_ATTACH[harness].mapping
    ? HARNESS_CHOICES[harness]
    : undefined;
  if (choices?.models.length) return { key: "models", tiers: choices.models };
  if (choices?.efforts.length) return { key: "effort", tiers: choices.efforts };
  return { key: "own", tiers: [] };
}

const C = {
  stone: "#d9cbad",
  stoneL: "#e8dfc9",
  stoneM: "#c5b593",
  stoneD: "#9f8b6e",
  wood: "#7f5939",
  woodL: "#98704a",
  woodD: "#573b26",
  woodDD: "#3a2719",
  brass: "#c39a50",
  brassD: "#957033",
  cream: "#efe7d4",
  chalk: "#e4e7dc",
  board: "#33473d",
  ink: "#2c2a30",
} as const;
/** Book cloths for skills: one per name, muted. */
const BOOKS = [
  "#8e2f2f",
  "#2f5a8e",
  "#2f7a4f",
  "#6b3f8e",
  "#a8742a",
  "#7a2f55",
  "#2f6e6e",
  "#4a4a7a",
  "#9a4a24",
  "#3e6a2a",
].map((cloth) => mix(cloth, "#7b7466", 0.3));
const FILLERS = [
  "#5a3a2a",
  "#3e4a5a",
  "#5a4a2a",
  "#4a2e3a",
  "#2e4a3a",
  "#6a5a4a",
];

/** A stable small number from a name, for a book's cloth and height. */
function hash(text: string) {
  let value = 7;
  for (const char of text) value = (value * 31 + char.charCodeAt(0)) >>> 0;
  return value;
}

/** A plan painter: rectangles in plan units, edges on whole art pixels. */
function planPainter(context: CanvasRenderingContext2D, at: Plan) {
  const R = (x: number, y: number, w: number, h: number, color: string) => {
    const left = at.x(x);
    const top = at.y(y);
    context.fillStyle = color;
    context.fillRect(
      left,
      top,
      Math.max(1 / D, at.x(x + w) - left),
      Math.max(1 / D, at.y(y + h) - top),
    );
  };
  return R;
}

/**
 * Chalk and plate lettering, 3 × 5 glyphs: short pixel lettering on painted
 * boards; every name, count and action is a DOM label (style guide).
 */
const GLYPHS: Record<string, string> = {
  A: "010101111101101",
  B: "110101110101110",
  C: "011100100100011",
  D: "110101101101110",
  E: "111100110100111",
  F: "111100110100100",
  G: "011100101101011",
  H: "101101111101101",
  I: "111010010010111",
  J: "001001001101010",
  K: "101101110101101",
  L: "100100100100111",
  M: "101111111101101",
  N: "110101101101101",
  O: "010101101101010",
  P: "110101110100100",
  Q: "010101101110011",
  R: "110101110101101",
  S: "011100010001110",
  T: "111010010010010",
  U: "101101101101111",
  V: "101101101101010",
  W: "101101111111101",
  X: "101101010101101",
  Y: "101101010010010",
  Z: "111001010100111",
  "0": "111101101101111",
  "1": "010110010010111",
  "2": "110001010100111",
  "3": "110001010001110",
  "4": "101101111001001",
  "5": "111100110001110",
  "6": "011100110101010",
  "7": "111001010010010",
  "8": "010101010101010",
  "9": "010101011001110",
  "-": "000000111000000",
  "·": "000000010000000",
  ".": "000000000000010",
};

/** A glyph's pixel, in Town pixels: three art pixels. */
const GLYPH = 3 / D;

function letter(
  context: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  color: string,
) {
  context.fillStyle = color;
  let left = snap(x);
  const top = snap(y);
  for (const char of text.toUpperCase()) {
    const glyph = GLYPHS[char];
    if (glyph)
      for (let at = 0; at < 15; at += 1)
        if (glyph[at] === "1")
          context.fillRect(
            left + (at % 3) * GLYPH,
            top + Math.floor(at / 3) * GLYPH,
            GLYPH,
            GLYPH,
          );
    left += 4 * GLYPH;
  }
}

const lettered = (text: string) => text.length * 4 * GLYPH - GLYPH;

const painter =
  (context: CanvasRenderingContext2D) =>
  (color: string, x: number, y: number, w: number, h: number) => {
    context.fillStyle = color;
    context.fillRect(x, y, w, h);
  };

/** A hall agent to draw: its look and harness, or the + New agent spot. */
export type TownUniversityHallAgent =
  | { look: TownLook; harness: string }
  | "new"
  | null;

/**
 * The lift as the spec-stage screens drew it: a dark shaft behind a brass
 * cage of upright bars, its call plate at the top and a brass sill; in the
 * hall its car waits at the bottom, lit, behind its folding gate.
 */
function liftShaft(
  R: ReturnType<typeof planPainter>,
  [top, bottom]: readonly [number, number],
  car = false,
) {
  const [x0, x1] = PLAN_LIFT;
  const w = x1 - x0;
  R(x0, top, w, bottom - top, "#24212b");
  for (let y = top + 2; y < bottom - 2; y += 6)
    R(x0 + 1, y, w - 2, 0.3, "#2e2a36");
  if (car) {
    // The car: a brass frame round a warm lit cab, its gate's bars across.
    const ct = bottom - 30;
    R(x0 + 2, ct, w - 4, 28, C.brassD);
    R(x0 + 3, ct + 1, w - 6, 26, "#f1dfae");
    R(x0 + 3, ct + 1, w - 6, 3, "#d9bd7c");
    R(x0 + 3, bottom - 6, w - 6, 4, "#c9a76a");
    for (let x = x0 + 4; x < x1 - 3; x += 2.4) R(x, ct + 4, 0.5, 22, C.brassD);
  }
  // The cage: upright brass bars the height of the shaft.
  for (let x = x0 + 1.4; x < x1 - 0.6; x += 2.8)
    R(x, top, 0.5, bottom - top - 2, mix(C.brassD, "#24212b", 0.25));
  R(x0, top, 0.8, bottom - top, C.brass);
  R(x1 - 0.8, top, 0.8, bottom - top, C.brass);
  R(x0, bottom - 2, w, 2, C.brass);
  R(x0, bottom - 2, w, 0.5, "#e2c487");
  R(x0 + 5, top + 2, 12, 4, C.brass);
  R(x0 + 6, top + 3, 4, 2, "#2a211b");
  R(x0 + 12, top + 3, 4, 2, "#2a211b");
  R(x0 + 10.8, top + 3.6, 0.6, 0.6, C.cream);
}

/**
 * The Hiring hall as the spec-stage design drew it, toned: a cream hall
 * with arched windows between pilasters, a dark wainscot, plank floor and
 * brass chandeliers and a brass strip along its front edge, the lift's
 * brass cage with its car behind the partition at the right end. Each agent
 * stands on the planks as its close-up at Town's size on a pool of light in
 * its college's colour; a dashed + New agent spot ends the row.
 */
export function paintTownUniversityHall(
  context: CanvasRenderingContext2D,
  hall: TownUniversityHallBox,
  agents: readonly TownUniversityHallAgent[],
) {
  const at = plan(hall.hall, [6, 274], PLAN_ROOM_Y);
  const R = planPainter(context, at);
  R(6, 6, 242, 54, "#e4d9c2");
  R(6, 6, 242, 2, "#d0c3a6");
  for (const x of [38, 98, 158, 218]) {
    R(x - 9, 12, 18, 32, "#d6c8aa");
    R(x - 7, 13, 14, 30, "#ece3cf");
    // An arched window: a navy pane under a round head, mullion and bar.
    context.fillStyle = "#34405a";
    context.beginPath();
    context.ellipse(
      at.x(x),
      at.y(20),
      at.x(x + 6) - at.x(x),
      at.y(20) - at.y(14),
      0,
      Math.PI,
      0,
    );
    context.fill();
    R(x - 6, 20, 12, 22, "#34405a");
    R(x - 0.3, 15, 0.6, 27, "#d6c8aa");
    R(x - 6, 30, 12, 0.6, "#d6c8aa");
    R(x - 4, 33, 1.5, 0.6, "#56627d");
  }
  for (const x of [8, 68, 128, 188, 246]) {
    R(x - 2, 8, 4, 52, "#efe7d6");
    R(x + 1, 8, 1, 52, "#cbbd9c");
  }
  R(6, 44, 242, 16, "#634330");
  R(6, 44, 242, 0.6, "#8a6447");
  for (let x = 10; x < 248; x += 16) R(x, 46, 0.6, 13, "#503424");
  for (let y = 60; y < 88; y += 1)
    R(6, y, 242, 1, (y - 60) % 3 === 0 ? "#6a4a33" : "#76543a");
  for (let y = 60; y < 88; y += 3)
    for (let x = 6 + ((y / 3) % 2 ? 0 : 10); x < 248; x += 20)
      R(x, y + 1, 0.6, 1.4, "#56392a");
  R(6, 60, 242, 0.6, "#3c2a1e");
  for (const x of [68, 188]) {
    R(x, 6, 0.6, 5, "#2b2b2b");
    R(x - 6, 11, 13, 2, C.brass);
    for (const dx of [-5, -1, 3]) R(x + dx, 9, 1, 2, C.cream);
  }
  R(248, 6, 4, 82, C.stone);
  R(248, 6, 1, 82, C.stoneL);
  R(251, 6, 1, 82, C.stoneD);
  liftShaft(R, PLAN_ROOM_Y, true);
  // The brass strip along the hall's front edge, under the planks.
  R(6, 86.6, 242, 1.4, C.brass);
  R(6, 86.6, 242, 0.4, "#e2c487");
  const paint = painter(context);
  agents.forEach((agent, index) => {
    const spot = hall.spots[index];
    if (!spot || !agent) return;
    const a = spot.agent;
    const w = a.x1 - a.x0;
    const h = a.y1 - a.y0;
    const cx = (a.x0 + a.x1) / 2;
    if (agent === "new") {
      // A dashed spot on the planks with a faint plus, as the spec drew it.
      context.strokeStyle = "#cdb991";
      context.lineWidth = 0.5;
      context.setLineDash([1.5, 1]);
      context.strokeRect(a.x0 + 0.5, a.y0 + 2, w - 1, h - 2.5);
      context.setLineDash([]);
      paint("#cdb991", cx - 3, a.y0 + h * 0.55, 6, 1);
      paint("#cdb991", cx - 0.5, a.y0 + h * 0.55 - 2.5, 1, 6);
      return;
    }
    // A pool of light in its college's colour under the agent.
    const colours =
      TOWN_COLLEGE_COLOURS[agent.harness as CollegeHarness] ?? null;
    context.fillStyle = colours?.main ?? C.cream;
    context.globalAlpha = 0.28;
    context.beginPath();
    context.ellipse(cx, a.y1 - 0.5, w * 0.75, 2.6, 0, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = colours?.light ?? C.cream;
    context.globalAlpha = 0.45;
    context.beginPath();
    context.ellipse(cx, a.y1 - 0.5, w * 0.45, 1.4, 0, 0, Math.PI * 2);
    context.fill();
    context.globalAlpha = 1;
    const frame = townCloseupFrame(agent.look, "down", 0, "stand", false);
    context.drawImage(frame, a.x0, a.y0, w, h);
  });
}

/** How a college's floor stands, from its readiness (D4). */
export type TownUniversityFloorState = "open" | "locked" | "missing" | "stale";

/** What a college's floor shows, from World's read of its college. */
export type TownUniversityFloorPaint = {
  harness: CollegeHarness;
  state: TownUniversityFloorState;
  /** Library, Laboratory, Lecture hall: greyed when false (planned). */
  rooms: [boolean, boolean, boolean];
  /** A book per skill on the Library's shelves, by name. */
  skills: readonly string[];
  /** A rack per MCP server in the Laboratory, by name. */
  servers: readonly string[];
  /** Its students, seated in the Lecture hall: the harness's profiles. */
  students: readonly TownLook[];
};

/** Library shelf slots, two shelves of six, and Laboratory rack slots. */
const LIBRARY_SLOTS = [15, 35].flatMap((y) =>
  Array.from({ length: 6 }, (_, at) => ({ x: 12 + at * 12, y })),
);
const LAB_SLOTS = Array.from({ length: 5 }, (_, at) => 99 + at * 15);

function skillBook(
  R: ReturnType<typeof planPainter>,
  slot: { x: number; y: number },
  name: string,
) {
  const cloth = BOOKS[hash(name) % BOOKS.length]!;
  const h = 13 + (hash(`${name}h`) % 3);
  const x = slot.x + 1;
  const y = slot.y + 16 - h;
  R(x, y, 9, h, cloth);
  R(x, y, 0.6, h, mix(cloth, "#ffffff", 0.18));
  R(x + 8.4, y, 0.6, h, mix(cloth, "#000000", 0.3));
  R(x + 1, y, 7, 0.6, "#e6dbc0");
  R(x, y + 2, 9, 0.8, C.brass);
  R(x, y + h - 3, 9, 0.8, C.brass);
  R(x + 2, y + 5, 5, 3, mix(cloth, "#000000", 0.3));
  R(x + 4, y + 6, 1, 1, C.brass);
}

function fillerBooks(
  R: ReturnType<typeof planPainter>,
  slot: { x: number; y: number },
  seed: number,
) {
  let x = slot.x;
  let n = seed;
  while (x < slot.x + 10) {
    n = (n * 1103515245 + 12345) >>> 0;
    const w = 2 + (n % 2);
    const h = 9 + ((n >>> 4) % 5);
    const cloth = FILLERS[(n >>> 8) % FILLERS.length]!;
    R(x, slot.y + 16 - h, w, h, cloth);
    R(x, slot.y + 16 - h, w, 0.6, mix(cloth, "#ffffff", 0.2));
    x += w;
  }
}

function rack(R: ReturnType<typeof planPainter>, x: number) {
  const y = 22;
  R(x + 6, 11, 0.6, 11, "#2b2b2b");
  R(x, y, 13, 36, "#4f5a66");
  R(x, y, 0.6, 36, "#6f7c8a");
  R(x + 12.4, y, 0.6, 36, "#353d46");
  R(x, y, 13, 0.6, "#7c8996");
  R(x + 2, y + 2, 9, 0.6, "#353d46");
  R(x + 2, y + 4, 9, 0.6, "#353d46");
  R(x + 2, y + 7, 9, 7, "#2b333b");
  R(x + 3, y + 8, 7, 5, "#163226");
  R(x + 4, y + 10, 4, 0.6, "#5f9f7c");
  R(x + 4.5, y + 18.5, 3, 3, C.cream);
  R(x + 5.6, y + 19, 0.8, 0.8, "#b04a3f");
  R(x + 2, y + 24, 9, 2, "#22282e");
  R(x + 2, y + 30, 9, 3, C.brass);
  R(x + 3, y + 31, 7, 0.6, C.brassD);
}

/** The floor's stone shell: top band, pillars and its coloured band. */
function floorShell(R: ReturnType<typeof planPainter>, band: string) {
  R(0, 0, 280, 6, C.stoneM);
  R(0, 0, 280, 0.6, C.stoneL);
  R(0, 4, 280, 0.6, "#7d6a50");
  R(0, 5, 280, 1, "#5d4e3b");
  for (const x of [0, 274]) {
    R(x, 0, 6, 96, C.stone);
    for (let y = 0; y < 96; y += 6) R(x, y, 6, 0.4, C.stoneD);
  }
  R(5.4, 0, 0.6, 96, C.stoneD);
  R(274, 0, 0.6, 96, C.stoneD);
  R(6, 88, 268, 8, C.stone);
  R(6, 88, 268, 0.6, C.stoneL);
  R(6, 90, 268, 2, band);
  R(6, 92, 268, 0.6, mix(band, "#000000", 0.35));
  R(6, 95.4, 268, 0.6, C.stoneD);
}

function library(
  R: ReturnType<typeof planPainter>,
  colours: (typeof TOWN_COLLEGE_COLOURS)[CollegeHarness],
  skills: readonly string[],
  seed: number,
  staff: () => void,
) {
  R(6, 6, 84, 54, "#4a2e1e");
  for (let x = 8; x < 90; x += 14) R(x, 9, 0.6, 49, "#3a2316");
  R(6, 6, 84, 3, colours.main);
  R(6, 9, 84, 0.6, colours.dark);
  R(9, 12, 80, 44, "#2e1b10");
  R(9, 12, 80, 3, "#7a4e2e");
  R(9, 12, 80, 0.6, "#9a6a40");
  for (const y of [31, 51]) {
    R(9, y, 80, 2, "#7a4e2e");
    R(9, y, 80, 0.6, "#9a6a40");
  }
  R(9, 53, 80, 3, "#5e3b22");
  LIBRARY_SLOTS.forEach((slot, at) => {
    const name = skills[at];
    if (name) skillBook(R, slot, name);
    else fillerBooks(R, slot, at + seed);
  });
  R(6, 60, 84, 28, "#8f6644");
  for (let y = 61; y < 88; y += 3) {
    R(6, y, 84, 0.6, "#7e583a");
    for (let x = 6 + ((y / 3) % 2 ? 0 : 8); x < 90; x += 16)
      R(x, y + 1, 0.6, 1, "#6d4b31");
  }
  R(6, 60, 84, 0.6, "#4a2e1e");
  // The rug in the college's colour, the reading desk, lamp and globe.
  R(16, 66, 62, 19, colours.dark);
  R(17, 67, 60, 17, colours.main);
  for (let x = 18; x < 77; x += 3) {
    R(x, 68, 0.8, 0.8, colours.light);
    R(x, 82, 0.8, 0.8, colours.light);
  }
  for (let y = 69; y < 82; y += 3) {
    R(18, y, 0.8, 0.8, colours.light);
    R(76, y, 0.8, 0.8, colours.light);
  }
  staff();
  R(28, 68, 40, 6, "#7a4e2e");
  R(28, 68, 40, 0.6, "#9a6a40");
  R(28, 74, 40, 3, "#5e3b22");
  R(29, 77, 2, 6, C.woodDD);
  R(65, 77, 2, 6, C.woodDD);
  R(34, 64, 0.6, 4, C.brass);
  R(31, 62, 7, 2, "#3f7a5a");
  R(31, 62, 7, 0.6, "#5a9a74");
  R(32, 67, 5, 0.6, C.brassD);
  R(48, 69, 9, 3, "#ece3cc");
  R(52, 69, 0.6, 3, "#c4b48e");
  R(59, 66, 7, 2, BOOKS[0]!);
  R(60, 64, 6, 2, BOOKS[1]!);
  R(81, 70, 0.6, 13, C.woodD);
  R(78, 83, 7, 0.6, C.woodD);
  R(78, 67, 7, 7, "#4f6f96");
  R(79, 68, 2, 2, "#6a8f5a");
  R(81, 71, 3, 2, "#6a8f5a");
  // The ladder against the shelves.
  for (let at = 0; at < 9; at += 1) {
    R(83 + at * 0.55, 13 + at * 5, 0.6, 5, C.woodL);
    R(86 + at * 0.55, 13 + at * 5, 0.6, 5, C.woodL);
    if (at) R(83 + at * 0.55, 13 + at * 5, 4, 0.6, C.wood);
  }
}

function laboratory(
  R: ReturnType<typeof planPainter>,
  colours: (typeof TOWN_COLLEGE_COLOURS)[CollegeHarness],
  servers: readonly string[],
  staff: () => void,
) {
  const tile = mix(colours.wall, "#e6ebe6", 0.55);
  R(94, 6, 82, 54, tile);
  const grout = mix(tile, "#000000", 0.06);
  for (let x = 94; x < 176; x += 5) R(x, 6, 0.4, 54, grout);
  for (let y = 6; y < 60; y += 5) R(94, y, 82, 0.4, grout);
  R(94, 8, 82, 3, "#a8734a");
  R(94, 8, 82, 0.6, "#c99a76");
  R(94, 10.4, 82, 0.6, "#7f5434");
  servers.slice(0, LAB_SLOTS.length).forEach((_, at) => {
    rack(R, LAB_SLOTS[at]!);
  });
  for (let y = 60; y < 88; y += 4)
    for (let x = 94; x < 176; x += 4)
      R(x, y, 4, 4, ((x + y) / 4) % 2 ? "#d3d7d3" : "#bcc2be");
  R(94, 60, 82, 0.6, "#8a948f");
  staff();
  R(106, 69, 60, 5, "#3a4650");
  R(106, 69, 60, 0.6, "#4e5e69");
  R(106, 74, 60, 4, "#2b343c");
  R(107, 78, 2, 6, "#20272d");
  R(163, 78, 2, 6, "#20272d");
  R(111, 62, 13, 8, "#22282e");
  R(112, 63, 11, 5, "#163226");
  R(113, 65, 4, 0.6, "#5f9f7c");
  R(125, 64, 2, 5, "#6b7884");
  for (const [x, fluid] of [
    [136, "#7fb2cc"],
    [142, "#95bf7f"],
    [148, "#c999ad"],
    [154, "#cdb873"],
  ] as const) {
    R(x, 64, 3, 5, "#c9d6dc");
    R(x, 67, 3, 2, fluid);
    R(x + 1, 63, 1, 1, "#d9e3e8");
  }
}

function lectureHall(
  context: CanvasRenderingContext2D,
  R: ReturnType<typeof planPainter>,
  at: Plan,
  colours: (typeof TOWN_COLLEGE_COLOURS)[CollegeHarness],
  harness: CollegeHarness,
  students: readonly TownLook[],
  floor: TownBox,
  staff: () => void,
) {
  R(180, 6, 68, 54, colours.wall);
  R(180, 6, 68, 2, mix(colours.wall, "#000000", 0.1));
  R(180, 46, 68, 14, "#71503a");
  R(180, 46, 68, 0.6, "#8f6a4d");
  for (let x = 184; x < 248; x += 12) R(x, 48, 0.6, 11, "#5a3d2a");
  // The blackboard and what it teaches.
  R(185, 12, 58, 32, "#5f4430");
  R(187, 14, 54, 28, C.board);
  R(185, 43, 58, 2, "#523a28");
  R(200, 42.2, 2, 0.8, C.chalk);
  const chalk = townUniversityChalk(harness);
  const lines =
    chalk.key === "own"
      ? ["OWN MODEL", "AND", "SETTINGS"]
      : [
          chalk.key === "models" ? "MODELS" : "EFFORT",
          ...chalk.tiers.slice(0, 3).map((tier) => `- ${tier.slice(0, 8)}`),
        ];
  lines.forEach((line, row) =>
    letter(context, line, at.x(189), at.y(15.5) + row * 6 * GLYPH, C.chalk),
  );
  R(180, 60, 68, 28, "#9c7150");
  for (let y = 62; y < 88; y += 4) R(180, y, 68, 0.6, "#8a6245");
  R(180, 60, 68, 0.6, "#5e3b22");
  // The professor behind the lectern.
  staff();
  R(238, 65, 8, 13, "#5f4430");
  R(237, 64, 10, 2, C.wood);
  R(239, 67, 6, 1, colours.main);
  // Two benches of three: each student sits behind its bench.
  const seats = townUniversitySeats(floor);
  PLAN_BENCHES.forEach((bench, row) => {
    for (let at3 = 0; at3 < PLAN_SEATS.length; at3 += 1) {
      const look = students[row * PLAN_SEATS.length + at3];
      const seat = seats[row * PLAN_SEATS.length + at3]!;
      if (!look) continue;
      const frame = townCloseupFrame(look, "down", 0, "sit", false);
      context.drawImage(
        frame,
        seat.x0,
        seat.y0,
        seat.x1 - seat.x0,
        seat.y1 - seat.y0,
      );
    }
    R(185, bench, 50, 2, C.wood);
    R(185, bench, 50, 0.6, C.woodL);
    R(185, bench + 2, 50, 4, "#5a3a24");
  });
}

/** Three hanging lamps, one per room. */
function pendants(R: ReturnType<typeof planPainter>) {
  for (const x of [48, 135, 214]) {
    R(x, 6, 0.6, 4, "#2b2b2b");
    R(x - 2, 10, 5, 2, C.brass);
    R(x, 12, 1, 0.8, "#f4e6bd");
  }
}

/** A not-installed college: a boarded floor with its plate. */
function boarded(
  context: CanvasRenderingContext2D,
  box: TownBox,
  harness: CollegeHarness,
) {
  const H = PLAN.boarded;
  const at = plan(box, [0, PLAN.w], [0, H]);
  const R = planPainter(context, at);
  const colours = TOWN_COLLEGE_COLOURS[harness];
  R(0, 0, 280, H, "#2b2420");
  for (const x of [0, 274]) R(x, 0, 6, H, C.stone);
  R(0, 0, 280, 3, C.stoneM);
  R(0, 0, 280, 0.6, C.stoneL);
  for (let i = 0; i < 9; i += 1) {
    const x = 10 + i * 29;
    R(x, 4, 26, H - 10, "#7f6447");
    R(x, 4, 26, 0.6, "#987a58");
    R(x + 25.4, 4, 0.6, H - 10, "#574330");
    for (let y = 10; y < H - 8; y += 8) R(x + 2, y, 22, 0.6, "#6c5239");
  }
  // The X across the boards.
  context.strokeStyle = "#574330";
  context.lineWidth = 3 / D;
  context.beginPath();
  context.moveTo(at.x(12), at.y(6));
  context.lineTo(at.x(250), at.y(H - 8));
  context.moveTo(at.x(12), at.y(H - 8));
  context.lineTo(at.x(250), at.y(6));
  context.stroke();
  const text = `${HARNESS_ATTACH[harness].label} · not installed`;
  const w = lettered(text);
  const cx = (at.x(6) + at.x(PLAN_LIFT[0])) / 2;
  const pad = 2;
  const top = at.y(12);
  context.fillStyle = "#1f1813";
  context.fillRect(
    snap(cx - w / 2 - pad),
    top,
    snap(w + pad * 2),
    5 * GLYPH + pad * 2,
  );
  context.fillStyle = colours.main;
  context.fillRect(snap(cx - w / 2 - pad), top, snap(w + pad * 2), 1 / D);
  letter(context, text, cx - w / 2, top + pad, "#e9dcbd");
  R(6, H - 6, 268, 6, C.stone);
  R(6, H - 6, 268, 0.6, C.stoneL);
  R(6, H - 4, 268, 2, colours.main);
}

/**
 * Each college's staff, as the spec-stage floors drew them: a librarian among
 * the shelves, a technician at the Laboratory's bench and a professor in a
 * mortarboard at the lectern. Fixed synthetic looks: they are the building's
 * own figures, not agents.
 */
const STAFF = {
  librarian: {
    skin: "#e3b493",
    hair: "#8d8a86",
    shirt: "#6b4a5e",
    pants: "#4a3f3a",
    style: 3,
    accessory: "glasses",
  },
  technician: {
    skin: "#c58b66",
    hair: "#3a271c",
    shirt: "#5f8f7a",
    pants: "#3d4652",
    style: 0,
    outfit: "coat",
  },
  professor: {
    skin: "#efc6a4",
    hair: "#cfc8bd",
    shirt: "#3b3550",
    pants: "#2f2c38",
    style: 4,
    outfit: "coat",
    accessory: "glasses",
  },
} as const satisfies Record<string, TownLook>;

/** A staff member standing with its feet at plan (`x`, `feet`). */
function staffMember(
  context: CanvasRenderingContext2D,
  at: Plan,
  look: TownLook,
  x: number,
  feet: number,
  mortarboard = false,
) {
  const w = TOWN_UNIVERSITY_WALKER.w;
  const h = TOWN_UNIVERSITY_WALKER.h;
  const left = snap(at.x(x) - w / 2);
  const top = snap(at.y(feet) - h);
  const frame = townCloseupFrame(look, "down", 0, "stand", false);
  context.drawImage(frame, left, top, w, h);
  if (!mortarboard) return;
  // The mortarboard: a flat black board over a skull cap, a brass tassel.
  const px = 1 / D;
  const cx = left + w / 2;
  context.fillStyle = "#1e1c24";
  context.fillRect(cx - 4.5, top + 0.25, 9, 3 * px);
  context.fillRect(cx - 2.75, top + 0.25 + 3 * px, 5.5, 1.25);
  context.fillStyle = "#3a3644";
  context.fillRect(cx - 4.5, top + 0.25, 9, px);
  context.fillStyle = C.brass;
  context.fillRect(cx + 3.5, top + 0.25 + 3 * px, px * 2, 2.25);
}

/** The crown's slate, brick and copper: the spec-stage palette. */
const SLATE = {
  a: "#4c5976",
  b: "#56647f",
  d: "#3d4862",
  dd: "#283047",
  l: "#76839f",
} as const;
const CROWN = {
  brick: "#a5543f",
  brickD: "#8d4432",
  mortar: "#b9897a",
  glass: "#2c3f5e",
  glassL: "#5b78a3",
  copper: mix("#5ea38c", "#7b7466", 0.15),
  copperL: mix("#86c7ad", "#7b7466", 0.15),
  copperD: mix("#3f7a66", "#7b7466", 0.15),
} as const;

/**
 * The crown over the top floor, as the spec-stage colleges drew it and at
 * its proportions (plan units: 280 across, 210 down): a slate mansard roof
 * with four dormers, two brick chimneys and stone finials, and the clock
 * tower rising from its middle, its brass-ringed clock over two belfry
 * openings with bells, under a copper spire and its flag.
 */
function paintCrown(context: CanvasRenderingContext2D, r: TownBox) {
  const at = plan(r, [0, PLAN.w], [0, PLAN_CROWN]);
  const R = planPainter(context, at);
  const P = (x: number, y: number, color: string) => R(x, y, 1, 1, color);
  const disc = (cx: number, cy: number, radius: number, color: string) => {
    const scale = (r.x1 - r.x0) / PLAN.w;
    context.fillStyle = color;
    context.beginPath();
    context.ellipse(
      snap(at.x(cx + 0.5)),
      snap(at.y(cy + 0.5)),
      radius * scale,
      radius * scale,
      0,
      0,
      Math.PI * 2,
    );
    context.fill();
  };
  // An arched opening: its surround, the dark inside, the arch's corners.
  const opening = (
    x: number,
    y: number,
    w: number,
    h: number,
    inside: string,
  ) => {
    R(x - 1, y - 1, w + 2, h + 2, C.stoneL);
    R(x, y, w, h, inside);
    const half = Math.floor(w / 2);
    for (let i = 0; i < half; i += 1) {
      const dy = half - i - 0.5;
      const cut = Math.round(
        half - Math.sqrt(Math.max(0, half * half - dy * dy)),
      );
      if (cut > 0) {
        R(x, y + i, cut, 1, C.stoneL);
        R(x + w - cut, y + i, cut, 1, C.stoneL);
      }
    }
    R(x - 1, y + h + 1, w + 2, 1, C.stoneD);
  };
  // The roof: slate courses with staggered joints between ridge and eave.
  const [top, ridge, eave, rise] = [160, 169, 210, 14];
  for (let y = top; y < eave; y += 1) {
    const ins =
      y < ridge
        ? rise + (ridge - y)
        : Math.round((rise * (eave - y)) / (eave - ridge));
    const xa = ins;
    const xb = PLAN.w - ins;
    if (xb <= xa) continue;
    if (y < ridge) R(xa, y, xb - xa, 1, SLATE.d);
    else {
      const row = (eave - y) >> 2;
      R(xa, y, xb - xa, 1, row % 2 ? SLATE.a : SLATE.b);
      if (((eave - y) & 3) === 0) R(xa, y, xb - xa, 1, SLATE.d);
      for (let x = xa + (row % 2 ? 0 : 3); x < xb; x += 6) P(x, y, SLATE.d);
    }
    P(xa, y, SLATE.dd);
    P(xb - 1, y, SLATE.dd);
  }
  R(rise, ridge, PLAN.w - 2 * rise, 1, SLATE.l);
  R(0, eave - 2, PLAN.w, 2, SLATE.dd);
  for (const x of [24, 250]) {
    // A brick chimney with its stone cap.
    R(x, 152, 6, 20, CROWN.brick);
    for (let y = 154; y < 172; y += 3) R(x, y, 6, 1, CROWN.mortar);
    R(x - 1, 152, 8, 2, C.stoneM);
    R(x - 1, 152, 8, 1, C.stoneL);
    R(x + 5, 154, 1, 18, CROWN.brickD);
  }
  for (const x of [32, 66, 214, 248]) {
    // A dormer: stone cheeks, a pane with its bar, a slate hood.
    const yb = 204;
    R(x - 5, yb - 8, 11, 8, C.stone);
    R(x - 5, yb - 8, 1, 8, C.stoneL);
    R(x + 5, yb - 8, 1, 8, C.stoneD);
    R(x - 3, yb - 6, 7, 5, CROWN.glass);
    R(x, yb - 6, 1, 5, C.cream);
    P(x - 2, yb - 3, CROWN.glassL);
    for (let i = 0; i < 6; i += 1)
      R(x - 6 + i, yb - 9 - i, 13 - 2 * i, 1, i % 2 ? SLATE.a : SLATE.d);
  }
  for (const x of [4, 274]) {
    // A stone finial on each end of the eave.
    R(x - 2, 194, 5, 14, C.stone);
    R(x - 2, 194, 1, 14, C.stoneL);
    for (let i = 0; i < 6; i += 1)
      R(
        x - 2 + Math.floor(i / 2),
        188 + i,
        5 - Math.floor(i / 2) * 2,
        1,
        C.stoneM,
      );
    P(x, 186, C.brass);
  }
  // The spire: copper courses, a lucarne, the rod, its ball and flag.
  const cx = 140;
  for (let y = 22; y <= 70; y += 1) {
    const half = Math.round(3 + ((y - 22) / 48) * 22);
    R(cx - half, y, half, 1, CROWN.copperL);
    R(cx, y, half, 1, CROWN.copperD);
    if ((y - 22) % 5 === 0) R(cx - half, y, half * 2, 1, CROWN.copper);
  }
  R(cx - 3, 46, 7, 7, C.stone);
  R(cx - 2, 48, 5, 5, CROWN.glass);
  for (let i = 0; i < 4; i += 1)
    R(cx - 4 + i, 45 - i, 9 - 2 * i, 1, CROWN.copperD);
  R(cx, 0, 1, 20, "#3a3a40");
  R(cx + 1, 1, 8, 5, "#8e3a3a");
  R(cx + 1, 5, 8, 1, "#6e2c2c");
  disc(cx, 21, 2, C.brass);
  // The tower: ashlar courses, cornice, battlements and string courses.
  R(112, 70, 56, 140, C.stone);
  for (let y = 70, row = 0; y < 210; y += 6, row += 1) {
    R(112, y, 56, 1, C.stoneL);
    if (y + 5 < 210) R(112, y + 5, 56, 1, C.stoneM);
    for (let x = 112 + (row % 2 ? 6 : 0); x < 168; x += 12)
      R(x, y + 1, 1, Math.min(4, 210 - y - 1), C.stoneM);
  }
  R(112, 70, 3, 140, C.stoneL);
  R(165, 70, 3, 140, C.stoneD);
  R(108, 64, 64, 6, C.stoneL);
  R(108, 69, 64, 1, C.stoneD);
  for (let x = 108; x < 172; x += 6) {
    R(x, 60, 3, 4, C.stoneL);
    R(x + 2, 60, 1, 4, C.stoneM);
  }
  for (const y of [78, 116, 154]) {
    R(110, y, 60, 2, C.stoneL);
    R(110, y + 2, 60, 1, C.stoneD);
  }
  // The clock: a brass ring round a cream face, hour marks and hands.
  disc(cx, 97, 13, C.brass);
  disc(cx, 97, 12, C.brassD);
  disc(cx, 97, 11, "#f6efd9");
  for (let i = 0; i < 12; i += 1) {
    const a = (i / 12) * Math.PI * 2;
    P(
      Math.round(cx + Math.sin(a) * 9),
      Math.round(97 - Math.cos(a) * 9),
      i % 3 ? "#8a7a60" : C.ink,
    );
  }
  R(cx, 90, 1, 8, C.ink);
  R(cx, 97, 6, 1, C.ink);
  // The belfry: two arched openings with louvres and a bell each.
  for (const x of [122, 146]) {
    opening(x, 123, 12, 28, "#221d28");
    for (let y = 137; y < 151; y += 3) R(x, y, 12, 1, "#3a3240");
    disc(x + 6, 132, 3, C.brass);
    R(x + 5, 135, 3, 1, C.brassD);
  }
  // The tall window over the roof line, with its mullion and transom.
  opening(136, 160, 8, 30, CROWN.glass);
  R(140, 163, 1, 27, C.cream);
  R(136, 176, 8, 1, C.cream);
  P(137, 187, CROWN.glassL);
}

/**
 * The colleges, as the spec-stage design drew them and toned like Town:
 * one floor per harness, bottom up, under a roof with the clock tower; the
 * lift runs up their right end. An open floor shows its Library (a book per
 * skill), Laboratory (a rack per MCP server) and Lecture hall (its
 * blackboard and seated students); a planned room is greyed, a logged-out
 * floor is dark and locked, a stale one greyed, a not-installed one boarded.
 */
export function paintTownUniversityFloors(
  context: CanvasRenderingContext2D,
  geometry: TownUniversityFloorsBox,
  floors: readonly TownUniversityFloorPaint[],
) {
  const paint = painter(context);
  paintCrown(context, geometry.roof);
  geometry.floors.forEach((floor, index) => {
    const facts = floors[index];
    const harness = floor.harness;
    const b = floor.box;
    const state = facts?.state ?? "stale";
    if (!floor.rooms) {
      boarded(context, b, harness);
      // The lift runs on behind the boards.
      const at = plan(b, [0, PLAN.w], [0, PLAN.boarded]);
      liftShaft(planPainter(context, at), [3, PLAN.boarded - 6]);
      return;
    }
    const at = plan(b, [0, PLAN.w], [0, PLAN.h]);
    const R = planPainter(context, at);
    const colours = TOWN_COLLEGE_COLOURS[harness];
    floorShell(R, colours.main);
    const open = state === "open";
    const staff = (look: TownLook, x: number, feet: number, cap = false) =>
      open ? () => staffMember(context, at, look, x, feet, cap) : () => {};
    library(
      R,
      colours,
      facts?.skills ?? [],
      hash(harness),
      staff(STAFF.librarian, 21, 70),
    );
    laboratory(
      R,
      colours,
      facts?.servers ?? [],
      staff(STAFF.technician, 132, 74),
    );
    lectureHall(
      context,
      R,
      at,
      colours,
      harness,
      open ? (facts?.students ?? []) : [],
      b,
      staff(STAFF.professor, 241, 77, true),
    );
    for (const x of [90, 176, 248]) {
      R(x, 6, 4, 82, C.stone);
      R(x, 6, 0.6, 82, C.stoneL);
      R(x + 3.4, 6, 0.6, 82, C.stoneD);
      R(x, 6, 4, 2, "#6d5a43");
    }
    liftShaft(R, PLAN_ROOM_Y);
    pendants(R);
    floor.rooms.forEach((room, at2) => {
      if (state !== "open" || facts?.rooms[at2]) return;
      // A planned room: greyed, its capability not attached for this harness.
      context.fillStyle = "rgba(96,98,104,0.55)";
      context.fillRect(room.x0, room.y0, room.x1 - room.x0, room.y1 - room.y0);
    });
    if (state === "open") return;
    const rooms = {
      x0: floor.rooms[0].x0,
      y0: floor.rooms[0].y0,
      x1: floor.rooms[2].x1,
      y1: floor.rooms[2].y1,
    };
    context.fillStyle =
      state === "stale" ? "rgba(98,104,116,0.5)" : "rgba(22,24,34,0.55)";
    context.fillRect(
      rooms.x0,
      rooms.y0,
      rooms.x1 - rooms.x0,
      rooms.y1 - rooms.y0,
    );
    if (state === "locked") {
      // Locked doors across the Laboratory, a brass lock on them.
      const lab = floor.rooms[1];
      const cx = (lab.x0 + lab.x1) / 2;
      paint("#4b2c24", cx - 14, lab.y0 + 14, 28, lab.y1 - lab.y0 - 14);
      paint("#3a2019", cx - 0.25, lab.y0 + 14, 0.5, lab.y1 - lab.y0 - 14);
      paint(C.brass, cx - 2, (lab.y0 + lab.y1) / 2 + 4, 4, 4);
      paint(C.brassD, cx - 0.5, (lab.y0 + lab.y1) / 2 + 5.5, 1, 1.5);
    }
  });
}
