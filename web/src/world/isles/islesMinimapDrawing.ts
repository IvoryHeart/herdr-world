import type {
  ArchipelagoLayout,
  IslandBridge,
  IslandLayout,
  IslandPlot,
} from "../spatial/islands";
import { houseSize, plotRect } from "../spatial/islands";
import { shownAt, shownFloor } from "../spatial/play/shownAt";
import { type IslesCameraPose, islesLayoutBox } from "./islesCamera";
import {
  islesRoads,
  shoreWobble,
  TOWER_DEPTH,
  TOWER_WIDTH,
} from "./islesPlaces";
import { CALM_PINS, type IslesTarget } from "./islesTargets";
import type { IslesTruck } from "./islesYard";

/**
 * The desktop's minimap, grown from the prototype's (docs/design/world-view/
 * prototype.html, `buildMinimap` and `updateMinimap`): the archipelago from
 * above, north up, with each shown island's coast and name, its buildings,
 * marked where an agent inside needs you, the bridges between them, a dot for
 * each thing that needs you where it stands, the pull requests' trucks in the
 * yard, and the part of the world on screen. A press there flies the camera
 * to that point, and a drag moves it along. Everything comes from what the stage draws: the layout,
 * World's bridges, the targets' pins and the yard.
 */

/** The prototype's map is 202 of its units wide: sizes below are in them. */
const PROTO_WIDTH = 202;
/** Sea around the islands, in metres. */
const PAD = 2.5;
/** The map's height for its width: no flatter, nor taller, than these. */
const ASPECT = { min: 0.5, max: 0.9 };
/** The prototype's dots: a thing that needs you, and finished work. */
const ASK_R = 3;
const DONE_R = 2.4;
/** The closest the camera comes for a press on the map, as the prototype's 70 of its units. */
const GLIDE_DISTANCE = 35;

type IslesMinimapTone = "ask" | "done" | "fail";

type MinimapIsland = {
  key: string;
  name: string;
  /** Its coast, as an SVG path in map units (x right, z down). */
  path: string;
  /** Its name's spot, below its middle. */
  nameAt: { x: number; z: number };
  /** Its machine is offline: dashed and pale. */
  down: boolean;
};

type MinimapBuilding = {
  key: string;
  /** Its ground where it is drawn, its floor while it stands open. */
  x: number;
  z: number;
  w: number;
  d: number;
  /** An agent of its room needs you. */
  ask: boolean;
};

type MinimapBridge = {
  key: string;
  from: { x: number; z: number };
  to: { x: number; z: number };
  down: boolean;
};

type MinimapDot = {
  key: string;
  x: number;
  z: number;
  r: number;
  tone: IslesMinimapTone;
};

export type IslesMinimapDrawing = {
  /** The map's box in metres: x, z, width and depth. */
  box: { x: number; z: number; w: number; d: number };
  /** Metres per prototype unit, for strokes, text and dots. */
  unit: number;
  islands: MinimapIsland[];
  buildings: MinimapBuilding[];
  bridges: MinimapBridge[];
  dots: MinimapDot[];
  /** Trucks in the yard that are not failing: small grey squares. */
  trucks: { key: string; x: number; z: number }[];
};

function coastPath(island: IslandLayout, grow: number, n = 56) {
  const shore = shoreWobble(island);
  let path = "";
  for (let i = 0; i < n; i++) {
    const angle = (i / n) * Math.PI * 2;
    const r = island.radius + shore(angle) + grow;
    const x = island.x + Math.cos(angle) * r;
    const z = island.z + Math.sin(angle) * r;
    path += `${i ? "L" : "M"}${x.toFixed(1)} ${z.toFixed(1)}`;
  }
  return `${path}Z`;
}

