import { islesHaloGeometry } from "./islesHalos";
import type { BufferGeometry } from "three";
import {
  type ArchipelagoLayout,
  type IslandLayout,
  type IslandPlot,
  ISLES_BUS_DEPOT,
  ISLES_TOWN_HALL,
} from "../spatial/islands";
import type { IslesPlotLook } from "./islesModel";
import { ISLES_PALETTE } from "./islesPalette";
import { islesCivicArt, islesTownScenery } from "./islesCivicArt";
import { type IslesDressing, islesDressing } from "./islesDressing";
import { islesHouse } from "./islesHouses";
import { islesCivicFloor, islesOfficeFloor } from "./islesFloorplan";
import { islesOffice } from "./islesOffice";
import { islesGhostId, islesGhostTag, withOpenings } from "./islesOpen";
import { box, merge, part } from "./islesParts";
import { islesAnchored, withAnchors } from "./islesRoom";
import { islandLand } from "./islesGround";
import { islesGardenParts, islesLoungeCentre } from "./islesLounge";
import {
  houseSize,
  ISLES_BEACH,
  ISLES_FLOOR,
  ISLES_GROUND,
  type IslesBeach,
  receptionSpot,
  TOWER_DEPTH,
} from "./islesPlaces";

/**
 * One island's static geometry, merged with vertex colours so it draws in
 * one call with the shared island material (design D2: merged per island
 * per material). Low-poly and flat-shaded. Houses are the
 * prototype's (islesHouses.ts), offices one floor (islesOffice.ts); civic places stand as their silhouettes
 * (islesCivicArt.ts). The reception pavilion stands on the beach by the
 * gate; the lounge is in the island's centre (islesLounge.ts). Roofs are a second
 * geometry in the tiled roof material, so the stage can lift them when the
 * camera comes close (D7).
 */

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
  /** The Apartments' blocks: World's published harnesses with residents, in order. */
  harnesses?: readonly string[];
  /** The civic place open in place: its building is drawn open instead. */
  open?: string | null;
  /**
   * Plots cut down to their floors while a place is open, because they
   * stand between the camera and it (islesCutaway.ts).
   */
  cut?: readonly string[];
  /** Every building's roof and upper walls are off (islesPlanView.ts). */
  roofless?: boolean;
};

function pad(plot: IslandPlot, grey: boolean) {
  // Inside the streets round its plot (islesDressing.ts), with grass between.
  return part(
    box(plot.w ?? 3, 0.12, plot.d ?? 3),
    plot.kind === "civic" ? ISLES_PALETTE.civicPad : ISLES_PALETTE.pad,
    plot.x,
    ISLES_GROUND + 0.06,
    plot.z,
    grey,
  );
}

/**
 * Each civic place's building on its footprint (ISLES_HOME_TOWN), as the
 * prototype builds it at half scale: its walls' size and how far its
 * front stands back from the footprint's centre, leaving a yard (the
 * Warehouse's apron, the plaza's square, the Apartments' front garden).
 */
const CIVIC_BUILDINGS: Record<
  string,
  { w: number; h: number; d: number; dz: number; top: number }
> = {
  "town-centre": { w: 5.4, h: 0.3, d: 5.4, dz: 0, top: 0.9 },
  library: { w: 4.7, h: 1.96, d: 2.4, dz: -0.25, top: 2.9 },
  observatory: { w: 4.7, h: 1.68, d: 2.4, dz: -0.1, top: 4.3 },
  apartments: { w: 10.9, h: 2.7, d: 2.2, dz: 0, top: 3.2 },
  university: { w: 7.5, h: 1.8, d: 2.3, dz: -0.2, top: 5.9 },
  "post-office": { w: 4.3, h: 1.7, d: 1.95, dz: -0.53, top: 2.7 },
  warehouse: { w: 5.8, h: 1.93, d: 2.8, dz: -1.1, top: 3.25 },
};

/** Whether `key` is a civic place with a building, not a room. */
export const isCivicBuilding = (key: string) => key in CIVIC_BUILDINGS;

/**
 * A civic place's building on its plot: its size and where its floor's
 * centre stands relative to the plot (a shallower one at the back).
 */
export function civicBuilding(key: string) {
  const building = CIVIC_BUILDINGS[key] ?? {
    w: 2.8,
    h: 2.2,
    d: 2.8,
    dz: 0,
    top: 2.2,
  };
  return { ...building, y: ISLES_GROUND + 0.12 };
}

/**
 * Where a civic place's building stands on the home island: its floor's
 * centre in world metres, its size, and how far its centre stands in front
 * of its plot's (`dz`).
 */
export function islesCivicSpot(layout: ArchipelagoLayout, key: string) {
  const home = layout.islands.find((island) => island.home);
  const plot = home?.plots.find((one) => one.key === key);
  if (!home || !plot) return null;
  const building = civicBuilding(key);
  return {
    at: {
      x: home.x + plot.x,
      y: building.y,
      z: home.z + plot.z + building.dz,
    },
    building: { w: building.w, h: building.h, d: building.d },
    dz: building.dz,
  };
}

