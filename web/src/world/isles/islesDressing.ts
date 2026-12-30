import { type IslesHalo, STREET_HALO } from "./islesHalos";
import {
  type BufferGeometry,
  ConeGeometry,
  CylinderGeometry,
  IcosahedronGeometry,
  SphereGeometry,
} from "three";
import {
  ISLES_HOME_STREETS,
  type IslandLayout,
  type IslandPlot,
  plotRect,
} from "../spatial/islands";
import { islesHousePose } from "./islesCamera";
import { ISLES_PALETTE } from "./islesPalette";
import { box, part } from "./islesParts";
import { islesAnchored, islesAnchoredAlong } from "./islesRoom";
import { type IslesRoad, islesIslandRoads } from "./islesStreets";
import { ISLES_GARDEN } from "./islesLounge";
import {
  ISLES_BEACH,
  ISLES_GROUND,
  type IslesBeach,
  islesHash,
  shoreWobble,
  TOWER_WIDTH,
  towerHeight,
} from "./islesPlaces";

/**
 * An island's dressing (world-view design D8, the prototype's island
 * ground): its roads (islesStreets.ts), one connected graph from every door
 * to the ring road and out to the gate and every landing,
 * street lamps along them, bushes and flowers on the grass and rocks at the
 * waterline. Placed from the island's key, so an island always dresses the
 * same, and kept clear of plots, paths, the beach's spots and every deck.
 * `lit` parts take the scene's light; `glow` parts are the lamps' heads,
 * dark glass by day and lit toward night (islesGlow.ts).
 */
export type IslesDressing = { lit: BufferGeometry[]; glow: BufferGeometry[] };
/** An island's dressing with its lamps' pools of light (islesHalos.ts). */
type IslesIslandDressing = IslesDressing & { halos: IslesHalo[] };

/** The prototype's cobbles (`cobbleTex`): pale stone, light by day and by lamplight. */
const STREET_COLOUR = "#e2d9c9";
/** Half a deck's width plus clearance, for rocks at the waterline. */
const DECK_CLEAR = 2;
const BUSHES = ["#6f9a55", "#7fae5f", "#5e8a4a"];
/** Small blooms beside a bush, soft so they read as flowers, not confetti. */
const FLOWERS = ["#e9a9bf", "#f0d57e", "#f6f0e2"];
/** The lawns' flowers: the prototype's yellow, white, pink, lilac and orange. */
const BLOOMS = ["#f2c14e", "#f6f1e8", "#e07a8a", "#c9a0dc", "#ef9a5a"];
/** A lawn flower's head, in metres: the prototype's tiny dot. */
const FLOWER_HEAD = 0.05;
/** An outer island's yard: trees, its water tower, shed and crates. */
const TREES = ["#4f8a45", "#5f9a50", "#46803f"];
const WOOD = "#8a6440";
const WOOD_DARK = "#5e4430";
const ROOF = "#5a4a40";
const SHED = "#a86b4a";
const CRATE = "#c79a6a";
/** The prototype's small light stones at the waterline. */
/** The prototype's grey shore boulders. */
const STONES = [0x9c9a94, 0x8b8d89, 0xb3b0a8];

type Rect = { x0: number; x1: number; z0: number; z1: number };
type Segment = { ax: number; az: number; bx: number; bz: number };

/** The rectangle the plots' cells cover, streets included, or null with none. */
function paving(plots: readonly IslandPlot[]): Rect | null {
  if (!plots.length) return null;
  const rects = plots.map(plotRect);
  return {
    x0: Math.min(...rects.map((rect) => rect.x0)),
    x1: Math.max(...rects.map((rect) => rect.x1)),
    z0: Math.min(...rects.map((rect) => rect.z0)),
    z1: Math.max(...rects.map((rect) => rect.z1)),
  };
}

/** A road drawn as cobbles: a box along it, its ends rounded under by its width. */
function road(r: IslesRoad, grey: boolean) {
  const length = Math.hypot(r.bx - r.ax, r.bz - r.az);
  return islesAnchoredAlong(
    part(
      box(r.width, 0.05, length + r.width),
      STREET_COLOUR,
      (r.ax + r.bx) / 2,
      ISLES_GROUND + (r.kind === "ring" ? 0.02 : 0.025),
      (r.az + r.bz) / 2,
      grey,
      Math.atan2(r.bx - r.ax, r.bz - r.az),
    ),
    r,
  );
}

const clamp = (v: number, lo: number, hi: number) =>
  Math.min(hi, Math.max(lo, v));

/** Distance from (x, z) to a segment. */
function fromSegment(x: number, z: number, s: Segment) {
  const dx = s.bx - s.ax;
  const dz = s.bz - s.az;
  const length = dx * dx + dz * dz || 1;
  const t = clamp(((x - s.ax) * dx + (z - s.az) * dz) / length, 0, 1);
  return Math.hypot(x - (s.ax + t * dx), z - (s.az + t * dz));
}

