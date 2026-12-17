import { ISLES_FLOOR_DESKS } from "../spatial/islands";
import {
  BoxGeometry,
  type BufferGeometry,
  CanvasTexture,
  Color,
  ConeGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  Float32BufferAttribute,
  IcosahedronGeometry,
  MeshStandardMaterial,
  RepeatWrapping,
  Shape,
  SphereGeometry,
  SRGBColorSpace,
} from "three";
import type { IslandPlot } from "../spatial/islands";
import type { IslesPlotLook } from "./islesModel";
import { ISLES_PALETTE } from "./islesPalette";
import { part } from "./islesParts";
import {
  deskSpot,
  houseSize,
  HOUSE_HEIGHT,
  ISLES_FLOOR,
  islesJoinsLast,
  ISLES_GROUND,
  TOWER_DEPTH,
  TOWER_STOREY,
  towerFlat,
  TOWER_WIDTH,
  towerSlotX,
} from "./islesPlaces";
import { ISLES_WINDOW } from "./islesCivicArt";
import { type IslesOpening, islesOpens } from "./islesOpen";

/**
 * A room's building as the prototype builds it (docs/design/world-view/
 * prototype.html, `buildHouse` and `buildApartment`), at the World view's
 * half scale: a house on its plinth with cream walls, framed windows with
 * flower boxes at the front, a door with its lamp, a tiled gable roof in
 * the room's colour with a chimney, and inside the rug, a shelf, a plant and
 * its desks, two columns facing the street; a tower is the prototype's
 * apartment block, floors of brick and plaster in turn, four flats a floor
 * with balconies above the ground floor, and a flat roof with its parapet,
 * water tank and antenna. `lit` parts merge into the island's geometry,
 * `glow` parts (window glass and the door lamp) into its glow, and `roof`
 * parts into its roofs, which lift close up (D7).
 */
export type IslesBuildingParts = {
  lit: BufferGeometry[];
  glow: BufferGeometry[];
  roof: BufferGeometry[];
};

/** The prototype's units are twice the World view's metres. */
const S = 0.5;
/** The prototype's floor height above the ground, in its units. */
const F = (ISLES_FLOOR - ISLES_GROUND) / S;

const PLINTH = 0xcfc5b4;
const WOOD_FLOOR = 0xc9a57d;
const TRIM = 0xf8f4ec;
const DESK_WOOD = 0xe9dcc6;
const CHAIR = 0x4b5563;
const MONITOR = 0x2d3239;
const STAND = 0x3a3f46;
const KEYBOARD = 0xd9d4cc;
const DOOR = 0x6a4a34;
const FLOWER_BOX = 0x8a5d3f;
const FLOWERS = [0xf2c14e, 0xe07a8a, 0xc9a0dc, 0xef9a5a, 0xf6f1e8];
const CHIMNEY = 0xa2614c;
const POT = 0xb9714f;
const PLANT = 0x5f8f58;
const SHELF = 0xa7815d;
const BRICK = 0xb97a5f;
const APARTMENT_DOOR = 0x5b4130;
const BALCONY = 0xd8d2c6;
const IRON = 0x3d4650;
const PARAPET = 0xe7e0d3;
const TANK = 0x6d5a48;
/** A room without a chosen colour. */
const ROOF = ISLES_PALETTE.roof;

/**
 * @internal
 * The rug: the room's hue as the prototype's rugs are, a soft pastel (their
 * lightness about 0.57, saturation 0.2–0.45), never darkened toward wood.
 */
export function islesRugOf(colour: string | number) {
  const hsl = { h: 0, s: 0, l: 0 };
  new Color(colour).getHSL(hsl, SRGBColorSpace);
  return new Color()
    .setHSL(
      hsl.h,
      Math.min(0.45, Math.max(0.2, hsl.s * 0.8)),
      0.57,
      SRGBColorSpace,
    )
    .getHex(SRGBColorSpace);
}
const rugOf = islesRugOf;

