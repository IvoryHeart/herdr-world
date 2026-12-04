import { type BufferGeometry, CylinderGeometry } from "three";
import {
  ISLES_PLOT,
  type IslandLayout,
  type IslandPlot,
} from "../spatial/islands";
import type { IslesPlotLook } from "./islesModel";
import { ISLES_PALETTE } from "./islesPalette";
import {
  ISLES_APARTMENTS_BLOCK,
  ISLES_WINDOW,
  islesCivicArt,
} from "./islesCivicArt";
import { type IslesDressing, islesDressing } from "./islesDressing";
import { box, merge, part } from "./islesParts";
import {
  benchCount,
  benchSpot,
  deskSpot,
  HOUSE_HEIGHT,
  HOUSE_WIDTH,
  ISLES_BEACH,
  ISLES_FLOOR,
  ISLES_GROUND,
  type IslesBeach,
  receptionSpot,
  tableBenches,
  shoreWobble,
  TOWER_STOREY,
  TOWER_WIDTH,
} from "./islesPlaces";

/**
 * One island's static geometry, merged with vertex colours so it draws in
 * one call with the shared island material (design D2: merged per island
 * per material). Low-poly and flat-shaded. Houses have walls, a rug in the
 * room's colour and their desks; towers stack storeys of three desks; civic
 * places stand as massing until their places are drawn. The reception
 * pavilion stands on the beach by the gate and the lounge's benches around
 * the rest of the beach. Roofs are a second geometry, so the stage can lift
 * them when the camera comes close (D7).
 */

const SEGMENTS = 28;

/** What an island's geometry shows besides its layout. */
export type IslandDress = {
  /** Each room plot's look; plots without one draw neutral. */
  looks: ReadonlyMap<string, IslesPlotLook>;
  /** Its beach: gate, reception, queue and benches (islesPlaces.ts). */
  beach: IslesBeach;
  /** Lounge spots: three per room (spatial/agentPlaces.ts). */
  lounge: number;
  /** Every node on the island is stale: grey throughout. */
  grey: boolean;
  /**
   * Its rooms show. The home island always shows with its civic places;
   * when the Hosts filter leaves out its group, only its rooms go (D3).
   */
  rooms: boolean;
  /** The civic place open in place: its building is drawn open instead. */
  open?: string | null;
  /**
   * Plots cut down to their floors while a place is open, because they
   * stand between the camera and it (islesCutaway.ts).
   */
  cut?: readonly string[];
};

/** Pushes rim vertices out or in by the wobble, keeping the centre. */
function wobble(geometry: BufferGeometry, shore: (angle: number) => number) {
  const position = geometry.getAttribute("position");
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const z = position.getZ(i);
    const r = Math.hypot(x, z);
    if (r < 0.01) continue;
    const scale = (r + shore(Math.atan2(z, x))) / r;
    position.setXYZ(i, x * scale, position.getY(i), z * scale);
  }
  return geometry;
}

function pad(plot: IslandPlot, grey: boolean) {
  // Inside the streets round its plot (islesDressing.ts), with grass between.
  return part(
    box(3 + ISLES_PLOT * ((plot.span ?? 1) - 1), 0.12, 3),
    plot.kind === "civic" ? ISLES_PALETTE.civicPad : ISLES_PALETTE.pad,
    plot.x,
    ISLES_GROUND + 0.06,
    plot.z,
    grey,
  );
}

/** A desk and its chair at a desk spot. */
function desk(plot: IslandPlot, index: number, desks: number, grey: boolean) {
  const { seat } = deskSpot(plot, index, desks);
  return [
    part(
      box(0.55, 0.06, 0.32),
      ISLES_PALETTE.desk,
      seat.x,
      seat.y + 0.42,
      seat.z + 0.34,
      grey,
    ),
    part(
      box(0.06, 0.4, 0.06),
      ISLES_PALETTE.deskLeg,
      seat.x,
      seat.y + 0.2,
      seat.z + 0.34,
      grey,
    ),
    part(
      box(0.3, 0.05, 0.28),
      ISLES_PALETTE.chair,
      seat.x,
      seat.y + 0.26,
      seat.z,
      grey,
    ),
  ];
}

