/**
 * The World view's lenses (world-view design D7): Attention, the default,
 * draws the world as it is. Spend raises a glass pillar from each room's
 * roof to today's spend and dims the land; Pull requests lights the
 * Warehouse and the harbour (while its piers stand: GitHub on and signed
 * in) and dims the rest. A lens only changes how the world is drawn: it reads the marks
 * Town's and Board's lenses read (spatial/lens.ts) and never moves anything.
 *
 * `islesLensDrawing` is pure, for the unit tests; `IslesLensMeshes` turns it
 * into one merged mesh per material, drawn in at most two calls.
 */

import {
  BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  FrontSide,
  Group,
  Mesh,
  MeshBasicMaterial,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { TownLensMark } from "../spatial/lens";
import type { ArchipelagoLayout } from "../spatial/islands";
import { shownAt } from "../spatial/play/shownAt";
import { HOUSE_HEIGHT, ISLES_FLOOR, TOWER_STOREY } from "./islesPlaces";

/** The lenses of the World view, in the order L steps through them. */
export const ISLES_LENSES = ["attention", "spend", "pulls"] as const;
export type IslesLensId = (typeof ISLES_LENSES)[number];

/** The lens `step` places on from `lens`, wrapping. */
export function islesLensStep(lens: IslesLensId, step: 1 | -1): IslesLensId {
  const at = ISLES_LENSES.indexOf(lens);
  return ISLES_LENSES[(at + step + ISLES_LENSES.length) % ISLES_LENSES.length]!;
}

/**
 * The tallest pillar, for the costliest room, in metres above its roof.
 * @internal exported for its test
 */
export const ISLES_PILLAR_MAX = 14;
/** A pillar for a room with no reading: short and pale, never "zero". */
const NO_DATA_PILLAR = 0.8;
/** A room that spent nothing today: a sliver, so "None" still shows. */
const NONE_PILLAR = 0.25;
const PILLAR_RADIUS = 0.7;
const BEACON_HEIGHT = 7;
/** The pillars' glass, and the beacon's fainter light. */
const PILLAR_OPACITY = 0.8;
const BEACON_OPACITY = 0.28;

type IslesPillar = {
  key: string;
  x: number;
  z: number;
  /** Where the pillar starts: the room's roof. */
  base: number;
  height: number;
  /** A lens swatch index, or "no-data". */
  swatch: number | "no-data";
};

type IslesBeacon = { key: string; x: number; z: number; radius: number };

export type IslesLensDrawing = {
  lens: IslesLensId;
  /** The land dims, so the lens's marks read. */
  dim: boolean;
  pillars: readonly IslesPillar[];
  beacons: readonly IslesBeacon[];
};

/** @internal exported for its test */
export const ISLES_ATTENTION: IslesLensDrawing = {
  lens: "attention",
  dim: false,
  pillars: [],
  beacons: [],
};

type Point = { x: number; z: number };

/**
 * What a lens draws over `layout`. `rooms` holds Spend's room marks;
 * `amounts` each room's spend in the lens's one unit (cost or tokens), so a
 * pillar's height is its share of the costliest room's. Rooms the Hosts
 * filter hides draw nothing.
 */
export function islesLensDrawing(
  lens: IslesLensId,
  layout: ArchipelagoLayout,
  shown: (island: string) => boolean,
  rooms: ReadonlyMap<string, TownLensMark> = new Map(),
  amounts: ReadonlyMap<string, number> = new Map(),
  /** The harbour's quay (islesHarbour.ts), lit under Pull requests. */
  quay: { root: Point; end: Point } | null = null,
): IslesLensDrawing {
  if (lens === "attention") return ISLES_ATTENTION;
  const pillars: IslesPillar[] = [];
  const beacons: IslesBeacon[] = [];
  if (lens === "spend") {
    const top = Math.max(0, ...amounts.values());
    for (const island of layout.islands) {
      if (!island.home && !shown(island.key)) continue;
      for (const plot of island.plots) {
        if (plot.kind === "civic") continue;
        const mark = rooms.get(plot.key);
        if (!mark || mark.swatch === null) continue;
        const amount = amounts.get(plot.key) ?? 0;
        const height =
          mark.swatch === "no-data"
            ? NO_DATA_PILLAR
            : amount > 0 && top > 0
              ? Math.max(NONE_PILLAR * 2, (amount / top) * ISLES_PILLAR_MAX)
              : NONE_PILLAR;
        pillars.push({
          key: plot.key,
          x: island.x + plot.x,
          z: island.z + plot.z,
          base:
            ISLES_FLOOR +
            (plot.kind === "tower" ? plot.floors * TOWER_STOREY : HOUSE_HEIGHT),
          height,
          swatch: mark.swatch,
        });
      }
    }
  } else {
    const home = layout.islands.find((island) => island.home);
    const warehouse = home?.plots.find(
      (plot) => plot.kind === "civic" && plot.key === "warehouse",
    );
    if (home && warehouse)
      beacons.push({
        key: "warehouse",
        x: home.x + warehouse.x,
        z: home.z + warehouse.z,
        radius: 2.6,
      });
    if (quay) {
      // Over the quay's middle, wide enough for its piers.
      const length = Math.hypot(
        quay.end.x - quay.root.x,
        quay.end.z - quay.root.z,
      );
      beacons.push({
        key: "harbour",
        x: (quay.root.x + quay.end.x) / 2,
        z: (quay.root.z + quay.end.z) / 2,
        radius: Math.min(4.2, Math.max(2.6, length / 2 + 1.6)),
      });
    }
  }
  return { lens, dim: true, pillars, beacons };
}

/** A stable key for a drawing: the stage rebuilds only when it changes. */
function islesLensKey(drawing: IslesLensDrawing) {
  return JSON.stringify(drawing);
}

/** Colours for the drawing, read from the lens tokens by the view. */
export type IslesLensColors = {
  /** Spend's swatches, "None" first (spatial/lens.ts). */
  swatches: readonly string[];
  noData: string;
  beacon: string;
};

function tinted(geometry: BufferGeometry, color: Color) {
  const count = geometry.getAttribute("position").count;
  const colors = new Float32Array(count * 3);
  for (let n = 0; n < count; n++) color.toArray(colors, n * 3);
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  return geometry;
}

/** The lens's meshes: pillars and beacons, each one merged geometry. */
export class IslesLensMeshes {
  readonly group = new Group();
  private readonly material = new MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: PILLAR_OPACITY,
    depthWrite: false,
    toneMapped: false,
  });
  private readonly mesh = new Mesh(undefined, this.material);
  private key = islesLensKey(ISLES_ATTENTION);

  constructor() {
    this.group.name = "isles-lens";
    this.mesh.name = "isles-lens-marks";
    this.mesh.visible = false;
    // Drawn after the world, so the glass never hides a figure behind it.
    this.mesh.renderOrder = 2;
    this.group.add(this.mesh);
  }

  /** Shows `drawing`; returns whether anything changed. */
  set(lens: IslesLensDrawing, colors: IslesLensColors) {
    const drawing = {
      ...lens,
      pillars: lens.pillars.map(shownAt),
      beacons: lens.beacons.map(shownAt),
    };
    const key = `${islesLensKey(drawing)}|${colors.swatches.join()}|${colors.noData}|${colors.beacon}`;
    if (key === this.key) return false;
    this.key = key;
    const parts: BufferGeometry[] = [];
    for (const pillar of drawing.pillars) {
      const color = new Color(
        pillar.swatch === "no-data"
          ? colors.noData
          : (colors.swatches[pillar.swatch] ?? colors.noData),
      );
      const geometry = new CylinderGeometry(
        PILLAR_RADIUS,
        PILLAR_RADIUS,
        pillar.height,
        8,
      );
      geometry.translate(pillar.x, pillar.base + pillar.height / 2, pillar.z);
      parts.push(tinted(geometry, color));
    }
    for (const beacon of drawing.beacons) {
      // A wide open column of light standing over the place.
      const geometry = new CylinderGeometry(
        beacon.radius,
        beacon.radius,
        BEACON_HEIGHT,
        24,
        1,
        true,
      );
      geometry.translate(beacon.x, ISLES_FLOOR + BEACON_HEIGHT / 2, beacon.z);
      parts.push(tinted(geometry, new Color(colors.beacon)));
    }
    this.mesh.geometry.dispose();
    this.mesh.geometry =
      parts.length > 0
        ? (mergeGeometries(parts) ?? new BufferGeometry())
        : new BufferGeometry();
    for (const part of parts) part.dispose();
    this.mesh.visible = parts.length > 0;
    // A beacon is a faint light seen from inside as well as out.
    this.material.side = drawing.beacons.length ? DoubleSide : FrontSide;
    this.material.opacity = drawing.beacons.length
      ? BEACON_OPACITY
      : PILLAR_OPACITY;
    this.material.needsUpdate = true;
    return true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