/** The angular gap between two angles, 0–π. */
function apart(a: number, b: number) {
  const d = Math.abs(a - b) % (Math.PI * 2);
  return d > Math.PI ? Math.PI * 2 - d : d;
}

function lamp(
  x: number,
  z: number,
  grey: boolean,
  dressing: IslesIslandDressing,
) {
  dressing.lit.push(
    part(box(0.06, 0.95, 0.06), "#1f1f22", x, ISLES_GROUND + 0.47, z, grey),
  );
  // The prototype's globe on its black pole.
  dressing.glow.push(
    part(
      new SphereGeometry(0.11, 8, 6),
      grey ? ISLES_PALETTE.lampDark : ISLES_PALETTE.lampLit,
      x,
      ISLES_GROUND + 1.04,
      z,
    ),
  );
  // Its warm pool of light, as the prototype's; a grey island's are out.
  if (!grey)
    dressing.halos.push({ ...STREET_HALO, x, y: ISLES_GROUND + 1.04, z });
}

/** Draws an object of several parts that stands at (x, z) and moves whole (islesRoom.ts). */
function standing(
  { lit }: IslesDressing,
  { x, z }: { x: number; z: number },
  draw: () => void,
) {
  const from = lit.length;
  draw();
  islesAnchored(lit.slice(from), x, z);
}