function house(
  plot: IslandPlot,
  look: IslesPlotLook | undefined,
  greyAll: boolean,
  walls = true,
) {
  const grey = greyAll || Boolean(look?.grey);
  const w = HOUSE_WIDTH;
  const t = 0.12;
  const h = HOUSE_HEIGHT;
  const y = ISLES_FLOOR + h / 2;
  const wall = ISLES_PALETTE.wall;
  const desks = look?.windows.length ?? 0;
  return [
    part(
      box(w - 0.1, 0.04, w - 0.1),
      ISLES_PALETTE.floor,
      plot.x,
      ISLES_FLOOR - 0.02,
      plot.z,
      grey,
    ),
    part(
      box(w - 0.7, 0.02, w - 0.7),
      look?.colour ?? ISLES_PALETTE.rug,
      plot.x,
      ISLES_FLOOR + 0.01,
      plot.z,
      grey,
    ),
    ...(walls
      ? [
          part(box(w, h, t), wall, plot.x, y, plot.z - w / 2 + t / 2, grey),
          part(box(w, h, t), wall, plot.x, y, plot.z + w / 2 - t / 2, grey),
          part(
            box(t, h, w - 2 * t),
            wall,
            plot.x - w / 2 + t / 2,
            y,
            plot.z,
            grey,
          ),
          part(
            box(t, h, w - 2 * t),
            wall,
            plot.x + w / 2 - t / 2,
            y,
            plot.z,
            grey,
          ),
          // The door, in the street (+z) wall, framed, with a step.
          part(
            box(0.62, 1.0, 0.03),
            ISLES_PALETTE.trim,
            plot.x,
            ISLES_FLOOR + 0.5,
            plot.z + w / 2 + 0.005,
            grey,
          ),
          part(
            box(0.5, 0.9, 0.04),
            ISLES_PALETTE.door,
            plot.x,
            ISLES_FLOOR + 0.45,
            plot.z + w / 2 + 0.01,
            grey,
          ),
          part(
            box(0.7, 0.06, 0.25),
            ISLES_PALETTE.deck,
            plot.x,
            ISLES_FLOOR - 0.03,
            plot.z + w / 2 + 0.13,
            grey,
          ),
        ]
      : []),
    ...Array.from({ length: desks }, (_, i) =>
      desk(plot, i, desks, grey),
    ).flat(),
  ];
}

function tower(
  plot: IslandPlot,
  look: IslesPlotLook | undefined,
  greyAll: boolean,
) {
  const grey = greyAll || Boolean(look?.grey);
  const w = TOWER_WIDTH;
  const parts: BufferGeometry[] = [];
  for (let k = 0; k < plot.floors; k++) {
    const base = ISLES_FLOOR + k * TOWER_STOREY;
    parts.push(
      part(
        box(w, TOWER_STOREY - 0.06, w),
        k % 2 ? ISLES_PALETTE.wall : ISLES_PALETTE.brick,
        plot.x,
        base + TOWER_STOREY / 2 - 0.03,
        plot.z,
        grey,
      ),
      part(
        box(w + 0.12, 0.06, w + 0.12),
        ISLES_PALETTE.trim,
        plot.x,
        base + TOWER_STOREY - 0.03,
        plot.z,
        grey,
      ),
    );
  }
  parts.push(
    part(
      box(0.6, 0.85, 0.04),
      ISLES_PALETTE.door,
      plot.x,
      ISLES_FLOOR + 0.42,
      plot.z + w / 2 + 0.01,
      grey,
    ),
  );
  return parts;
}

/** The Warehouse's building ends here, leaving the front of its pad as its yard (islesYard.ts). */
const WAREHOUSE_DEPTH = 1.5;

