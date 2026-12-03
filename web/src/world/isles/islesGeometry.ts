import {
  BoxGeometry,
  type BufferGeometry,
  Color,
  CylinderGeometry,
  Float32BufferAttribute,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { IslandLayout, IslandPlot } from "../spatial/islands";
import type { IslesPlotLook } from "./islesModel";
import { ISLES_PALETTE } from "./islesPalette";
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

const GREY = new Color(ISLES_PALETTE.stale);

/** Non-indexed, one colour throughout, turned and moved into place. */
export function part(
  geometry: BufferGeometry,
  colour: number | string,
  x = 0,
  y = 0,
  z = 0,
  grey = false,
  turn = 0,
) {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  if (flat !== geometry) geometry.dispose();
  flat.deleteAttribute("uv");
  if (turn) flat.rotateY(turn);
  flat.translate(x, y, z);
  const c = new Color(colour);
  if (grey) c.lerp(GREY, 0.75);
  const colours = new Float32Array(flat.getAttribute("position").count * 3);
  for (let i = 0; i < colours.length; i += 3) {
    colours[i] = c.r;
    colours[i + 1] = c.g;
    colours[i + 2] = c.b;
  }
  flat.setAttribute("color", new Float32BufferAttribute(colours, 3));
  return flat;
}

const box = (w: number, h: number, d: number) => new BoxGeometry(w, h, d);

function pad(plot: IslandPlot, grey: boolean) {
  return part(
    box(3.2, 0.12, 3.2),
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
    part(box(w, h, t), wall, plot.x, y, plot.z - w / 2 + t / 2, grey),
    part(box(w, h, t), wall, plot.x, y, plot.z + w / 2 - t / 2, grey),
    part(box(t, h, w - 2 * t), wall, plot.x - w / 2 + t / 2, y, plot.z, grey),
    part(box(t, h, w - 2 * t), wall, plot.x + w / 2 - t / 2, y, plot.z, grey),
    // The door, in the street (+z) wall.
    part(
      box(0.5, 0.9, 0.04),
      ISLES_PALETTE.door,
      plot.x,
      ISLES_FLOOR + 0.45,
      plot.z + w / 2 + 0.01,
      grey,
    ),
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
  const d = key === "warehouse" ? WAREHOUSE_DEPTH : 2.8;
  return { w: 2.8, h: 2.2, d, y: ISLES_GROUND + 0.12, dz: -(2.8 - d) / 2 };
}

function civic(plot: IslandPlot) {
  const building = civicBuilding(plot.key);
  return [
    part(
      box(building.w, building.h, building.d),
      ISLES_PALETTE.civicMassing,
      plot.x,
      building.y + building.h / 2,
      plot.z + building.dz,
    ),
  ];
}

function plotParts(plot: IslandPlot, dress: IslandDress) {
  const look = dress.looks.get(plot.key);
  const parts = [pad(plot, dress.grey || Boolean(look?.grey))];
  if (plot.kind === "civic") {
    if (plot.key !== dress.open) parts.push(...civic(plot));
  } else if (plot.kind === "tower")
    parts.push(...tower(plot, look, dress.grey));
  else parts.push(...house(plot, look, dress.grey));
  return parts;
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

/** The island's merged geometry, centred on its own origin. */
export function islandGeometry(
  island: IslandLayout,
  dress: IslandDress,
): BufferGeometry {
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
    ...island.plots
      .filter((plot) => dress.rooms || plot.kind === "civic")
      .flatMap((plot) => plotParts(plot, dress)),
    ...(island.group !== null || island.home ? pavilion(dress) : []),
    ...benches(dress),
  ];
  return merge(parts);
}

/** The island's roofs: pitched in the room's colour, flat on towers. */
export function roofGeometry(
  island: IslandLayout,
  dress: IslandDress,
): BufferGeometry | null {
  const parts: BufferGeometry[] = [];
  for (const plot of island.plots) {
    if (plot.kind === "civic" || !dress.rooms) continue;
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

export function merge(parts: BufferGeometry[]) {
  const merged = mergeGeometries(parts, false);
  for (const each of parts) each.dispose();
  merged.computeVertexNormals();
  merged.computeBoundingSphere();
  return merged;
}

/** What an island's geometry depends on: rebuilt only when this changes. */
export function islandSignature(island: IslandLayout, dress: IslandDress) {
  return JSON.stringify([
    island.key,
    island.radius,
    island.plots,
    dress.beach.gate,
    dress.beach.side,
    dress.beach.benches.slice(0, benchCount(dress.beach, dress.lounge)),
    dress.lounge,
    dress.grey,
    dress.rooms,
    dress.open ?? null,
    island.plots.map((plot) => {
      const look = dress.looks.get(plot.key);
      return look ? [look.colour, look.grey, look.windows.length] : null;
    }),
  ]);
}