/** The island's dressing for these shown plots and its beach. */
export function islesDressing(
  island: IslandLayout,
  plots: readonly IslandPlot[],
  beach: IslesBeach,
  grey: boolean,
): IslesIslandDressing {
  const dressing: IslesIslandDressing = { lit: [], glow: [], halos: [] };
  const rect = paving(plots);
  // One connected road graph (islesStreets.ts): the ring, the town's
  // streets, a walk from every door, and the gate's and landings' paths.
  const roads = islesIslandRoads(island, plots, beach);
  for (const one of roads) dressing.lit.push(road(one, grey));
  // A lamp beside each path to the beach, halfway along.
  for (const path of roads) {
    if (path.kind !== "path") continue;
    const length = Math.hypot(path.bx - path.ax, path.bz - path.az);
    const side = path.width / 2 + 0.25;
    const nx = (path.bz - path.az) / length;
    const nz = -(path.bx - path.ax) / length;
    lamp(
      (path.ax + path.bx) / 2 + nx * side,
      (path.az + path.bz) / 2 + nz * side,
      grey,
      dressing,
    );
  }
  if (rect)
    for (const [x, z] of [
      [rect.x0, rect.z0],
      [rect.x1, rect.z0],
      [rect.x0, rect.z1],
      [rect.x1, rect.z1],
    ] as const)
      lamp(x, z, grey, dressing);
  // The home town's avenue and lane lit along their length, the
  // prototype's lamps on alternate sides every few metres.
  if (island.home)
    for (const [ax, az, bx, bz, width] of ISLES_HOME_STREETS.slice(0, 2)) {
      const length = Math.hypot(bx - ax, bz - az);
      const count = Math.floor(length / HOME_LAMP_EVERY);
      for (let n = 1; n < count; n++) {
        const t = n / count;
        const side = (n % 2 ? 1 : -1) * (width / 2 + 0.3);
        lamp(ax + (bx - ax) * t, az + (bz - az) * t + side, grey, dressing);
      }
    }
  // Bushes and flowers on the grass, clear of paving, paths and plots, and
  // of each tower's view: its close-up looks square on and low from in
  // front (islesHousePose), so nothing grows between it and that camera.
  const views = plots
    .filter((plot) => plot.kind === "tower")
    .map((plot) => {
      const pose = islesHousePose(plot.x, plot.z, towerHeight(plot));
      const out = pose.distance * Math.cos(pose.elevation);
      return {
        x0: plot.x - TOWER_WIDTH / 2 - 0.6,
        x1: plot.x + TOWER_WIDTH / 2 + 0.6,
        z0: plot.z,
        z1: pose.z + out,
      };
    });
  // Another island's garden, its lounge in its middle (islesLounge.ts).
  const garden = island.home ? 0 : ISLES_GARDEN.radius + 0.5;
  const clear = (x: number, z: number, margin: number) =>
    Math.hypot(x, z) > garden + margin &&
    (!rect ||
      x < rect.x0 - margin ||
      x > rect.x1 + margin ||
      z < rect.z0 - margin ||
      z > rect.z1 + margin) &&
    roads.every((one) => fromSegment(x, z, one) > one.width / 2 + margin) &&
    views.every(
      (view) =>
        x < view.x0 - margin ||
        x > view.x1 + margin ||
        z < view.z0 ||
        z > view.z1,
    );
  // Few bushes and many flowers, as the prototype's lawns.
  const bushes = Math.round(island.radius * 0.6);
  for (let n = 0, tries = 0; n < bushes && tries < bushes * 8; tries++) {
    const angle = islesHash(island.key, 100 + tries) * Math.PI * 2;
    const reach = island.radius - 1.6 + shoreWobble(island)(angle);
    const r =
      reach * Math.sqrt(0.25 + 0.75 * islesHash(island.key, 400 + tries));
    const x = Math.cos(angle) * r;
    const z = Math.sin(angle) * r;
    if (!clear(x, z, 0.5)) continue;
    n++;
    const size = 0.28 + 0.2 * islesHash(island.key, 700 + tries);
    const bush = new IcosahedronGeometry(size, 0);
    bush.scale(1, 0.8, 1);
    dressing.lit.push(
      part(
        bush,
        BUSHES[tries % BUSHES.length]!,
        x,
        ISLES_GROUND + size * 0.6,
        z,
        grey,
      ),
    );
    // Every other bush has a pair of small blooms at its foot.
    for (let f = 0; f < (tries % 2 ? 0 : 2); f++) {
      const turn = islesHash(island.key, 1000 + tries * 3 + f) * Math.PI * 2;
      const fx = x + Math.cos(turn) * (size + 0.08);
      const fz = z + Math.sin(turn) * (size + 0.08);
      if (!clear(fx, fz, 0.2)) continue;
      dressing.lit.push(
        part(
          new IcosahedronGeometry(0.055, 0),
          FLOWERS[tries % FLOWERS.length]!,
          fx,
          ISLES_GROUND + 0.07,
          fz,
          grey,
        ),
      );
    }
  }
  // Flowers dotted over the lawns as the prototype's: single small heads
  // on the grass (its 0.09 at half scale), many of them.
  const clumps = Math.round(island.radius * 8);
  for (let n = 0, tries = 0; n < clumps && tries < clumps * 8; tries++) {
    const angle = islesHash(island.key, 5100 + tries) * Math.PI * 2;
    const reach = island.radius - 1.4 + shoreWobble(island)(angle);
    const r =
      reach * Math.sqrt(0.15 + 0.85 * islesHash(island.key, 5400 + tries));
    const x = Math.cos(angle) * r;
    const z = Math.sin(angle) * r;
    if (!clear(x, z, 0.2)) continue;
    n++;
    dressing.lit.push(
      part(
        new IcosahedronGeometry(FLOWER_HEAD, 0),
        BLOOMS[tries % BLOOMS.length]!,
        x,
        ISLES_GROUND + FLOWER_HEAD,
        z,
        grey,
      ),
    );
  }
  // An outer island's yard, as the prototype's hosts have: round trees, a
  // water tower, a shed and stacks of crates on the grass, each clear of
  // paving, paths, plots and one another.
  if (!island.home) {
    const taken: { x: number; z: number; r: number }[] = [];
    const spot = (salt: number, r: number) => {
      for (let tries = 0; tries < 24; tries++) {
        const angle = islesHash(island.key, salt + tries) * Math.PI * 2;
        const reach = island.radius - 1.9 + shoreWobble(island)(angle);
        const along =
          reach *
          Math.sqrt(0.2 + 0.8 * islesHash(island.key, salt + 50 + tries));
        const x = Math.cos(angle) * along;
        const z = Math.sin(angle) * along;
        if (!clear(x, z, r + 0.2)) continue;
        if (taken.some((t) => Math.hypot(t.x - x, t.z - z) < t.r + r + 0.3))
          continue;
        taken.push({ x, z, r });
        return { x, z };
      }
      return null;
    };
    const G = ISLES_GROUND;
    if (plots.length) {
      const tower = spot(3000, 0.55);
      if (tower)
        standing(dressing, tower, () => {
          for (const [lx, lz] of [
            [-0.3, -0.3],
            [0.3, -0.3],
            [-0.3, 0.3],
            [0.3, 0.3],
          ] as const)
            dressing.lit.push(
              part(
                box(0.07, 1.2, 0.07),
                WOOD_DARK,
                tower.x + lx,
                G + 0.6,
                tower.z + lz,
                grey,
              ),
            );
          dressing.lit.push(
            part(
              new CylinderGeometry(0.46, 0.46, 0.62, 10),
              WOOD,
              tower.x,
              G + 1.5,
              tower.z,
              grey,
            ),
            part(
              new ConeGeometry(0.52, 0.34, 10),
              ROOF,
              tower.x,
              G + 1.98,
              tower.z,
              grey,
            ),
          );
        });
      const shed = spot(3100, 0.6);
      if (shed)
        standing(dressing, shed, () =>
          dressing.lit.push(
            part(box(1.0, 0.6, 0.7), SHED, shed.x, G + 0.3, shed.z, grey),
            part(box(1.12, 0.08, 0.82), ROOF, shed.x, G + 0.64, shed.z, grey),
          ),
        );
      const crates = spot(3200, 0.4);
      if (crates)
        standing(dressing, crates, () => {
          for (const [cx, cy, cz] of [
            [-0.17, 0.15, 0],
            [0.17, 0.15, 0.02],
            [0, 0.45, 0.01],
          ] as const)
            dressing.lit.push(
              part(
                box(0.3, 0.3, 0.3),
                CRATE,
                crates.x + cx,
                G + cy,
                crates.z + cz,
                grey,
              ),
            );
        });
    }
    const trees = Math.round(island.radius * 0.7);
    for (let n = 0; n < trees; n++) {
      const tree = spot(3300 + n * 60, 0.5);
      if (!tree) continue;
      const size = 0.42 + 0.18 * islesHash(island.key, 3900 + n);
      standing(dressing, tree, () =>
        dressing.lit.push(
          part(box(0.12, 0.5, 0.12), WOOD_DARK, tree.x, G + 0.25, tree.z, grey),
          part(
            new IcosahedronGeometry(size, 0),
            TREES[n % TREES.length]!,
            tree.x,
            G + 0.5 + size * 0.8,
            tree.z,
            grey,
          ),
        ),
      );
    }
  }
  // Boulders set in the sandy rim, as the prototype's shores, clear of
  // every deck.
  const decks = [beach.gate, ...beach.landings];
  const rocks = Math.round(island.radius * 2.2);
  for (let n = 0, tries = 0; n < rocks && tries < rocks * 6; tries++) {
    const angle = islesHash(island.key, 2000 + tries) * Math.PI * 2;
    const r = island.radius + 0.15 + shoreWobble(island)(angle);
    if (decks.some((deck) => apart(angle, deck) * r < DECK_CLEAR)) continue;
    n++;
    const size = 0.16 + 0.26 * islesHash(island.key, 2400 + tries);
    const stone = new IcosahedronGeometry(size, 0);
    stone.scale(1, 0.6, 1);
    dressing.lit.push(
      part(
        stone,
        STONES[tries % STONES.length]!,
        Math.cos(angle) * r,
        ISLES_BEACH - 0.08 + size * 0.3,
        Math.sin(angle) * r,
        grey,
        angle * 3,
      ),
    );
  }
  // The prototype's sailboats out at sea: one off each island, two off the
  // home town, well away from its bridges and landings.
  const boats = island.home ? 2 : 1;
  const afloat: number[] = [];
  for (let n = 0, tries = 0; n < boats && tries < 64; tries++) {
    const angle = islesHash(island.key, 6100 + tries) * Math.PI * 2;
    if (decks.some((deck) => apart(angle, deck) < 0.7)) continue;
    if (afloat.some((other) => apart(angle, other) < 1)) continue;
    afloat.push(angle);
    const r = island.radius + 5 + shoreWobble(island)(angle);
    sailboat(
      Math.cos(angle) * r,
      Math.sin(angle) * r,
      angle + Math.PI / 2,
      SAILBOATS[(n + tries) % SAILBOATS.length]!,
      grey,
      dressing,
    );
    n++;
  }
  // Everything else is one part: it moves by its own middle.
  for (const geometry of [...dressing.lit, ...dressing.glow]) {
    geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox!;
    islesAnchored([geometry], (min.x + max.x) / 2, (min.z + max.z) / 2);
  }
  return dressing;
}