/**
 * A civic place's building on its plot: its size and where its floor's
 * centre stands relative to the plot (a shallower one at the back).
 */
export function civicBuilding(key: string) {
  if (key === "apartments")
    return { ...ISLES_APARTMENTS_BLOCK, y: ISLES_GROUND + 0.12 };
  const d = key === "warehouse" ? WAREHOUSE_DEPTH : 2.8;
  return { w: 2.8, h: 2.2, d, y: ISLES_GROUND + 0.12, dz: -(2.8 - d) / 2 };
}

/** A house's two front windows, either side of its door. */
function houseWindows(plot: IslandPlot, grey: boolean) {
  return [-0.95, 0.95].map((dx) =>
    part(
      box(0.38, 0.36, 0.04),
      grey ? ISLES_PALETTE.glass : ISLES_WINDOW,
      plot.x + dx,
      ISLES_FLOOR + 0.85,
      plot.z + HOUSE_WIDTH / 2 + 0.03,
    ),
  );
}

function plotParts(plot: IslandPlot, dress: IslandDress, out: IslesDressing) {
  const look = dress.looks.get(plot.key);
  const grey = dress.grey || Boolean(look?.grey);
  if (plot.kind === "civic") {
    // The plaza is the Town centre's ground: no pad under it.
    if (plot.key !== "town-centre") out.lit.push(pad(plot, grey));
    if (plot.key === dress.open || dress.cut?.includes(plot.key)) return;
    const building = civicBuilding(plot.key);
    const art = islesCivicArt(plot, building.y, building);
    out.lit.push(...art.lit);
    out.glow.push(...art.glow);
    return;
  }
  out.lit.push(pad(plot, grey));
  if (dress.cut?.includes(plot.key)) {
    // Cut away: the room's floor, rug and desks stay, its walls go.
    if (plot.kind === "house")
      out.lit.push(...house(plot, look, dress.grey, false));
    return;
  }
  if (plot.kind === "tower") out.lit.push(...tower(plot, look, dress.grey));
  else {
    out.lit.push(...house(plot, look, dress.grey));
    out.glow.push(...houseWindows(plot, grey));
  }
}

/** The reception pavilion: a deck, four posts and a counter. */
function pavilion(dress: IslandDress) {
  const spot = receptionSpot(dress.beach);
  const turn = Math.PI / 2 - spot.face;
  const parts = [
    part(
      box(1.6, 0.08, 0.9),
      ISLES_PALETTE.deck,
      spot.x,
      ISLES_BEACH + 0.04,
      spot.z,
      dress.grey,
      turn,
    ),
    part(
      box(1.0, 0.45, 0.22),
      ISLES_PALETTE.counter,
      spot.x,
      ISLES_BEACH + 0.3,
      spot.z,
      dress.grey,
      turn,
    ),
  ];
  for (const [dx, dz] of [
    [-0.72, -0.38],
    [0.72, -0.38],
    [-0.72, 0.38],
    [0.72, 0.38],
  ] as const) {
    const c = Math.cos(-turn);
    const s = Math.sin(-turn);
    parts.push(
      part(
        box(0.07, 1.2, 0.07),
        ISLES_PALETTE.post,
        spot.x + dx * c - dz * s,
        ISLES_BEACH + 0.6,
        spot.z + dx * s + dz * c,
        dress.grey,
      ),
    );
  }
  return parts;
}

function benches(dress: IslandDress) {
  const parts: BufferGeometry[] = [];
  const count = benchCount(dress.beach, dress.lounge);
  for (let n = 0; n < count; n++) {
    const table = benchSpot(dress.beach, n);
    const turn = Math.PI / 2 - table.face;
    parts.push(
      part(
        box(1.1, 0.05, 0.4),
        ISLES_PALETTE.table,
        table.x,
        ISLES_BEACH + 0.38,
        table.z,
        dress.grey,
        turn,
      ),
    );
    for (const bench of tableBenches(table))
      parts.push(
        part(
          box(1.5, 0.08, 0.28),
          ISLES_PALETTE.bench,
          bench.x,
          ISLES_BEACH + 0.24,
          bench.z,
          dress.grey,
          turn,
        ),
      );
  }
  return parts;
}

