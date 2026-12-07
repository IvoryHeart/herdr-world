/**
 * The University's crown (openspec agent-university D4): the slate roof and
 * clock tower over the colleges' top floor, at the spec-stage proportions.
 */

import { mix } from "./townCollegeColours";
import type { TownBox } from "./townInPlace";
import { PLAN, PLAN_CROWN, plan, snap } from "./townUniversityInside";
import { C, planPainter } from "./townUniversityPalette";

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
export function paintTownUniversityCrown(
  context: CanvasRenderingContext2D,
  r: TownBox,
) {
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