/** The map's box: the shown islands' coasts and some sea, no flatter nor taller than the card allows. */
function mapBox(islands: readonly IslandLayout[]) {
  const coast = islesLayoutBox(islands);
  let x0 = coast.x0 - PAD;
  let x1 = coast.x1 + PAD;
  let z0 = coast.z0 - PAD;
  let z1 = coast.z1 + PAD;
  const w = x1 - x0;
  const d = z1 - z0;
  if (d < w * ASPECT.min) {
    const grow = (w * ASPECT.min - d) / 2;
    z0 -= grow;
    z1 += grow;
  } else if (d > w * ASPECT.max) {
    const grow = (d / ASPECT.max - w) / 2;
    x0 -= grow;
    x1 += grow;
  }
  return { x: x0, z: z0, w: x1 - x0, d: z1 - z0 };
}

/** A building's ground, where it is drawn now. */
function ground(island: IslandLayout, plot: IslandPlot) {
  const spot = { x: island.x + plot.x, z: island.z + plot.z };
  const open = shownFloor(spot);
  if (open)
    return {
      x: open.x0,
      z: open.z0,
      w: open.x1 - open.x0,
      d: open.z1 - open.z0,
    };
  const rect = plotRect(plot);
  const { w, d } =
    plot.kind === "house"
      ? houseSize(plot)
      : plot.kind === "tower"
        ? { w: TOWER_WIDTH, d: TOWER_DEPTH }
        : { w: rect.x1 - rect.x0, d: rect.z1 - rect.z0 };
  const at = shownAt(spot);
  return { x: at.x - w / 2, z: at.z - d / 2, w, d };
}

/** What the minimap draws for the islands `shown`. */
export function islesMinimap(input: {
  layout: ArchipelagoLayout;
  bridges: readonly IslandBridge[];
  shown(island: IslandLayout): boolean;
  targets: readonly IslesTarget[];
  trucks: readonly IslesTruck[];
}): IslesMinimapDrawing | null {
  const { layout, targets } = input;
  // The map shows the world as drawn (spatial/play/shownAt.ts).
  const islands = layout.islands.filter(input.shown).map(shownAt);
  if (!islands.length) return null;
  const box = mapBox(islands);
  const unit = box.w / PROTO_WIDTH;
  const down = new Set(
    targets
      .filter((target) => target.kind === "island" && target.line?.down)
      .map((target) => target.island),
  );
  const dots: MinimapDot[] = [];
  for (const target of targets.map(shownAt)) {
    // Only what wants attention: the calm pins (CALM_PINS) stay off the map.
    if (target.kind === "agent" && target.mark && !CALM_PINS.has(target.mark))
      dots.push({
        key: target.key,
        x: target.x,
        z: target.z,
        r: target.mark === "done" ? DONE_R : ASK_R,
        tone: target.mark === "done" ? "done" : "ask",
      });
  }
  // As the prototype's Needs you: a machine that is down, at its island.
  for (const island of islands)
    if (down.has(island.key))
      dots.push({
        key: `island:${island.key}`,
        x: island.x,
        z: island.z,
        r: ASK_R,
        tone: "fail",
      });
  const trucks: IslesMinimapDrawing["trucks"] = [];
  for (const truck of input.trucks.map(shownAt)) {
    if (truck.bay === "failing")
      dots.push({
        key: `truck:${truck.key}`,
        x: truck.x,
        z: truck.z,
        r: ASK_R,
        tone: "fail",
      });
    else if (truck.bay === "your_review")
      dots.push({
        key: `truck:${truck.key}`,
        x: truck.x,
        z: truck.z,
        r: DONE_R,
        tone: "done",
      });
    else trucks.push({ key: truck.key, x: truck.x, z: truck.z });
  }
  apart(dots, unit);
  const asking = new Set(
    targets
      .filter(
        ({ kind, mark }) =>
          kind === "agent" && mark && mark !== "done" && !CALM_PINS.has(mark),
      )
      .map((target) => target.plot),
  );
  return {
    box,
    unit,
    islands: islands.map((island) => ({
      key: island.key,
      // Named as the prototype's map names them: "Atlas", not "atlas".
      name: island.label.charAt(0).toUpperCase() + island.label.slice(1),
      path: coastPath(island, 0.5),
      // Below its middle, clear of the home island's centre ring.
      nameAt: {
        x: island.x,
        z: island.z + island.radius * (island.home ? 0.55 : 0.2) + 2 * unit,
      },
      down: down.has(island.key),
    })),
    buildings: layout.islands.filter(input.shown).flatMap((island) =>
      island.plots.map((plot) => ({
        key: plot.key,
        ...ground(island, plot),
        ask: asking.has(plot.key),
      })),
    ),
    bridges: islesRoads(layout, input.bridges, input.shown).map((road) => ({
      key: road.bridge.island,
      from: shownAt(road.start),
      to: shownAt(road.end),
      down: road.causeway || down.has(road.bridge.island),
    })),
    dots,
    trucks,
  };
}