/**
 * The island's merged geometry, centred on its own origin: what the scene
 * lights, and its glow (lamps and windows, islesGlow.ts) when it has any.
 */
export function islandGeometry(
  island: IslandLayout,
  dress: IslandDress,
): { lit: BufferGeometry; glow: BufferGeometry | null } {
  const r = island.radius;
  const shore = shoreWobble(island.key);
  const parts = [
    // Rock under the sea, narrowing downward.
    part(
      wobble(new CylinderGeometry(r * 1.02, r * 0.72, 3, SEGMENTS, 1), shore),
      ISLES_PALETTE.rockDeep,
      0,
      -1.45,
    ),
    // The beach, just above the sea.
    part(
      wobble(new CylinderGeometry(r, r * 1.02, 0.6, SEGMENTS, 1), shore),
      ISLES_PALETTE.sand,
      0,
      0.2,
    ),
    // The grass top, a step above the beach.
    part(
      wobble(new CylinderGeometry(r - 1.2, r - 0.9, 0.4, SEGMENTS, 1), shore),
      dress.grey ? ISLES_PALETTE.stale : ISLES_PALETTE.grass,
      0,
      ISLES_GROUND - 0.2,
    ),
    ...(island.group !== null || island.home ? pavilion(dress) : []),
    ...benches(dress),
  ];
  const shown = island.plots.filter(
    (plot) => dress.rooms || plot.kind === "civic",
  );
  const out = islesDressing(island, shown, dress.beach, dress.grey);
  for (const plot of shown) plotParts(plot, dress, out);
  return {
    lit: merge([...parts, ...out.lit]),
    glow: out.glow.length ? merge(out.glow) : null,
  };
}

/** The island's roofs: pitched in the room's colour, flat on towers. */
export function roofGeometry(
  island: IslandLayout,
  dress: IslandDress,
): BufferGeometry | null {
  const parts: BufferGeometry[] = [];
  for (const plot of island.plots) {
    if (plot.kind === "civic" || !dress.rooms) continue;
    if (dress.cut?.includes(plot.key)) continue;
    const look = dress.looks.get(plot.key);
    const grey = dress.grey || Boolean(look?.grey);
    const colour = look?.colour ?? ISLES_PALETTE.roof;
    if (plot.kind === "tower") {
      const top = ISLES_FLOOR + plot.floors * TOWER_STOREY;
      parts.push(
        part(
          box(TOWER_WIDTH + 0.2, 0.18, TOWER_WIDTH + 0.2),
          colour,
          plot.x,
          top + 0.09,
          plot.z,
          grey,
        ),
      );
      continue;
    }
    // A four-sided cone turned square to the walls: a hipped roof.
    const roof = new CylinderGeometry(0, HOUSE_WIDTH * 0.82, 0.9, 4, 1);
    roof.rotateY(Math.PI / 4);
    parts.push(
      part(
        roof,
        colour,
        plot.x,
        ISLES_FLOOR + HOUSE_HEIGHT + 0.45,
        plot.z,
        grey,
      ),
    );
  }
  return parts.length ? merge(parts) : null;
}

/** What an island's geometry depends on: rebuilt only when this changes. */
export function islandSignature(island: IslandLayout, dress: IslandDress) {
  return JSON.stringify([
    island.key,
    island.radius,
    island.plots,
    dress.beach.gate,
    dress.beach.side,
    dress.beach.landings,
    dress.beach.benches.slice(0, benchCount(dress.beach, dress.lounge)),
    dress.lounge,
    dress.grey,
    dress.rooms,
    dress.open ?? null,
    dress.cut ?? [],
    island.plots.map((plot) => {
      const look = dress.looks.get(plot.key);
      return look ? [look.colour, look.grey, look.windows.length] : null;
    }),
  ]);
}