/** Builds parts in the prototype's units about a plot's centre. */
function builder(plot: IslandPlot, grey: boolean) {
  const out: IslesBuildingParts = { lit: [], glow: [], roof: [] };
  /** How the parts made now open close up (islesOpen.ts). */
  let opens: IslesOpening = "stays";
  /** A part at prototype (x, y, z) from the plot's ground, turned by `turn`. */
  const at = (
    into: BufferGeometry[],
    geometry: BufferGeometry,
    colour: number,
    x: number,
    y: number,
    z: number,
    turn = 0,
  ) => {
    geometry.scale(S, S, S);
    const made = (into === out.roof ? tiled : part)(
      geometry,
      colour,
      plot.x + x * S,
      ISLES_GROUND + y * S,
      plot.z + z * S,
      grey,
      turn,
    );
    if (into !== out.roof) islesOpens(made, opens, ISLES_FLOOR);
    into.push(made);
  };
  const box = (
    into: BufferGeometry[],
    w: number,
    h: number,
    d: number,
    colour: number,
    x: number,
    y: number,
    z: number,
  ) => at(into, new BoxGeometry(w, h, d), colour, x, y, z);
  /** Parts made from now on open close up so. */
  const opening = (how: IslesOpening) => {
    opens = how;
  };
  return { out, at, box, opening };
}

/** A roof part: as `part`, keeping the geometry's UVs for the roof's tiles. */
function tiled(
  geometry: BufferGeometry,
  colour: number,
  x: number,
  y: number,
  z: number,
  grey: boolean,
  turn: number,
) {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  if (flat !== geometry) geometry.dispose();
  const uvs = flat.getAttribute("uv")?.array.slice();
  part(flat, colour, x, y, z, grey, turn);
  const values = new Float32Array(flat.getAttribute("position").count * 2);
  if (uvs) values.set(uvs.subarray(0, values.length));
  flat.setAttribute("uv", new Float32BufferAttribute(values, 2));
  return flat;
}

/** The prototype's gable end: a triangle `d` across and `rh` high, `w` deep along x. */
function gable(w: number, d: number, rh: number) {
  const shape = new Shape();
  shape.moveTo(-d / 2, 0);
  shape.lineTo(d / 2, 0);
  shape.lineTo(0, rh);
  shape.closePath();
  const geometry = new ExtrudeGeometry(shape, {
    depth: w,
    bevelEnabled: false,
  });
  geometry.translate(0, 0, -w / 2);
  geometry.rotateY(Math.PI / 2);
  return geometry;
}

/**
 * A desk, its monitor, keyboard and chair, the chair at prototype (x, z):
 * the desk `ahead` of the chair along z (-1: away from the street), its
 * screen facing the chair.
 */
/** A desk top's width, in the prototype's units. */
const DESK_TOP = 1.34;

function deskParts(
  build: ReturnType<typeof builder>,
  x: number,
  y: number,
  seatZ: number,
  rug: number,
  ahead: number,
  // A tower tab's panes share one desk (port-66): the desk where it stands
  // and how wide (none for a pane after the first), and this pane's
  // monitor's share of a whole one's width.
  shared?: { top: { x: number; w: number } | null; monitor: number },
) {
  const { out, box } = build;
  const z = seatZ + 0.78 * ahead;
  const at = (dz: number) => z + dz * ahead;
  const top = shared ? shared.top : { x, w: DESK_TOP };
  if (top) {
    box(out.lit, top.w, 0.08, 0.66, DESK_WOOD, top.x, y + 0.58, z);
    box(out.lit, top.w - 0.12, 0.54, 0.5, rug, top.x, y + 0.27, at(0.02));
  }
  // A monitor wide enough to read its screen from the street (owner try 4),
  // high on its stand so its status reads over a seated agent's head
  // (port-54).
  box(out.lit, 0.1, 0.45, 0.1, STAND, x, y + 0.845, at(0.17));
  box(
    out.lit,
    1.2 * (shared?.monitor ?? 1),
    0.62,
    0.06,
    MONITOR,
    x,
    y + 1.38,
    at(0.15),
  );
  box(out.lit, 0.42, 0.04, 0.18, KEYBOARD, x, y + 0.64, at(-0.14));
  box(out.lit, 0.44, 0.3, 0.44, CHAIR, x, y + 0.15, at(-0.78));
  box(out.lit, 0.44, 0.5, 0.08, CHAIR, x, y + 0.5, at(-1.0));
}