type MapPoint = { x: number; z: number };

/**
 * The part of the map the camera shows: its view's corners on the ground
 * (`islesFootprint`), cut to the map's own box, `inset` metres in, so that an
 * edge of the view beyond the map still shows, along the map's edge.
 */
export function islesMinimapView(
  corners: readonly MapPoint[],
  { box }: Pick<IslesMinimapDrawing, "box">,
  inset: number,
): MapPoint[] {
  // Sutherland–Hodgman: one side of the box at a time.
  const sides: [axis: "x" | "z", edge: number, keep: 1 | -1][] = [
    ["x", box.x + inset, 1],
    ["x", box.x + box.w - inset, -1],
    ["z", box.z + inset, 1],
    ["z", box.z + box.d - inset, -1],
  ];
  let points = [...corners];
  for (const [axis, edge, keep] of sides) {
    const inside = (p: MapPoint) => (p[axis] - edge) * keep >= 0;
    points = points.flatMap((to, n) => {
      const from = points.at(n - 1)!;
      const kept = inside(to) ? [to] : [];
      if (inside(from) === inside(to)) return kept;
      const t = (edge - from[axis]) / (to[axis] - from[axis]);
      const cut = {
        x: from.x + t * (to.x - from.x),
        z: from.z + t * (to.z - from.z),
      };
      return [cut, ...kept];
    });
  }
  return points;
}

/** The point under a press at (`fx`, `fy`), each a fraction of the map's width and height; one past the map's edge is on it. */
export function islesMinimapPoint(
  drawing: Pick<IslesMinimapDrawing, "box">,
  fx: number,
  fy: number,
) {
  const { box } = drawing;
  const on = (part: number) => Math.min(1, Math.max(0, part));
  return { x: box.x + on(fx) * box.w, z: box.z + on(fy) * box.d };
}

/**
 * Where a press on the map flies the camera, as the prototype's: to look
 * at the point from the same turn and pitch, no farther than its glide.
 */
export function islesMinimapPose(
  pose: IslesCameraPose,
  point: { x: number; z: number },
): IslesCameraPose {
  return {
    x: point.x,
    z: point.z,
    distance: Math.min(pose.distance, GLIDE_DISTANCE),
    azimuth: pose.azimuth,
    elevation: pose.elevation,
  };
}

/**
 * Nudges each dot that would cover one before it sideways until it is
 * clear, so two agents side by side (a review beside a question) show two
 * dots, as the prototype's map does. Radii are in map units.
 */
function apart(dots: MinimapDot[], unit: number) {
  for (let i = 1; i < dots.length; i++) {
    const dot = dots[i]!;
    for (let tries = 0; tries < 8; tries++) {
      const over = dots
        .slice(0, i)
        .find(
          (other) =>
            Math.hypot(other.x - dot.x, other.z - dot.z) <
            (other.r + dot.r) * unit,
        );
      if (!over) break;
      const gap = (over.r + dot.r) * unit + 0.2 * unit;
      dot.x = over.x + (dot.x >= over.x ? gap : -gap);
    }
  }
}