function plotParts(
  plot: IslandPlot,
  dress: IslandDress,
  out: IslesDressing & { roof: BufferGeometry[] },
) {
  const look = dress.looks.get(plot.key);
  const grey = dress.grey || Boolean(look?.grey);
  if (plot.kind === "civic") {
    // The plaza is the Town centre's ground: no pad under it.
    if (plot.key !== "town-centre") out.lit.push(pad(plot, grey));
    if (plot.key === dress.open || dress.cut?.includes(plot.key)) return;
    if (dress.roofless && plot.key !== "town-centre") {
      const { w, d, dz } = civicBuilding(plot.key);
      const at = { x: plot.x, z: plot.z + dz, w, d };
      out.lit.push(...islesCivicFloor(at, grey).lit);
      return;
    }
    islesCivicArt(plot, out, { grey, harnesses: dress.harnesses ?? [] });
    return;
  }
  // Cut away: a house keeps its floor, rug and desks; its walls go.
  const cut = dress.cut?.includes(plot.key) ?? false;
  if (cut && plot.kind === "tower") return;
  const building =
    plot.kind === "tower"
      ? (dress.roofless ? islesOfficeFloor : islesOffice)(
          plot,
          look,
          dress.grey,
        )
      : islesHouse(plot, look, dress.grey, !cut);
  out.lit.push(...building.lit);
  out.glow.push(...building.glow);
  out.roof.push(...building.roof);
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

/**
 * The island's merged geometry, centred on its own origin: what the scene
 * lights, and its glow (lamps and windows, islesGlow.ts) when it has any.
 */
export function islandGeometry(
  island: IslandLayout,
  dress: IslandDress,
): {
  lit: BufferGeometry;
  glow: BufferGeometry | null;
  roof: BufferGeometry | null;
  /** The lamps' pools of light (islesHalos.ts). */
  halos: BufferGeometry | null;
} {
  // Everything carries the point it moves as when a building opened in
  // place makes room (islesRoom.ts): objects their own, the land itself.
  const reception = receptionSpot(dress.beach);
  const garden = islesLoungeCentre(island);
  const parts = [
    ...withAnchors(islandLand(island, dress.grey)),
    ...(island.group !== null || island.home
      ? islesAnchored(pavilion(dress), reception.x, reception.z)
      : []),
    ...islesAnchored(islesGardenParts(island, dress.grey), garden.x, garden.z),
  ];
  const shown = island.plots.filter(
    (plot) => dress.rooms || plot.kind === "civic",
  );
  const out = {
    ...islesDressing(island, shown, dress.beach, dress.grey),
    roof: [] as BufferGeometry[],
  };
  // Each building's parts carry its id, so it can be drawn see-through
  // (islesOpen.ts `islesGhostTag`).
  const tagged = (
    key: string,
    at: { x: number; z: number },
    draw: () => void,
  ) => {
    const from = [out.lit.length, out.glow.length, out.roof.length];
    draw();
    const id = islesGhostId(key);
    [out.lit, out.glow, out.roof].forEach((list, n) => {
      const drawn = list.slice(from[n]);
      for (const geometry of drawn) islesGhostTag(geometry, id);
      islesAnchored(drawn, at.x, at.z, id);
    });
  };
  for (const plot of shown)
    tagged(plot.key, plot, () => plotParts(plot, dress, out));
  if (island.home) {
    const cut = dress.cut ?? [];
    for (const [key, at, other] of [
      ["town-hall", ISLES_TOWN_HALL, "bus-depot"],
      ["bus-depot", ISLES_BUS_DEPOT, "town-hall"],
    ] as const)
      tagged(key, at, () => {
        if (!dress.roofless)
          return void islesTownScenery(out, dress.grey, [...cut, other]);
        if (cut.includes(key)) return;
        const walls = { ...at, w: at.w - 0.6, d: at.d - 0.6 };
        out.lit.push(...islesCivicFloor(walls, dress.grey).lit);
      });
  }
  const halos = islesHaloGeometry(out.halos);
  withAnchors(out.glow);
  withOpenings(parts);
  withOpenings(out.lit);
  withOpenings(out.glow);
  return {
    lit: merge([...parts, ...out.lit]),
    glow: out.glow.length ? merge(out.glow) : null,
    roof: out.roof.length ? merge(out.roof) : null,
    halos: halos ? withAnchors([halos])[0]! : null,
  };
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
    dress.lounge,
    dress.grey,
    dress.rooms,
    dress.open ?? null,
    dress.cut ?? [],
    Boolean(dress.roofless),
    island.home ? (dress.harnesses ?? []) : [],
    island.plots.map((plot) => {
      const look = dress.looks.get(plot.key);
      return look ? [look.colour, look.grey, look.units.length] : null;
    }),
  ]);
}

/**
 * Where the name of the building on `plot` stands with every roof off: at its
 * back wall, on its floor, the plot's middle at `z`.
 */
export function islesLowLabel(z: number, plot: IslandPlot) {
  const { d, dz } =
    plot.kind === "civic"
      ? civicBuilding(plot.key)
      : { d: plot.kind === "tower" ? TOWER_DEPTH : houseSize(plot).d, dz: 0 };
  return { y: ISLES_FLOOR, z: z + dz - d / 2 };
}