/**
 * One tab's two panes side by side as one desk: their desk tops joined
 * across the gap between them (port-55), each keeping its screen.
 */
function joinDesks(
  build: ReturnType<typeof builder>,
  last: { x: number; z: number; ahead: number },
  seat: { x: number; z: number; ahead: number },
  y: number,
) {
  const gap = Math.abs(seat.x - last.x) - DESK_TOP + 0.04;
  if (gap <= 0) return;
  build.box(
    build.out.lit,
    gap,
    0.08,
    0.66,
    DESK_WOOD,
    (seat.x + last.x) / 2,
    y + 0.58,
    seat.z + 0.78 * seat.ahead,
  );
}

/** Where a desk's chair stands, in the prototype's units about the plot, and which way along z its desk is. */
function seatOf(
  plot: IslandPlot,
  desk: number,
  room: readonly number[] | number,
) {
  const { seat, desk: shared, monitor } = deskSpot(plot, desk, room);
  return {
    ...(shared && monitor
      ? {
          shared: {
            top: shared.first
              ? { x: (shared.x - plot.x) / S, w: shared.width / S }
              : null,
            monitor,
          },
        }
      : {}),
    x: (seat.x - plot.x) / S,
    /** Its floor's height, as deskSpot stands it (a tower's Town rows). */
    y: (seat.y - ISLES_GROUND) / S,
    z: (seat.z - plot.z) / S,
    ahead: Math.sign(Math.sin(seat.face)),
  };
}