/** How far apart the home town's street lamps stand, in metres. */
const HOME_LAMP_EVERY = 5.5;
/** The prototype's sailboats' hulls (`mkSailboat`). */
const SAILBOATS = ["#b9654c", "#55698a", "#c69a4b"];
/** A sailboat's cream sail. */
const SAIL = "#f2ebdc";

/**
 * A sailboat on the water, heading `turn`: a hull in its colour, a deck, a
 * mast and a triangular sail (the prototype's `mkSailboat`, a third of its
 * size).
 */
function sailboat(
  x: number,
  z: number,
  turn: number,
  hull: string,
  grey: boolean,
  dressing: IslesDressing,
) {
  const sail = new ConeGeometry(0.55, 1.7, 3);
  sail.scale(0.25, 1, 1);
  standing(dressing, { x, z }, () =>
    dressing.lit.push(
      part(box(0.6, 0.32, 1.7), hull, x, 0.08, z, grey, turn),
      part(box(0.5, 0.06, 1.45), WOOD, x, 0.26, z, grey, turn),
      part(
        new CylinderGeometry(0.03, 0.03, 1.8, 5),
        "#d9d4cc",
        x,
        1.15,
        z,
        grey,
      ),
      part(sail, SAIL, x, 1.15, z, grey, turn),
    ),
  );
}