/** A house (`buildHouse`); without `walls`, cut down to its floor. */
export function islesHouse(
  plot: IslandPlot,
  look: IslesPlotLook | undefined,
  greyAll: boolean,
  walls = true,
): IslesBuildingParts {
  const grey = greyAll || Boolean(look?.grey);
  const build = builder(plot, grey);
  const { out, at, box } = build;
  const desks = look?.units.length ?? 0;
  const size = houseSize(plot);
  const w = size.w / S;
  const d = size.d / S;
  const H = HOUSE_HEIGHT / S;
  const colour = look?.colour ?? ROOF;
  const roofColour = new Color(colour).getHex();
  const rug = rugOf(colour);
  const wall = ISLES_PALETTE.wall;
  box(out.lit, w + 0.5, F, d + 0.5, PLINTH, 0, F / 2, 0);
  box(out.lit, w - 0.1, 0.04, d - 0.1, WOOD_FLOOR, 0, F, 0);
  box(out.lit, w - 1.1, 0.02, d - 1.1, rug, 0, F + 0.03, 0);
  const tabs = look?.units.map((unit) => unit.desk) ?? [];
  for (let i = 0; i < desks; i++) {
    const seat = seatOf(plot, i, tabs);
    deskParts(build, seat.x, F, seat.z, rug, seat.ahead);
    if (islesJoinsLast(plot, tabs, i))
      joinDesks(build, seatOf(plot, i - 1, tabs), seat, F);
  }
  at(
    out.lit,
    new CylinderGeometry(0.2, 0.16, 0.34, 10),
    POT,
    w / 2 - 0.55,
    F + 0.17,
    -d / 2 + 0.55,
  );
  at(
    out.lit,
    new IcosahedronGeometry(0.34, 0),
    PLANT,
    w / 2 - 0.55,
    F + 0.58,
    -d / 2 + 0.55,
  );
  box(out.lit, 1.3, 1.1, 0.32, SHELF, -w / 2 + 1.0, F + 0.55, -d / 2 + 0.36);
  if (!walls) return out;
  const t = 0.18;
  // Close up the walls drop to a fifth and the facade comes off (islesOpen.ts).
  build.opening("lowers");
  box(out.lit, w, H, t, wall, 0, F + H / 2, d / 2 - t / 2);
  box(out.lit, w, H, t, wall, 0, F + H / 2, -d / 2 + t / 2);
  box(out.lit, t, H, d - 2 * t, wall, -w / 2 + t / 2, F + H / 2, 0);
  box(out.lit, t, H, d - 2 * t, wall, w / 2 - t / 2, F + H / 2, 0);
  build.opening("hides");
  // Windows: framed glass, a mullion and a sill; flower boxes at the front.
  const winY = F + 1.3;
  const window = (x: number, z: number, turn: number, flowers: boolean) => {
    const c = Math.cos(turn);
    const s = Math.sin(turn);
    // A point `out` in front of the wall, `dx` along it, `dy` up.
    const piece = (
      into: BufferGeometry[],
      pw: number,
      ph: number,
      pd: number,
      colour: number,
      dx: number,
      dy: number,
      dz: number,
    ) =>
      at(
        into,
        new BoxGeometry(pw, ph, pd),
        colour,
        x + dx * c + dz * s,
        winY + dy,
        z - dx * s + dz * c,
        turn,
      );
    piece(out.lit, 0.82, 1.0, 0.07, TRIM, 0, 0, 0);
    piece(out.glow, 0.64, 0.8, 0.1, ISLES_WINDOW, 0, 0, 0.01);
    piece(out.lit, 0.05, 0.8, 0.12, TRIM, 0, 0, 0.02);
    piece(out.lit, 0.9, 0.07, 0.22, TRIM, 0, -0.53, 0.07);
    if (!flowers) return;
    piece(out.lit, 0.78, 0.16, 0.2, FLOWER_BOX, 0, -0.66, 0.14);
    for (let i = 0; i < 5; i++)
      at(
        out.lit,
        new IcosahedronGeometry(0.08, 0),
        FLOWERS[(i + Math.round(plot.x + plot.z)) % FLOWERS.length]!,
        x + (-0.3 + i * 0.15) * c + 0.16 * s,
        winY - 0.55,
        z - (-0.3 + i * 0.15) * s + 0.16 * c,
      );
  };
  const fx = w / 2 - 1.15;
  window(-fx, d / 2 + 0.01, 0, true);
  window(fx, d / 2 + 0.01, 0, true);
  for (const x of w > 6 ? [-1.9, 0, 1.9] : [-1.2, 1.2])
    window(x, -d / 2 - 0.01, Math.PI, false);
  // A side window by each row of desks, where its light shows (deskSpot).
  const rows = new Set<number>();
  for (let i = 0; i < Math.max(desks, 1); i++)
    rows.add(Math.round(seatOf(plot, i, desks ? tabs : 1).z * 100) / 100);
  for (const z of rows) {
    window(-w / 2 - 0.01, z + 0.78, -Math.PI / 2, false);
    window(w / 2 + 0.01, z + 0.78, Math.PI / 2, false);
  }
  // The door with its lintel and lamp, and its step.
  box(out.lit, 0.86, 1.5, 0.1, DOOR, 0, F + 0.75, d / 2 + 0.03);
  box(out.lit, 1.08, 0.1, 0.14, TRIM, 0, F + 1.55, d / 2 + 0.05);
  at(
    out.glow,
    new SphereGeometry(0.09, 10, 8),
    ISLES_PALETTE.lampLit,
    0.62,
    F + 1.72,
    d / 2 + 0.16,
  );
  build.opening("stays");
  box(out.lit, 1.4, 0.14, 0.6, PLINTH, 0, 0.07, d / 2 + 0.52);
  // The roof: two tiled slopes, a ridge, the gables and a chimney.
  const rh = Math.min(1.7, d * 0.3);
  const half = d / 2 + 0.38;
  const slope = Math.hypot(half, rh);
  const angle = Math.atan2(rh, half);
  const top = F + H;
  for (const side of [-1, 1]) {
    const slab = new BoxGeometry(w + 0.55, 0.16, slope + 0.04);
    slab.rotateX(side * angle);
    at(out.roof, slab, roofColour, 0, top + rh / 2 + 0.04, (side * half) / 2);
  }
  box(out.roof, w + 0.6, 0.12, 0.24, roofColour, 0, top + rh + 0.06, 0);
  plainRoof(
    build,
    gable(w - 0.02, d - 0.02, (rh * (d / 2)) / half),
    wall,
    0,
    top,
    0,
  );
  plainRoof(
    build,
    new BoxGeometry(0.44, 1.25, 0.44),
    CHIMNEY,
    w * 0.27,
    top + rh * 0.55 + 0.4,
    -d * 0.16,
  );
  plainRoof(
    build,
    new BoxGeometry(0.56, 0.1, 0.56),
    CHIMNEY,
    w * 0.27,
    top + rh * 0.55 + 1.05,
    -d * 0.16,
  );
  return out;
}

/** A roof part in plain colour, its tiles' texture held at one texel. */
function plainRoof(
  { out, at }: ReturnType<typeof builder>,
  geometry: BufferGeometry,
  colour: number,
  x: number,
  y: number,
  z: number,
) {
  at(out.roof, geometry, colour, x, y, z);
  const last = out.roof.at(-1)!;
  (last.getAttribute("uv").array as Float32Array).fill(0);
}

/** A tower: the prototype's apartment block (`buildApartment`), a flat a desk. */
export function islesTower(
  plot: IslandPlot,
  look: IslesPlotLook | undefined,
  greyAll: boolean,
): IslesBuildingParts {
  const grey = greyAll || Boolean(look?.grey);
  const build = builder(plot, grey);
  const { out, at, box } = build;
  const desks = look?.units.length ?? 0;
  const w = TOWER_WIDTH / S;
  const d = TOWER_DEPTH / S;
  const FH = TOWER_STOREY / S;
  const t = 0.18;
  const colour = look?.colour ?? ROOF;
  const rug = rugOf(colour);
  const fz = d / 2 - t / 2;
  // Its plinth no wider than its plot: towers side by side meet, never overlap.
  box(out.lit, w + 0.2, F, d + 0.7, PLINTH, 0, F / 2, 0);
  // Each floor's flats' windows, one a desk (islesPlaces.ts towerSlotX):
  // four, or a Town row of more sharing the floor (port-67); the door
  // below the ground floor's second, its step, canopy and lamp before it.
  const flatsOf = (k: number) => {
    const floor = plot.floors - 1 - k;
    const across = Math.max(
      ISLES_FLOOR_DESKS,
      plot.cells?.find((cell) => cell.floor === floor)?.across ?? 0,
    );
    return {
      xs: Array.from({ length: across }, (_, u) => towerSlotX(u, across) / S),
      pane: Math.min(1.45, towerFlat(across) / S - 0.5),
    };
  };
  const door = flatsOf(0).xs[1]!;
  box(out.lit, 1.8, 0.14, 0.7, PLINTH, door, 0.07, d / 2 + 0.6);
  for (let k = 0; k < plot.floors; k++) {
    const y = F + k * FH;
    const { xs: flats, pane } = flatsOf(k);
    const wall = k % 2 ? ISLES_PALETTE.wall : BRICK;
    build.opening("stays");
    box(out.lit, w - 0.1, 0.14, d - 0.1, WOOD_FLOOR, 0, y - 0.05, 0);
    box(out.lit, w - 1.2, 0.02, d - 1.6, rug, 0, y + 0.03, 0.2);
    box(out.lit, w, FH, t, wall, 0, y + FH / 2, -d / 2 + t / 2);
    box(out.lit, t, FH, d, wall, -(w / 2 - t / 2), y + FH / 2, 0);
    box(out.lit, t, FH, d, wall, w / 2 - t / 2, y + FH / 2, 0);
    // The front wall in pieces round its windows (a door below one); close
    // up it comes off, as the prototype's dollhouse front.
    build.opening("hides");
    box(out.lit, w, 0.55, t, wall, 0, y + 0.275, fz);
    box(out.lit, w, 0.45, t, wall, 0, y + FH - 0.225, fz);
    const edges = [-w / 2];
    for (const x of flats) edges.push(x - pane / 2, x + pane / 2);
    edges.push(w / 2);
    for (let i = 0; i < edges.length; i += 2) {
      const width = edges[i + 1]! - edges[i]!;
      if (width > 0.01)
        box(
          out.lit,
          width,
          FH - 1,
          t,
          wall,
          (edges[i]! + edges[i + 1]!) / 2,
          y + 0.55 + (FH - 1) / 2,
          fz,
        );
    }
    for (const [u, x] of flats.entries()) {
      const midY = y + 0.55 + (FH - 1) / 2;
      if (k === 0 && u === 1) {
        box(out.lit, pane, FH - 1, t, APARTMENT_DOOR, x, midY, fz);
        box(out.glow, 0.9, 1.1, 0.06, ISLES_WINDOW, x, y + 0.9, fz + 0.1);
        continue;
      }
      box(out.glow, pane, FH - 1, 0.06, ISLES_WINDOW, x, midY, fz + 0.02);
      box(out.lit, 0.05, FH - 1, 0.1, TRIM, x, midY, fz + 0.05);
      if (k > 0) {
        box(
          out.lit,
          pane + 0.25,
          0.08,
          0.62,
          BALCONY,
          x,
          y + 0.02,
          d / 2 + 0.3,
        );
        box(out.lit, pane + 0.25, 0.5, 0.04, IRON, x, y + 0.3, d / 2 + 0.6);
        for (let i = 0; i < 3; i++)
          at(
            out.lit,
            new IcosahedronGeometry(0.1, 0),
            FLOWERS[(i + k + u) % FLOWERS.length]!,
            x + (i - 1) * Math.min(0.5, pane * 0.37),
            y + 0.14,
            d / 2 + 0.45,
          );
      }
    }
  }
  build.opening("stays");
  const tabs = look?.units.map((unit) => unit.desk) ?? [];
  for (let i = 0; i < desks; i++) {
    const seat = seatOf(plot, i, tabs);
    deskParts(build, seat.x, seat.y, seat.z, rug, seat.ahead, seat.shared);
  }
  // The entrance canopy and its lamp, off with the front close up.
  build.opening("hides");
  box(out.lit, 2.2, 0.1, 1, IRON, door, F + 2.0, d / 2 + 0.45);
  at(
    out.glow,
    new SphereGeometry(0.1, 10, 8),
    ISLES_PALETTE.lampLit,
    door,
    F + 1.9,
    d / 2 + 0.8,
  );
  build.opening("stays");
  // The roof: slab, parapet, water tank and antenna.
  const top = F + plot.floors * FH;
  plainRoof(
    build,
    new BoxGeometry(w + 0.2, 0.2, d + 0.3),
    new Color(colour).getHex(),
    0,
    top + 0.1,
    0,
  );
  for (const side of [-1, 1]) {
    plainRoof(
      build,
      new BoxGeometry(w + 0.3, 0.45, 0.15),
      PARAPET,
      0,
      top + 0.4,
      side * (d / 2 + 0.08),
    );
    plainRoof(
      build,
      new BoxGeometry(0.15, 0.45, d + 0.3),
      PARAPET,
      side * (w / 2 + 0.08),
      top + 0.4,
      0,
    );
  }
  plainRoof(
    build,
    new CylinderGeometry(0.7, 0.7, 1.2, 14),
    TANK,
    -w / 4,
    top + 0.95,
    -d / 5,
  );
  plainRoof(
    build,
    new ConeGeometry(0.8, 0.5, 14),
    TANK,
    -w / 4,
    top + 1.8,
    -d / 5,
  );
  plainRoof(
    build,
    new CylinderGeometry(0.03, 0.03, 2.2, 5),
    TANK,
    w / 3,
    top + 1.3,
    -d / 3.3,
  );
  return out;
}

/** The prototype's roof tiles (`tileTex`): rows of soft tiles, white for the room's colour. */
function tilePixels(context: CanvasRenderingContext2D, size: number) {
  let seed = 7;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, size, size);
  for (let y = 0; y < 8; y++) {
    context.fillStyle = "rgba(0,0,0,.13)";
    context.fillRect(0, y * 16 + 13, size, 3);
    for (let x = 0; x < 9; x++) {
      const left = x * 16 + (y % 2) * 8;
      context.fillStyle = `rgba(0,0,0,${0.03 + random() * 0.06})`;
      context.fillRect(left, y * 16, 15, 13);
      context.fillStyle = "rgba(0,0,0,.10)";
      context.fillRect(left + 15, y * 16, 1, 13);
    }
  }
}

/** The roofs' material: vertex colours over the prototype's tiles. */
export function createIslesRoofMaterial() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const context = canvas.getContext("2d");
  if (context) tilePixels(context, 128);
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.wrapS = map.wrapT = RepeatWrapping;
  map.repeat.set(2, 2);
  map.anisotropy = 4;
  const material = new MeshStandardMaterial({
    vertexColors: true,
    map,
    roughness: 0.8,
    metalness: 0,
  });
  return {
    material,
    dispose() {
      map.dispose();
      material.dispose();
    },
  };
}
